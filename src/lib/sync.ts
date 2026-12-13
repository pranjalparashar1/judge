// Sync seam. The app is local-first: it reads and writes IndexedDB only. A SyncBackend moves changed
// records between devices. Conflicts resolve by last write wins on `updatedAt`; deletes are soft
// (`deleted: 1`) so they sync like any other change.
//
// v1 ships with LocalOnlyBackend (no network). Adding Supabase, PocketBase, a Cloudflare Worker + D1,
// or anything else means writing one class that implements SyncBackend. Nothing else changes.

import type { JudgeDB } from './db';
import { TABLES } from './db';
import type { Table } from './types';

export interface SyncRecord {
  table: Table;
  row: { id: string; updatedAt: number; [k: string]: unknown };
}

export interface SyncBackend {
  readonly name: string;
  /** Is a signed-in remote available right now? */
  ready(): Promise<boolean>;
  /** Send local changes. */
  push(records: SyncRecord[]): Promise<void>;
  /** Fetch remote changes made after `since` (ms). Returns them and the new high-water mark. */
  pull(since: number): Promise<{ records: SyncRecord[]; cursor: number }>;
  /** Optional live updates from the other device. Returns an unsubscribe function. */
  subscribe?(onChange: (records: SyncRecord[]) => void): () => void;
}

export class LocalOnlyBackend implements SyncBackend {
  readonly name = 'local';
  async ready() { return false; }
  async push() {}
  async pull(since: number) { return { records: [], cursor: since }; }
}

/** Apply remote records with last-write-wins. Returns how many changed locally. */
export async function applyRemote(db: JudgeDB, records: SyncRecord[]): Promise<number> {
  let n = 0;
  await db.transaction('rw', db.activities, db.entries, db.dayCloses, db.settings, async () => {
    for (const r of records) {
      const table = db.table(r.table);
      const cur = (await table.get(r.row.id)) as { updatedAt: number } | undefined;
      if (!cur || cur.updatedAt < r.row.updatedAt) {
        await table.put(r.row);
        n++;
      }
    }
  });
  return n;
}

/** One sync round: push everything changed since the last push, then pull and merge. */
export async function syncOnce(db: JudgeDB, backend: SyncBackend): Promise<{ pushed: number; pulled: number }> {
  if (!(await backend.ready())) return { pushed: 0, pulled: 0 };
  const lastPush = ((await db.meta.get('lastPush'))?.value as number) ?? 0;
  const lastPull = ((await db.meta.get('lastPull'))?.value as number) ?? 0;

  const out: SyncRecord[] = [];
  let maxPushed = lastPush;
  for (const t of TABLES) {
    const rows = await db.table(t).where('updatedAt').above(lastPush).toArray();
    for (const row of rows) {
      out.push({ table: t, row });
      maxPushed = Math.max(maxPushed, row.updatedAt);
    }
  }
  if (out.length) await backend.push(out);
  await db.meta.put({ key: 'lastPush', value: maxPushed });
  // Note: lastPush relies on local writes always being stamped later than anything already stored
  // (see nextStamp in store.svelte.ts), so a pulled record from a device whose clock runs ahead can't
  // hide a later local change.

  const { records, cursor } = await backend.pull(lastPull);
  const pulled = await applyRemote(db, records);
  await db.meta.put({ key: 'lastPull', value: cursor });
  return { pushed: out.length, pulled };
}

/** Talks to the Judge Worker (worker/src/index.ts) on Cloudflare. */
export class CloudflareBackend implements SyncBackend {
  readonly name = 'cloudflare';
  constructor(private url: string, private token: string) {
    this.url = url.replace(/\/+$/, '');
  }

  private async call(path: string, init: RequestInit = {}): Promise<Response> {
    const res = await fetch(this.url + path, {
      ...init,
      headers: { Authorization: `Bearer ${this.token}`, 'Content-Type': 'application/json' },
    });
    if (res.status === 401) throw new SyncError('That pairing code was not accepted.');
    if (!res.ok) throw new SyncError(`Sync server answered ${res.status}.`);
    return res;
  }

  async check(): Promise<void> {
    await this.call('/health');
  }

  async ready() {
    return typeof navigator === 'undefined' || navigator.onLine !== false;
  }

  async push(records: SyncRecord[]) {
    for (let i = 0; i < records.length; i += 400) {
      await this.call('/push', { method: 'POST', body: JSON.stringify({ records: records.slice(i, i + 400) }) });
    }
  }

  async pull(since: number) {
    const all: SyncRecord[] = [];
    let cursor = since;
    for (let i = 0; i < 50; i++) {
      const res = await this.call(`/pull?since=${cursor}`);
      const body = (await res.json()) as { records: SyncRecord[]; cursor: number; more: boolean };
      all.push(...body.records);
      cursor = body.cursor;
      if (!body.more) break;
    }
    return { records: all, cursor };
  }
}

export class SyncError extends Error {}

// Where this device syncs to. Kept in localStorage (per device), never in the synced data.
const CONFIG_KEY = 'judge.sync';
export interface SyncConfig {
  url: string;
  token: string;
}
export function loadSyncConfig(): SyncConfig | null {
  try {
    const c = JSON.parse(localStorage.getItem(CONFIG_KEY) ?? 'null');
    return c?.url && c?.token ? c : null;
  } catch {
    return null;
  }
}
export function saveSyncConfig(c: SyncConfig | null) {
  if (c) localStorage.setItem(CONFIG_KEY, JSON.stringify(c));
  else localStorage.removeItem(CONFIG_KEY);
}
