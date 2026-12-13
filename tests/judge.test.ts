import { describe, it, expect } from 'vitest';
import { judge, verdictText, dayGaps, effectiveEnd } from '../src/lib/judge';
import { periodOf, MIN } from '../src/lib/time';
import { defaultSettings } from '../src/lib/db';
import type { Split, TimeEntry } from '../src/lib/types';

const H = 60 * MIN;
const settings = defaultSettings();
const day = new Date(2026, 11, 8); // Tue 8 Dec 2026
const at = (h: number, m = 0, d = day) => new Date(d.getFullYear(), d.getMonth(), d.getDate(), h, m).getTime();
const after = at(23, 59) + 2 * 24 * H; // judged long after, so the period is over

let n = 0;
function entry(start: number, end: number | null, splits: Split[], plannedMin: number | null = null): TimeEntry {
  return { id: `e${n++}`, updatedAt: 1, deleted: 0, userId: null, activityId: 'a', start, end, source: 'quick', plannedMin, splits, note: '' };
}
const P = (a: Split['anchor'], w = 1): Split => ({ anchor: a, weight: w });

describe('judge', () => {
  it('splits multi-anchor time by weight and never counts it twice', () => {
    const j = judge(periodOf('day', day), [entry(at(9), at(11), [P('personal', 0.5), P('professional', 0.5)])], settings, after);
    expect(j.anchorMin.personal).toBe(60);
    expect(j.anchorMin.professional).toBe(60);
    expect(j.providenceMin).toBe(120);
    expect(j.wakingMin).toBe(16 * 60);
    expect(j.purgatoryMin).toBe(16 * 60 - 120);
  });

  it('rules Providence only when every anchor meets its 10% floor', () => {
    const es = [
      entry(at(7), at(8, 40), [P('physical')]),
      entry(at(9), at(10, 40), [P('personal')]),
      entry(at(11), at(12, 30), [P('professional')]),
    ];
    const j = judge(periodOf('day', day), es, settings, after);
    expect(j.met).toEqual({ physical: true, personal: true, professional: false });
    expect(j.verdict).toBe('purgatory');
    expect(verdictText(j).ruling).toBe('Purgatory. Short of the floor: Professional 6m.');

    const j2 = judge(periodOf('day', day), [...es, entry(at(13), at(13, 10), [P('professional')])], settings, after);
    expect(j2.verdict).toBe('providence');
    expect(verdictText(j2).ruling).toMatch(/^Providence\./);
  });

  it('counts unanchored activities as Purgatory, separately from unaccounted time', () => {
    const j = judge(periodOf('day', day), [entry(at(20), at(22), [])], settings, after);
    expect(j.providenceMin).toBe(0);
    expect(j.elsewhereMin).toBe(120);
    expect(j.unaccountedMin).toBe(16 * 60 - 120);
    expect(j.purgatoryMin).toBe(16 * 60);
  });

  it('splits entries that cross midnight', () => {
    const e = entry(at(23), at(1, 0, new Date(2026, 11, 9)), [P('personal')]);
    expect(judge(periodOf('day', day), [e], settings, after).anchorMin.personal).toBe(60);
    expect(judge(periodOf('day', new Date(2026, 11, 9)), [e], settings, after).anchorMin.personal).toBe(60);
  });

  it('measures a week in progress only against days that have started', () => {
    const wed = at(12, 0, new Date(2026, 11, 9));
    const j = judge(periodOf('week', day), [], settings, wed);
    expect(j.wakingMin).toBe(3 * 16 * 60); // Mon, Tue, Wed
    expect(j.inProgress).toBe(true);
    expect(verdictText(j).ruling).toMatch(/^Still to reach the floor/);
  });

  it('caps a forgotten Pomodoro at its planned length', () => {
    const e = entry(at(9), null, [P('professional')], 25);
    expect(effectiveEnd(e, at(15))).toBe(at(9, 25));
    expect(judge(periodOf('day', day), [e], settings, at(15)).anchorMin.professional).toBe(25);
  });

  it('ignores deleted entries', () => {
    const e = { ...entry(at(9), at(10), [P('physical')]), deleted: 1 as const };
    expect(judge(periodOf('day', day), [e], settings, after).anchorMin.physical).toBe(0);
  });

  it('writes the observer sentence', () => {
    const j = judge(periodOf('day', day), [entry(at(9), at(11, 40), [P('professional')])], settings, after);
    expect(verdictText(j).observation).toBe(
      "Someone watching your Tuesday would see no Physical, no Personal and 2h 40m of Professional, and 13h 20m they couldn't account for.",
    );
  });
});

describe('dayGaps', () => {
  it('finds unlogged stretches between entries', () => {
    const es = [entry(at(9), at(10), []), entry(at(10, 5), at(11), []), entry(at(12), at(13), [])];
    const g = dayGaps(es, at(0), at(24), at(14));
    expect(g).toEqual([{ start: at(11), end: at(12) }, { start: at(13), end: at(14) }]);
  });
});
