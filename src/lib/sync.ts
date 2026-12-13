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

  const { records, cursor } = await backend.pull(lastPull);
  const pulled = await applyRemote(db, records);
  await db.meta.put({ key: 'lastPull', value: cursor });
  return { pushed: out.length, pulled };
}
