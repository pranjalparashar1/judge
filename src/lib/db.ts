// Local store: IndexedDB through Dexie. Every write goes here first; the UI never waits on a network.
import Dexie, { type EntityTable } from 'dexie';
import type { Activity, DayClose, Settings, Split, Table, TimeEntry } from './types';
import { uuid } from './time';

export class JudgeDB extends Dexie {
  activities!: EntityTable<Activity, 'id'>;
  entries!: EntityTable<TimeEntry, 'id'>;
  dayCloses!: EntityTable<DayClose, 'id'>;
  settings!: EntityTable<Settings, 'id'>;
  meta!: EntityTable<{ key: string; value: unknown }, 'key'>;

  constructor(name = 'judge') {
    super(name);
    this.version(1).stores({
      activities: 'id, updatedAt, deleted, order',
      entries: 'id, updatedAt, deleted, start, end',
      dayCloses: 'id, updatedAt, deleted, date',
      settings: 'id, updatedAt',
      meta: 'key',
    });
  }
}

export const SETTINGS_ID = 'settings';

export function defaultSettings(): Settings {
  return {
    id: SETTINGS_ID,
    updatedAt: 0,
    deleted: 0,
    userId: null,
    wakingHoursPerDay: 16,
    floors: { physical: 0.1, personal: 0.1, professional: 0.1 },
    pomodoroMin: 25,
    timezone: Intl.DateTimeFormat().resolvedOptions().timeZone,
  };
}

const one = (anchor: Split['anchor']): Split[] => [{ anchor, weight: 1 }];
const half = (a: Split['anchor'], b: Split['anchor']): Split[] => [
  { anchor: a, weight: 0.5 },
  { anchor: b, weight: 0.5 },
];

// From the notebook (handover §11), without the Maintenance item.
const SEED: [string, Split[], number][] = [
  ['Job search', one('professional'), 60],
  ['Studying for exam', one('professional'), 60],
  ['Building apps', half('personal', 'professional'), 60],
  ['Reading', one('personal'), 30],
  ['Self-study', one('personal'), 45],
  ['Exercise', one('physical'), 45],
  ['Running', one('physical'), 30],
  ['Stretching / yoga', one('physical'), 15],
  ['Cooking healthy', half('physical', 'personal'), 40],
];

export function seedActivities(now = Date.now()): Activity[] {
  return SEED.map(([name, anchors, defaultMinutes], i) => ({
    id: uuid(),
    updatedAt: now,
    deleted: 0,
    userId: null,
    name,
    anchors,
    defaultMinutes,
    order: i,
    archived: false,
  }));
}

/** First open: seed activities and settings. Safe to call every launch. */
export async function ensureSeeded(db: JudgeDB): Promise<void> {
  await db.transaction('rw', db.activities, db.settings, db.meta, async () => {
    const seeded = await db.meta.get('seeded');
    if (seeded) return;
    await db.activities.bulkPut(seedActivities());
    if (!(await db.settings.get(SETTINGS_ID))) await db.settings.put({ ...defaultSettings(), updatedAt: Date.now() });
    await db.meta.put({ key: 'seeded', value: true });
  });
}

export const TABLES: Table[] = ['activities', 'entries', 'dayCloses', 'settings'];

export interface ExportFile {
  app: 'judge';
  version: 1;
  exportedAt: string;
  activities: Activity[];
  entries: TimeEntry[];
  dayCloses: DayClose[];
  settings: Settings[];
}

export async function exportAll(db: JudgeDB): Promise<ExportFile> {
  return {
    app: 'judge',
    version: 1,
    exportedAt: new Date().toISOString(),
    activities: await db.activities.toArray(),
    entries: await db.entries.toArray(),
    dayCloses: await db.dayCloses.toArray(),
    settings: await db.settings.toArray(),
  };
}

/** Import merges record by record: the newer `updatedAt` wins, the same rule sync uses. */
export async function importAll(db: JudgeDB, data: unknown): Promise<number> {
  const f = data as Partial<ExportFile>;
  if (!f || f.app !== 'judge') throw new Error('This file is not a Judge export.');
  let n = 0;
  await db.transaction('rw', db.activities, db.entries, db.dayCloses, db.settings, async () => {
    for (const t of TABLES) {
      const rows = (f[t] ?? []) as { id: string; updatedAt: number }[];
      for (const row of rows) {
        if (!row?.id) continue;
        const table = db.table(t);
        const cur = (await table.get(row.id)) as { updatedAt: number } | undefined;
        if (!cur || cur.updatedAt < row.updatedAt) {
          await table.put(row);
          n++;
        }
      }
    }
  });
  return n;
}
