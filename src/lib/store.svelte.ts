// App state: live views of IndexedDB plus the actions that change it.
import { liveQuery } from 'dexie';
import { JudgeDB, SETTINGS_ID, defaultSettings, ensureSeeded } from './db';
import type { Activity, DayClose, EntrySource, Settings, TimeEntry } from './types';
import { MIN, uuid } from './time';
import { CloudflareBackend, LocalOnlyBackend, type SyncBackend, type SyncConfig, loadSyncConfig, saveSyncConfig, syncOnce } from './sync';
import { TABLES } from './db';
import { chime } from './sound';
import { effectiveEnd } from './judge';

export const db = new JudgeDB();
let syncBackend: SyncBackend = new LocalOnlyBackend();

class AppState {
  ready = $state(false);
  activities = $state<Activity[]>([]);
  entries = $state<TimeEntry[]>([]);
  dayCloses = $state<DayClose[]>([]);
  settings = $state<Settings>(defaultSettings());
  now = $state(Date.now());
  toast = $state<string | null>(null);
  sync = $state<{ on: boolean; status: 'idle' | 'syncing' | 'error'; lastAt: number; error: string }>({
    on: false, status: 'idle', lastAt: 0, error: '',
  });

  // One timer at a time. If two devices each started one before syncing, the newest is the live one.
  running = $derived(
    this.entries.filter((e) => e.end === null && !e.deleted).sort((a, b) => b.start - a.start)[0] ?? null,
  );
  activeActivities = $derived(
    this.activities.filter((a) => !a.deleted && !a.archived).sort((a, b) => a.order - b.order),
  );

  activityById(id: string): Activity | undefined {
    return this.activities.find((a) => a.id === id);
  }
}

export const app = new AppState();

let toastTimer: ReturnType<typeof setTimeout> | undefined;
export function toast(msg: string) {
  app.toast = msg;
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => (app.toast = null), 2600);
}

// Every local write is stamped later than anything already stored, even a record pulled from a device
// whose clock runs ahead. That keeps last-write-wins honest and lets sync find local changes by stamp.
let maxSeen = 0;
export function nextStamp(): number {
  maxSeen = Math.max(Date.now(), maxSeen + 1);
  return maxSeen;
}
function stamp() {
  return { updatedAt: nextStamp() };
}

async function loadMaxSeen() {
  for (const t of TABLES) {
    const last = await db.table(t).orderBy('updatedAt').last();
    if (last) maxSeen = Math.max(maxSeen, last.updatedAt);
  }
}

// ---------- sync ----------
let syncing: Promise<void> | null = null;
let again = false;
let debounce: ReturnType<typeof setTimeout> | undefined;

export function requestSync(delay = 800) {
  if (!app.sync.on) return;
  clearTimeout(debounce);
  debounce = setTimeout(() => void runSync(), delay);
}

export async function runSync(): Promise<void> {
  if (!app.sync.on) return;
  if (syncing) {
    again = true;
    return syncing;
  }
  syncing = (async () => {
    app.sync.status = 'syncing';
    try {
      do {
        again = false;
        await syncOnce(db, syncBackend);
      } while (again);
      await loadMaxSeen();
      app.sync = { on: true, status: 'idle', lastAt: Date.now(), error: '' };
    } catch (e) {
      app.sync = { ...app.sync, status: 'error', error: e instanceof Error ? e.message : 'Sync failed.' };
    } finally {
      syncing = null;
    }
  })();
  return syncing;
}

/** Pair this device with the sync Worker. Checks the code first; on success the first sync runs. */
export async function connectSync(cfg: SyncConfig) {
  const backend = new CloudflareBackend(cfg.url.trim(), cfg.token.trim());
  await backend.check();
  saveSyncConfig({ url: cfg.url.trim(), token: cfg.token.trim() });
  syncBackend = backend;
  // A newly paired device sends everything it has, and fetches everything from the start.
  await db.meta.bulkPut([{ key: 'lastPush', value: 0 }, { key: 'lastPull', value: 0 }]);
  app.sync = { on: true, status: 'idle', lastAt: 0, error: '' };
  await runSync();
}

export async function disconnectSync() {
  saveSyncConfig(null);
  syncBackend = new LocalOnlyBackend();
  app.sync = { on: false, status: 'idle', lastAt: 0, error: '' };
}

export async function init() {
  await ensureSeeded(db);
  await loadMaxSeen();
  const cfg = loadSyncConfig();
  if (cfg) {
    syncBackend = new CloudflareBackend(cfg.url, cfg.token);
    app.sync.on = true;
  }
  // Any local change goes out shortly after; Dexie tells us when tables change.
  liveQuery(() => Promise.all(TABLES.map((t) => db.table(t).orderBy('updatedAt').last()))).subscribe(() => requestSync());
  liveQuery(() => db.activities.toArray()).subscribe((v) => (app.activities = v));
  liveQuery(() => db.entries.where('deleted').equals(0).toArray()).subscribe((v) => (app.entries = v));
  liveQuery(() => db.dayCloses.where('deleted').equals(0).toArray()).subscribe((v) => (app.dayCloses = v));
  liveQuery(() => db.settings.get(SETTINGS_ID)).subscribe((v) => {
    if (v) app.settings = v;
  });
  app.ready = true;
  // Time moves on its own: elapsed time is always worked out from stored timestamps, never counted in memory.
  setInterval(tick, 1000);
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'visible') {
      tick();
      void runSync();
    }
  });
  window.addEventListener('online', () => void runSync());
  // While the app is open, look for the other device's changes every 30 seconds.
  setInterval(() => {
    if (document.visibilityState === 'visible') void runSync();
  }, 30_000);
  void runSync();
}

async function tick() {
  app.now = Date.now();
  const r = app.running;
  if (r && r.plannedMin) {
    const due = r.start + r.plannedMin * MIN;
    if (app.now >= due) {
      // Close the Pomodoro at the moment it was up. Chime only if someone is looking.
      await db.entries.update(r.id, { end: due, ...stamp() });
      if (document.visibilityState === 'visible' && app.now - due < 5000) chime();
      toast('Time’s up. Logged.');
    }
  }
}

function makeEntry(activityId: string, start: number, end: number | null, source: EntrySource, plannedMin: number | null): TimeEntry {
  const a = app.activityById(activityId);
  return {
    id: uuid(),
    updatedAt: nextStamp(),
    deleted: 0,
    userId: null,
    activityId,
    start,
    end,
    source,
    plannedMin,
    splits: a ? a.anchors.map((s) => ({ ...s })) : [],
    note: '',
  };
}

export async function startTimer(activityId: string, plannedMin: number | null) {
  const now = Date.now();
  await db.transaction('rw', db.entries, async () => {
    for (const r of app.entries.filter((e) => e.end === null && !e.deleted)) {
      await db.entries.update(r.id, { end: Math.max(r.start, effectiveEnd(r, now)), ...stamp() });
    }
    await db.entries.put(makeEntry(activityId, now, null, 'timer', plannedMin));
  });
}

export async function stopTimer() {
  const r = app.running;
  if (!r) return;
  const now = Date.now();
  // Close any older timer left running on the other device before it synced.
  for (const o of app.entries.filter((e) => e.end === null && !e.deleted && e.id !== r.id)) {
    await db.entries.update(o.id, { end: Math.max(o.start, Math.min(now, r.start)), ...stamp() });
  }
  if (now - r.start < MIN) {
    // Under a minute: treat as a mis-tap and drop it.
    await db.entries.update(r.id, { deleted: 1, end: now, ...stamp() });
    toast('Under a minute, not logged.');
    return;
  }
  await db.entries.update(r.id, { end: now, ...stamp() });
  toast('Logged.');
}

export async function discardTimer() {
  const r = app.running;
  if (!r) return;
  await db.entries.update(r.id, { deleted: 1, end: Date.now(), ...stamp() });
}

/** Log something already done. It ends now, or just before whatever is already logged (or running)
 *  in that stretch, so quick logs never overlap and nothing is counted twice. */
export async function quickLog(activityId: string, minutes: number, endAt = Date.now()) {
  let end = endAt;
  for (let i = 0; i < 50; i++) {
    const s = end - minutes * MIN;
    const clash = app.entries.find((e) => !e.deleted && e.start < end && effectiveEnd(e, endAt) > s);
    if (!clash) break;
    end = clash.start;
  }
  await db.entries.put(makeEntry(activityId, end - minutes * MIN, end, 'quick', null));
  toast('Logged.');
}

export async function backfill(activityId: string, start: number, end: number) {
  if (end <= start) throw new Error('The end has to be after the start.');
  await db.entries.put(makeEntry(activityId, start, end, 'backfill', null));
  toast('Logged.');
}

export async function updateEntry(id: string, patch: Partial<Pick<TimeEntry, 'start' | 'end' | 'note' | 'activityId'>>) {
  const extra: Partial<TimeEntry> = {};
  if (patch.activityId) {
    const a = app.activityById(patch.activityId);
    extra.splits = a ? a.anchors.map((s) => ({ ...s })) : [];
  }
  await db.entries.update(id, { ...patch, ...extra, ...stamp() });
}

export async function deleteEntry(id: string) {
  await db.entries.update(id, { deleted: 1, ...stamp() });
}

export async function saveActivity(a: Activity) {
  await db.activities.put({ ...$state.snapshot(a), ...stamp() } as Activity);
}

export function newActivity(): Activity {
  const order = Math.max(-1, ...app.activities.map((a) => a.order)) + 1;
  return {
    id: uuid(), updatedAt: Date.now(), deleted: 0, userId: null,
    name: '', anchors: [{ anchor: 'personal', weight: 1 }], defaultMinutes: 30, order, archived: false,
  };
}

export async function saveSettings(patch: Partial<Settings>) {
  await db.settings.put({ ...$state.snapshot(app.settings), ...patch, ...stamp() } as Settings);
}

export async function saveDayClose(date: string, patch: Partial<DayClose>) {
  const id = `day-${date}`;
  const cur = await db.dayCloses.get(id);
  const base: DayClose = cur ?? {
    id, updatedAt: 0, deleted: 0, userId: null, date, screenTimeMin: null, reflection: '', verdict: '', closedAt: 0,
  };
  await db.dayCloses.put({ ...base, ...patch, ...stamp() });
}
