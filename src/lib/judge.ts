// The judgement: pure functions over entries and settings, no storage, no UI.
//
// Providence = waking time that went to the three anchors (Physical, Personal, Professional).
// Purgatory  = every other waking minute: time logged on anything else, plus time nobody accounted for.
// A period's verdict is Providence when every anchor reached its floor (default 10% of waking time each),
// and Purgatory otherwise. Time on a multi-anchor activity is split by weight, never counted twice.

import { ANCHORS, ANCHOR_LABEL, type AnchorId, type Settings, type TimeEntry } from './types';
import { MIN, fmtDur, type Period, weekdayName } from './time';

export type Side = 'providence' | 'purgatory';

export interface Judgement {
  period: Period;
  inProgress: boolean; // the period hasn't ended yet, so the verdict can still change
  wakingMin: number; // waking minutes in the days of the period that have started
  anchorMin: Record<AnchorId, number>;
  floorMin: Record<AnchorId, number>;
  met: Record<AnchorId, boolean>;
  providenceMin: number;
  purgatoryMin: number;
  elsewhereMin: number; // logged, but on nothing anchored (part of Purgatory)
  unaccountedMin: number; // never logged (part of Purgatory)
  loggedMin: number;
  verdict: Side;
}

/** When a stored entry really ends. A Pomodoro left running ends when its time was up. */
export function effectiveEnd(e: TimeEntry, now: number): number {
  if (e.end !== null) return e.end;
  if (e.plannedMin) return Math.min(now, e.start + e.plannedMin * MIN);
  return now;
}

/** Minutes of an entry that fall inside [from, to). Entries crossing midnight are split this way. */
export function overlapMin(e: TimeEntry, from: number, to: number, now: number): number {
  const s = Math.max(e.start, from);
  const t = Math.min(effectiveEnd(e, now), to);
  return t > s ? (t - s) / MIN : 0;
}

function zero(): Record<AnchorId, number> {
  return { physical: 0, personal: 0, professional: 0 };
}

export function judge(period: Period, entries: TimeEntry[], settings: Settings, now: number = Date.now()): Judgement {
  const from = period.start.getTime();
  const to = period.end.getTime();
  const inProgress = now < to;

  // Only days that have begun count toward the denominator, so a week judged on Wednesday
  // is measured against three days of waking time, not seven.
  let startedDays = 0;
  for (let i = 0; i < period.days; i++) {
    const d = new Date(period.start.getFullYear(), period.start.getMonth(), period.start.getDate() + i);
    if (d.getTime() <= now) startedDays++;
  }
  const wakingMin = startedDays * settings.wakingHoursPerDay * 60;

  const anchorMin = zero();
  let loggedMin = 0;
  let elsewhereMin = 0;
  for (const e of entries) {
    if (e.deleted) continue;
    const m = overlapMin(e, from, to, now);
    if (m <= 0) continue;
    loggedMin += m;
    let anchored = 0;
    for (const s of e.splits ?? []) {
      anchorMin[s.anchor] += m * s.weight;
      anchored += s.weight;
    }
    elsewhereMin += m * Math.max(0, 1 - anchored);
  }

  // Overlapping entries (possible with hand-entered times) can't push the day past 100%.
  const providenceMin = Math.min(wakingMin, ANCHORS.reduce((t, a) => t + anchorMin[a], 0));
  const purgatoryMin = Math.max(0, wakingMin - providenceMin);
  const unaccountedMin = Math.max(0, wakingMin - loggedMin);
  elsewhereMin = Math.min(elsewhereMin, purgatoryMin);

  const floorMin = zero();
  const met = { physical: false, personal: false, professional: false };
  for (const a of ANCHORS) {
    floorMin[a] = settings.floors[a] * wakingMin;
    met[a] = wakingMin > 0 && anchorMin[a] + 0.5 >= floorMin[a];
  }
  const verdict: Side = ANCHORS.every((a) => met[a]) ? 'providence' : 'purgatory';

  return {
    period, inProgress, wakingMin, anchorMin, floorMin, met,
    providenceMin, purgatoryMin, elsewhereMin, unaccountedMin, loggedMin, verdict,
  };
}

function listJoin(parts: string[]): string {
  if (parts.length <= 1) return parts.join('');
  return `${parts.slice(0, -1).join(', ')} and ${parts[parts.length - 1]}`;
}

function anchorPhrase(a: AnchorId, min: number): string {
  return min < 1 ? `no ${ANCHOR_LABEL[a]}` : `${fmtDur(min)} of ${ANCHOR_LABEL[a]}`;
}

function observedWhat(j: Judgement): string {
  const p = j.period;
  if (p.kind === 'day') return `your ${weekdayName(p.start)}`;
  if (p.kind === 'week') return j.inProgress ? 'your week so far' : 'that week';
  return j.inProgress ? 'your month so far' : 'that month';
}

/** The observer's one or two sentences: what they'd see, then the ruling. Plain, never scolding. */
export function verdictText(j: Judgement): { observation: string; ruling: string } {
  const seen = listJoin(ANCHORS.map((a) => anchorPhrase(a, j.anchorMin[a])));
  const tail = j.unaccountedMin >= 1 ? `, and ${fmtDur(j.unaccountedMin)} they couldn't account for` : '';
  const observation = `Someone watching ${observedWhat(j)} would see ${seen}${tail}.`;

  const short = ANCHORS.filter((a) => !j.met[a]);
  let ruling: string;
  if (j.wakingMin === 0) {
    ruling = 'Nothing to judge yet.';
  } else if (j.verdict === 'providence') {
    ruling = j.inProgress
      ? 'Every anchor has reached its floor so far.'
      : 'Providence. Every anchor reached its floor.';
  } else {
    const gaps = listJoin(short.map((a) => `${ANCHOR_LABEL[a]} ${fmtDur(j.floorMin[a] - j.anchorMin[a])}`));
    ruling = j.inProgress
      ? `Still to reach the floor: ${gaps}.`
      : `Purgatory. Short of the floor: ${gaps}.`;
  }
  return { observation, ruling };
}

/** Day-close comparison against the phone's Screen Time. */
export function screenTimeLine(unaccountedMin: number, screenTimeMin: number | null): string {
  if (screenTimeMin === null) return '';
  return `${fmtDur(unaccountedMin)} unaccounted. Screen Time says ${fmtDur(screenTimeMin)} on your phone.`;
}

export interface Gap {
  start: number;
  end: number;
}

/** Unlogged stretches of at least `minGap` minutes between a day's entries (and from the last entry until now). */
export function dayGaps(entries: TimeEntry[], dayStart: number, dayEnd: number, now: number, minGap = 15): Gap[] {
  const spans = entries
    .filter((e) => !e.deleted)
    .map((e) => ({ s: Math.max(e.start, dayStart), t: Math.min(effectiveEnd(e, now), dayEnd) }))
    .filter((x) => x.t > x.s)
    .sort((a, b) => a.s - b.s);
  const gaps: Gap[] = [];
  let cursor = spans.length ? spans[0].s : -1;
  for (const x of spans) {
    if (x.s - cursor >= minGap * MIN) gaps.push({ start: cursor, end: x.s });
    cursor = Math.max(cursor, x.t);
  }
  const limit = Math.min(now, dayEnd);
  if (cursor > 0 && limit - cursor >= minGap * MIN) gaps.push({ start: cursor, end: limit });
  return gaps;
}
