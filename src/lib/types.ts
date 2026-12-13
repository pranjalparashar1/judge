// Judge data model. Every stored record carries the sync fields (id, updatedAt, deleted, userId)
// so a sync backend can be added later without changing the shape of anything.

export type AnchorId = 'physical' | 'personal' | 'professional';
export const ANCHORS: AnchorId[] = ['physical', 'personal', 'professional'];
export const ANCHOR_LABEL: Record<AnchorId, string> = {
  physical: 'Physical',
  personal: 'Personal',
  professional: 'Professional',
};

export interface Split {
  anchor: AnchorId;
  weight: number; // 0..1; an activity's weights sum to 1, or it has none (time counts as Purgatory)
}

export interface SyncFields {
  id: string; // client-generated UUID
  updatedAt: number; // ms since epoch; last write wins
  deleted: 0 | 1; // soft delete (0/1 so IndexedDB can index it)
  userId: string | null; // set once sync is turned on
}

export interface Activity extends SyncFields {
  name: string;
  anchors: Split[];
  defaultMinutes: number;
  order: number;
  archived: boolean;
}

export type EntrySource = 'timer' | 'quick' | 'backfill';

export interface TimeEntry extends SyncFields {
  activityId: string;
  start: number; // ms since epoch (UTC instant)
  end: number | null; // null = timer running
  source: EntrySource;
  plannedMin: number | null; // Pomodoro length; null = open-ended or not a timer
  splits: Split[]; // copied at log time, so editing an activity never rewrites history
  note: string;
}

export interface DayClose extends SyncFields {
  date: string; // YYYY-MM-DD local; also the id prefix
  screenTimeMin: number | null;
  reflection: string;
  verdict: string; // stored so it doesn't change later
  closedAt: number;
}

export interface Settings extends SyncFields {
  wakingHoursPerDay: number;
  floors: Record<AnchorId, number>; // minimum share of waking time, 0..1
  pomodoroMin: number;
  timezone: string;
}

export type Table = 'activities' | 'entries' | 'dayCloses' | 'settings';
