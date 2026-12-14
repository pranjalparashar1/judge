<script lang="ts">
  // The whole app on one screen: the verdict, the clock if one is running, log something, today's log.
  import { app, startTimer, stopTimer, quickLog, deleteEntry } from '../lib/store.svelte';
  import { judge, effectiveEnd } from '../lib/judge';
  import { periodOf, fmtTimer, fmtDur, fmtClock, weekdayName } from '../lib/time';
  import { ANCHORS, ANCHOR_LABEL } from '../lib/types';
  import { unlockAudio } from '../lib/sound';

  // Fixed rules: 16 waking hours, and each anchor needs 10% of them for Providence.
  const rules = $derived({ ...app.settings, wakingHoursPerDay: 16, floors: { physical: 0.1, personal: 0.1, professional: 0.1 } });

  let span = $state<'day' | 'week'>('day');
  const now = $derived(new Date(app.now));
  const today = $derived(periodOf('day', now));
  const j = $derived(judge(periodOf(span, now), app.entries, rules, app.now));
  const total = $derived(Math.max(1, j.wakingMin));
  const isProv = $derived(j.verdict === 'providence');
  const short = $derived(ANCHORS.filter((a) => !j.met[a]));

  const running = $derived(app.running);
  const runningName = $derived(running ? (app.activityById(running.activityId)?.name ?? 'Activity') : '');

  let picked = $state<string | null>(null);
  const pickedName = $derived(picked ? app.activityById(picked)?.name : '');

  function pick(id: string) {
    unlockAudio();
    picked = picked === id ? null : id;
  }
  async function start() {
    if (!picked) return;
    await startTimer(picked, null);
    picked = null;
  }
  async function done(min: number) {
    if (!picked) return;
    await quickLog(picked, min);
    picked = null;
  }

  const todayEntries = $derived(
    app.entries
      .filter((e) => !e.deleted && e.end !== null && e.start < today.end.getTime() && e.end > today.start.getTime())
      .sort((a, b) => b.start - a.start),
  );
  // Today's log, one row per activity with its total; tap a row to see the entries behind it.
  const todayLog = $derived.by(() => {
    const groups = new Map<string, { id: string; entries: typeof todayEntries; min: number }>();
    for (const e of todayEntries) {
      const g = groups.get(e.activityId) ?? { id: e.activityId, entries: [], min: 0 };
      g.entries.push(e);
      g.min += (effectiveEnd(e, app.now) - e.start) / 60000;
      groups.set(e.activityId, g);
    }
    return [...groups.values()].sort((a, b) => b.min - a.min);
  });
  let open = $state<string | null>(null);
  let armed = $state<string | null>(null);
  function remove(id: string) {
    if (armed !== id) {
      armed = id;
      setTimeout(() => armed === id && (armed = null), 3000);
      return;
    }
    armed = null;
    void deleteEntry(id);
  }
</script>

<div class="page">
  <header class="spread">
    <span class="muted">{weekdayName(today.start)}</span>
    <a class="gear" href="#/settings" aria-label="Settings">
      <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><path d="M4 7h10M18 7h2M4 17h4M12 17h8"/><circle cx="16" cy="7" r="2"/><circle cx="10" cy="17" r="2"/></svg>
    </a>
  </header>

  <section class="verdict">
    <div class="seg">
      <button class:on={span === 'day'} onclick={() => (span = 'day')}>Today</button>
      <button class:on={span === 'week'} onclick={() => (span = 'week')}>This week</button>
    </div>
    <div class="word" class:prov={isProv}>{isProv ? 'Providence' : 'Purgatory'}</div>
    <p class="muted why">
      {#if isProv}Every anchor got its share.{:else}Still short: {short.map((a) => `${ANCHOR_LABEL[a]} ${fmtDur(j.floorMin[a] - j.anchorMin[a])}`).join(', ')}.{/if}
    </p>

    <div class="bar" role="img" aria-label={`Providence ${fmtDur(j.providenceMin)}, Purgatory ${fmtDur(j.purgatoryMin)}`}>
      {#each ANCHORS as a (a)}<div class="fill {a}" style:flex-grow={j.anchorMin[a] / total}></div>{/each}
      <div style:flex-grow={Math.max(0, 1 - j.providenceMin / total)}></div>
    </div>
    <div class="spread small">
      <span><b>Providence</b> {fmtDur(j.providenceMin)}</span>
      <span class="muted">{fmtDur(j.purgatoryMin)} Purgatory</span>
    </div>

    <div class="anchors">
      {#each ANCHORS as a (a)}
        <div class="anchor" class:met={j.met[a]}>
          <span class="row"><span class="dot {a}"></span>{ANCHOR_LABEL[a]}</span>
          <b>{fmtDur(j.anchorMin[a])}{#if j.met[a]} ✓{/if}</b>
          <span class="muted tiny">of {fmtDur(j.floorMin[a])}</span>
        </div>
      {/each}
    </div>
  </section>

  {#if running}
    <section class="card timer">
      <div class="row"><span class="dots">{#each running.splits as s (s.anchor)}<span class="dot {s.anchor}"></span>{/each}</span><b>{runningName}</b></div>
      <div class="clock">{fmtTimer(app.now - running.start)}</div>
      <button class="btn primary full" onclick={stopTimer}>Stop</button>
    </section>
  {/if}

  <section class="card log">
    <b>What did you do?</b>
    <div class="chips">
      {#each app.activeActivities as a (a.id)}
        <button class="chip" class:on={picked === a.id} onclick={() => pick(a.id)}>
          <span class="dots">{#each a.anchors as s (s.anchor)}<span class="dot {s.anchor}"></span>{:else}<span class="dot none"></span>{/each}</span>
          {a.name}
        </button>
      {/each}
    </div>
    {#if picked}
      <div class="pick">
        <div class="muted small">{pickedName}: how long?</div>
        <div class="chips">
          {#each [15, 30, 60, 120] as d (d)}<button class="chip" onclick={() => done(d)}>{fmtDur(d)}</button>{/each}
          <button class="chip start" onclick={start}>▶ Start now</button>
        </div>
      </div>
    {/if}
  </section>

  {#if todayLog.length}
    <section class="list">
      <h2>Today's log</h2>
      {#each todayLog as g (g.id)}
        {@const a = app.activityById(g.id)}
        <button class="item spread" class:open={open === g.id} onclick={() => (open = open === g.id ? null : g.id)}>
          <span class="row"><span class="dots">{#each a?.anchors ?? [] as s (s.anchor)}<span class="dot {s.anchor}"></span>{:else}<span class="dot none"></span>{/each}</span>{a?.name ?? 'Activity'}</span>
          <span class="row"><b class="total">{fmtDur(g.min)}</b><span class="muted small count">{g.entries.length > 1 ? `×${g.entries.length}` : ''}</span><span class="chev">›</span></span>
        </button>
        {#if open === g.id}
          <div class="entries">
            {#each g.entries as e (e.id)}
              <div class="entry spread">
                <span class="muted small">{fmtClock(e.start)}–{fmtClock(effectiveEnd(e, app.now))}</span>
                <span class="row">
                  <span class="small">{fmtDur((effectiveEnd(e, app.now) - e.start) / 60000)}</span>
                  <button class="x" class:armed={armed === e.id} onclick={() => remove(e.id)} aria-label="Delete">{armed === e.id ? 'Delete?' : '×'}</button>
                </span>
              </div>
            {/each}
          </div>
        {/if}
      {/each}
    </section>
  {/if}
</div>

<style>
  header { min-height: 44px; }
  .gear { color: var(--muted); width: 44px; height: 44px; display: grid; place-items: center; margin-right: -10px; }
  .gear svg { width: 24px; height: 24px; }
  .verdict { display: flex; flex-direction: column; gap: 10px; }
  .seg { display: flex; gap: 6px; }
  .seg button { border: 0; background: none; padding: 6px 12px; border-radius: 99px; font-size: 14px; font-weight: 600; color: var(--muted); }
  .seg button.on { background: var(--surface2); color: var(--ink); }
  .word { font-size: 48px; font-weight: 800; letter-spacing: -.03em; line-height: 1.05; color: var(--muted); }
  .word.prov { color: var(--providence); }
  .why { margin: -4px 0 4px; font-size: 15px; }
  .bar { display: flex; height: 14px; border-radius: 99px; overflow: hidden; background: var(--purgatory); }
  .bar > div { flex-basis: 0; min-width: 0; }
  .anchors { display: grid; grid-template-columns: repeat(3, 1fr); gap: 8px; margin-top: 4px; }
  .anchor { display: flex; flex-direction: column; gap: 2px; padding: 10px 12px; border-radius: 12px; background: var(--surface); border: 1px solid var(--line); font-size: 14px; }
  .anchor b { font-size: 18px; }
  .anchor.met { border-color: var(--accent); }
  .tiny { font-size: 12px; }
  .timer { display: flex; flex-direction: column; gap: 10px; }
  .clock { font-size: 52px; font-weight: 700; letter-spacing: -.02em; line-height: 1; text-align: center; padding: 4px 0; }
  .log { display: flex; flex-direction: column; gap: 12px; }
  .chips { display: flex; flex-wrap: wrap; gap: 8px; }
  .pick { display: flex; flex-direction: column; gap: 8px; border-top: 1px solid var(--line); padding-top: 12px; animation: up .3s cubic-bezier(.25,.6,.3,1) both; }
  .chip.start { background: var(--accent); color: var(--accent-ink); border-color: transparent; }
  .list { display: flex; flex-direction: column; }
  .list h2 { margin-bottom: 6px; }
  .item { min-height: 52px; border: 0; border-bottom: 1px solid var(--line); background: none; width: 100%; text-align: left; font-size: 15px; padding: 0; }
  .total { font-weight: 700; }
  .count { min-width: 22px; }
  .chev { color: var(--faint); font-size: 20px; transition: transform .2s; }
  .item.open .chev { transform: rotate(90deg); }
  .entries { padding: 4px 0 8px 20px; border-bottom: 1px solid var(--line); animation: up .25s cubic-bezier(.25,.6,.3,1) both; }
  .entry { min-height: 40px; }
  .x { border: 0; background: none; color: var(--faint); min-width: 36px; height: 36px; font-size: 18px; border-radius: 8px; }
  .x.armed { color: #a03a2a; font-size: 13px; font-weight: 700; }
</style>
