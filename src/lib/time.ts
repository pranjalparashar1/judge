// Local-time helpers. Instants are stored in UTC ms; days, weeks and months are worked out in local time.

export const MIN = 60_000;
export const DAY_MS = 86_400_000;

export function pad(n: number): string {
  return String(n).padStart(2, '0');
}

export function dateKey(d: Date): string {
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
}

export function parseDateKey(key: string): Date {
  const [y, m, d] = key.split('-').map(Number);
  return new Date(y, m - 1, d);
}

export function startOfDay(d: Date): Date {
  return new Date(d.getFullYear(), d.getMonth(), d.getDate());
}

export function addDays(d: Date, n: number): Date {
  return new Date(d.getFullYear(), d.getMonth(), d.getDate() + n);
}

/** Monday-start week. */
export function startOfWeek(d: Date): Date {
  const s = startOfDay(d);
  const dow = (s.getDay() + 6) % 7;
  return addDays(s, -dow);
}

export function startOfMonth(d: Date): Date {
  return new Date(d.getFullYear(), d.getMonth(), 1);
}

export type PeriodKind = 'day' | 'week' | 'month';

export interface Period {
  kind: PeriodKind;
  start: Date; // inclusive, local midnight
  end: Date; // exclusive, local midnight
  days: number;
}

export function periodOf(kind: PeriodKind, ref: Date): Period {
  let start: Date;
  let end: Date;
  if (kind === 'day') {
    start = startOfDay(ref);
    end = addDays(start, 1);
  } else if (kind === 'week') {
    start = startOfWeek(ref);
    end = addDays(start, 7);
  } else {
    start = startOfMonth(ref);
    end = new Date(start.getFullYear(), start.getMonth() + 1, 1);
  }
  // Count calendar days (DST-safe: round).
  const days = Math.round((end.getTime() - start.getTime()) / DAY_MS);
  return { kind, start, end, days };
}

export function shiftPeriod(p: Period, dir: -1 | 1): Period {
  if (p.kind === 'day') return periodOf('day', addDays(p.start, dir));
  if (p.kind === 'week') return periodOf('week', addDays(p.start, 7 * dir));
  return periodOf('month', new Date(p.start.getFullYear(), p.start.getMonth() + dir, 1));
}

export function fmtDur(min: number): string {
  const m = Math.max(0, Math.round(min));
  const h = Math.floor(m / 60);
  const r = m % 60;
  if (h === 0) return `${r}m`;
  if (r === 0) return `${h}h`;
  return `${h}h ${pad(r)}m`;
}

export function fmtClock(ms: number): string {
  const d = new Date(ms);
  return `${pad(d.getHours())}:${pad(d.getMinutes())}`;
}

export function fmtTimer(ms: number): string {
  const s = Math.max(0, Math.floor(ms / 1000));
  const h = Math.floor(s / 3600);
  const m = Math.floor((s % 3600) / 60);
  const sec = s % 60;
  return h > 0 ? `${h}:${pad(m)}:${pad(sec)}` : `${pad(m)}:${pad(sec)}`;
}

const WEEKDAY = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];
const MONTH = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];

export function weekdayName(d: Date): string {
  return WEEKDAY[d.getDay()];
}

export function periodLabel(p: Period, now: Date = new Date()): string {
  const today = startOfDay(now).getTime();
  if (p.kind === 'day') {
    const t = p.start.getTime();
    if (t === today) return 'Today';
    if (t === addDays(startOfDay(now), -1).getTime()) return 'Yesterday';
    return `${WEEKDAY[p.start.getDay()].slice(0, 3)} ${p.start.getDate()} ${MONTH[p.start.getMonth()].slice(0, 3)}`;
  }
  if (p.kind === 'week') {
    if (p.start.getTime() === startOfWeek(now).getTime()) return 'This week';
    const last = addDays(p.end, -1);
    return `${p.start.getDate()} ${MONTH[p.start.getMonth()].slice(0, 3)} – ${last.getDate()} ${MONTH[last.getMonth()].slice(0, 3)}`;
  }
  if (p.start.getTime() === startOfMonth(now).getTime()) return 'This month';
  return `${MONTH[p.start.getMonth()]} ${p.start.getFullYear()}`;
}

/** "HH:MM" on a given local day → ms. */
export function atClock(day: Date, hhmm: string): number {
  const [h, m] = hhmm.split(':').map(Number);
  return new Date(day.getFullYear(), day.getMonth(), day.getDate(), h, m).getTime();
}

export function uuid(): string {
  return crypto.randomUUID();
}
