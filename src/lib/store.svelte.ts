// App state: live views of IndexedDB plus the actions that change it.
import { liveQuery } from 'dexie';
import { JudgeDB, SETTINGS_ID, defaultSettings, ensureSeeded } from './db';
import type { Activity, DayClose, EntrySource, Settings, TimeEntry } from './types';
import { MIN, uuid } from './time';
import { LocalOnlyBackend, type SyncBackend, syncOnce } from './sync';
import { chime } from './sound';
import { effectiveEnd } from './judge';

export const db = new JudgeDB();
export let syncBackend: SyncBackend = new LocalOnlyBackend();

class AppState {
  ready = $state(false);
  activities = $state<Activity[]>([]);
  entries = $state<TimeEntry[]>([]);
  dayCloses = $state<DayClose[]>([]);
  settings = $state<Settings>(defaultSettings());
  now = $state(Date.now());
  toast = $state<string | null>(null);

  running = $derived(this.entries.find((e) => e.end === null && !e.deleted) ?? null);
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

function stamp() {
  return { updatedAt: Date.now() };
}

export async function init() {
  await ensureSeeded(db);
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
      void syncOnce(db, syncBackend);
    }
  });
  void syncOnce(db, syncBackend);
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
    updatedAt: Date.now(),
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
    const r = app.running;
    if (r) await db.entries.update(r.id, { end: Math.min(now, r.plannedMin ? r.start + r.plannedMin * MIN : now), ...stamp() });
    await db.entries.put(makeEntry(activityId, now, null, 'timer', plannedMin));
  });
}

export async function stopTimer() {
  const r = app.running;
  if (!r) return;
  const now = Date.now();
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
