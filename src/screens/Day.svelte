<script lang="ts">
  import { app, saveDayClose } from '../lib/store.svelte';
  import { judge, dayGaps, effectiveEnd, screenTimeLine, verdictText } from '../lib/judge';
  import { periodOf, shiftPeriod, periodLabel, dateKey, fmtClock, fmtDur, MIN } from '../lib/time';
  import EntryForm from '../components/EntryForm.svelte';
  import PathBar from '../components/PathBar.svelte';
  import Verdict from '../components/Verdict.svelte';

  let period = $state(periodOf('day', new Date()));
  const isToday = $derived(period.start.getTime() === periodOf('day', new Date(app.now)).start.getTime());
  const from = $derived(period.start.getTime());
  const to = $derived(period.end.getTime());
  const dayEntries = $derived(
    app.entries.filter((e) => e.start < to && effectiveEnd(e, app.now) > from).sort((a, b) => a.start - b.start),
  );
  const gaps = $derived(dayGaps(dayEntries, from, to, app.now));
  const j = $derived(judge(period, app.entries, app.settings, app.now));
  const key = $derived(dateKey(period.start));
  const closed = $derived(app.dayCloses.find((d) => d.date === key && !d.deleted));

  type Row = { kind: 'entry'; id: string; at: number } | { kind: 'gap'; start: number; end: number; at: number };
  const rows = $derived<Row[]>(
    [
      ...dayEntries.map((e) => ({ kind: 'entry' as const, id: e.id, at: e.start })),
      ...gaps.map((g) => ({ kind: 'gap' as const, start: g.start, end: g.end, at: g.start + 1 })),
    ].sort((a, b) => a.at - b.at),
  );

  let open = $state<string | null>(null); // entry id, 'new', or 'gap:<start>'
  let gapFill = $state<{ start: number; end: number } | null>(null);

  // Screen Time and reflection
  let stH = $state<number | null>(null);
  let stM = $state<number | null>(null);
  let reflection = $state('');
  let loadedFor = '';
  $effect(() => {
    if (loadedFor === key) return;
    loadedFor = key;
    const c = app.dayCloses.find((d) => d.date === key);
    stH = c?.screenTimeMin != null ? Math.floor(c.screenTimeMin / 60) : null;
    stM = c?.screenTimeMin != null ? c.screenTimeMin % 60 : null;
    reflection = c?.reflection ?? '';
  });
  const screenMin = $derived(stH == null && stM == null ? null : (stH ?? 0) * 60 + (stM ?? 0));

  function go(dir: -1 | 1) {
    period = shiftPeriod(period, dir);
    open = null;
  }
  async function closeDay() {
    const t = verdictText(j);
    const line = screenTimeLine(j.unaccountedMin, screenMin);
    await saveDayClose(key, {
      screenTimeMin: screenMin,
      reflection,
      verdict: [t.observation, t.ruling, line].filter(Boolean).join(' '),
      closedAt: Date.now(),
    });
  }
  async function saveNotes() {
    await saveDayClose(key, { screenTimeMin: screenMin, reflection });
  }
</script>

<div class="page">
  <div class="spread">
    <button class="icon-btn" onclick={() => go(-1)} aria-label="Previous day">‹</button>
    <h1 class="title">{periodLabel(period, new Date(app.now))}</h1>
    <button class="icon-btn" onclick={() => go(1)} aria-label="Next day" disabled={isToday} style:opacity={isToday ? 0.2 : 1}>›</button>
  </div>

  <div class="cols">
    <div>
      <section class="card list">
        {#if rows.length === 0}
          <p class="muted empty">Nothing logged{isToday ? ' yet' : ''}.</p>
        {/if}
        {#each rows as r (r.kind === 'entry' ? r.id : `g${r.start}`)}
          {#if r.kind === 'entry'}
            {@const e = dayEntries.find((x) => x.id === r.id)!}
            {@const a = app.activityById(e.activityId)}
            {@const endAt = effectiveEnd(e, app.now)}
            <div class="item">
              <button class="entry" onclick={() => (open = open === e.id ? null : e.id)}>
                <span class="time muted">{fmtClock(e.start)}–{e.end === null ? 'now' : fmtClock(endAt)}</span>
                <span class="what"><span class="dots">{#each e.splits as s (s.anchor)}<span class="dot {s.anchor}"></span>{:else}<span class="dot none"></span>{/each}</span>
                  {a?.name ?? 'Deleted activity'}</span>
                <span class="dur">{fmtDur((endAt - e.start) / MIN)}</span>
              </button>
              {#if open === e.id}
                <EntryForm day={period.start} entry={e} onclose={() => (open = null)} />
              {/if}
            </div>
          {:else}
            <div class="item">
              <button class="entry gap" onclick={() => { gapFill = { start: r.start, end: r.end }; open = `gap:${r.start}`; }}>
                <span class="time">{fmtClock(r.start)}–{fmtClock(r.end)}</span>
                <span class="what">Unaccounted</span>
                <span class="dur">Fill</span>
              </button>
              {#if open === `gap:${r.start}` && gapFill}
                <EntryForm day={period.start} start={gapFill.start} end={gapFill.end} onclose={() => (open = null)} />
              {/if}
            </div>
          {/if}
        {/each}
        {#if open === 'new'}
          <EntryForm day={period.start} start={isToday ? null : from + 9 * 60 * MIN} end={isToday ? null : from + 10 * 60 * MIN} onclose={() => (open = null)} />
        {:else}
          <button class="btn ghost full add" onclick={() => (open = 'new')}>+ Add time</button>
        {/if}
      </section>
    </div>

    <div>
      <section class="card close">
        {#if closed?.closedAt}
          <div class="muted small">Closed at {fmtClock(closed.closedAt)}</div>
          <p class="stored">{closed.verdict}</p>
          <PathBar {j} />
        {:else}
          <Verdict {j} big={false} />
          <PathBar {j} />
        {/if}
        <div class="field-group">
          <div class="muted small">Screen Time on your phone</div>
          <div class="row">
            <label class="field grow"><input type="number" inputmode="numeric" min="0" max="24" placeholder="h" bind:value={stH} onchange={saveNotes} /></label>
            <span class="muted">h</span>
            <label class="field grow"><input type="number" inputmode="numeric" min="0" max="59" placeholder="m" bind:value={stM} onchange={saveNotes} /></label>
            <span class="muted">m</span>
          </div>
          {#if screenMin !== null}<div class="small">{screenTimeLine(j.unaccountedMin, screenMin)}</div>{/if}
        </div>
        <label class="field">One line on the day
          <textarea bind:value={reflection} onchange={saveNotes} placeholder="Optional"></textarea>
        </label>
        <button class="btn primary full" onclick={closeDay}>{closed?.closedAt ? 'Close again' : 'Close the day'}</button>
      </section>
    </div>
  </div>
</div>

<style>
  .title { margin: 0; font-size: 22px; text-align: center; }
  .list { display: flex; flex-direction: column; padding: 6px 14px; }
  .empty { margin: 10px 0; }
  .item { border-bottom: 1px solid var(--line); padding: 2px 0 8px; }
  .entry {
    width: 100%; min-height: 50px; background: none; border: 0; padding: 6px 0; text-align: left;
    display: grid; grid-template-columns: 96px 1fr auto; align-items: center; gap: 8px;
  }
  .entry:active { opacity: .7; }
  .time { font-size: 14px; }
  .what { display: inline-flex; align-items: center; gap: 8px; font-weight: 600; min-width: 0; }
  .dur { font-size: 15px; font-weight: 600; }
  .gap { color: var(--faint); }
  .gap .what { font-weight: 500; font-style: italic; }
  .gap .dur { color: var(--accent); }
  .add { margin-top: 6px; color: var(--muted); }
  .close { display: flex; flex-direction: column; gap: 14px; }
  .stored { margin: 0; font-weight: 400; line-height: 1.55; }
  .field-group { display: flex; flex-direction: column; gap: 6px; }
  .grow { flex: 1; }
</style>
