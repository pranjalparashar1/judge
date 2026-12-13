<script lang="ts">
  import { app } from '../lib/store.svelte';
  import { judge } from '../lib/judge';
  import { periodOf, shiftPeriod, periodLabel, addDays, type PeriodKind } from '../lib/time';
  import PathBar from '../components/PathBar.svelte';
  import AnchorRows from '../components/AnchorRows.svelte';
  import Verdict from '../components/Verdict.svelte';

  let kind = $state<PeriodKind>('week');
  let ref = $state(new Date());
  const period = $derived(periodOf(kind, ref));
  const j = $derived(judge(period, app.entries, app.settings, app.now));
  const isCurrent = $derived(period.end.getTime() > app.now);

  // Each day in the week or month, judged on its own.
  const days = $derived.by(() => {
    if (kind === 'day') return [];
    const out: { date: Date; share: number; verdict: string; future: boolean }[] = [];
    for (let i = 0; i < period.days; i++) {
      const d = addDays(period.start, i);
      const future = d.getTime() > app.now;
      const dj = judge(periodOf('day', d), app.entries, app.settings, app.now);
      out.push({ date: d, share: dj.wakingMin ? dj.providenceMin / dj.wakingMin : 0, verdict: dj.verdict, future });
    }
    return out;
  });
  const lead = $derived(kind === 'month' ? (period.start.getDay() + 6) % 7 : 0);

  function go(dir: -1 | 1) {
    ref = shiftPeriod(period, dir).start;
  }
  function setKind(k: PeriodKind) {
    kind = k;
    ref = new Date();
  }
</script>

<div class="page">
  <div class="seg" role="tablist">
    {#each ['day', 'week', 'month'] as const as k (k)}
      <button role="tab" aria-selected={kind === k} class:on={kind === k} onclick={() => setKind(k)}>{k[0].toUpperCase() + k.slice(1)}</button>
    {/each}
  </div>
  <div class="spread">
    <button class="icon-btn" onclick={() => go(-1)} aria-label="Earlier">‹</button>
    <div class="label">{periodLabel(period, new Date(app.now))}</div>
    <button class="icon-btn" onclick={() => go(1)} aria-label="Later" disabled={isCurrent} style:opacity={isCurrent ? 0.2 : 1}>›</button>
  </div>

  <div class="cols">
    <div>
      <section class="card"><Verdict {j} /></section>
      <section class="card"><PathBar {j} /></section>
    </div>
    <div>
      <section class="card"><AnchorRows {j} /></section>
      {#if days.length}
        <section class="card">
          <div class="grid" class:month={kind === 'month'}>
            {#if kind === 'month'}
              {#each ['M', 'T', 'W', 'T', 'F', 'S', 'S'] as w, i (i)}<div class="wk muted">{w}</div>{/each}
              {#each Array(lead) as _, i (i)}<div></div>{/each}
            {/if}
            {#each days as d (d.date.getTime())}
              <div class="day {d.verdict}" class:future={d.future} title={d.date.toDateString()}>
                <div class="fillday" style:transform={`scaleY(${d.future ? 0 : Math.min(1, d.share / 0.3)})`}></div>
                <span>{kind === 'week' ? ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'][(d.date.getDay() + 6) % 7] : d.date.getDate()}</span>
              </div>
            {/each}
          </div>
          <p class="muted small key">Each day fills as its anchor time nears the floors. Bright means every floor was met.</p>
        </section>
      {/if}
    </div>
  </div>
</div>

<style>
  .seg { display: flex; background: var(--surface); border: 1px solid var(--line); border-radius: 12px; padding: 4px; gap: 4px; margin-top: 6px; }
  .seg button { flex: 1; min-height: 40px; border: 0; border-radius: 9px; background: transparent; color: var(--muted); font-weight: 600; font-size: 15px; }
  .seg button.on { background: var(--surface2); color: var(--ink); }
  .label { font-weight: 700; font-size: 18px; }
  .grid { display: grid; grid-template-columns: repeat(7, 1fr); gap: 6px; }
  .wk { text-align: center; font-size: 12px; }
  .day {
    position: relative; overflow: hidden; aspect-ratio: 1; border-radius: 8px; background: var(--surface2);
    display: grid; place-items: center; font-size: 13px; font-weight: 600; color: var(--muted);
  }
  .grid:not(.month) .day { aspect-ratio: auto; height: 64px; }
  .day span { position: relative; }
  .fillday { position: absolute; inset: 0; background: #4a4943; transform-origin: bottom; }
  .day.providence .fillday { background: var(--providence); }
  .day.providence:not(.future) span { color: #000; }
  .day.future { background: transparent; border: 1px dashed var(--line); }
  .key { margin: 12px 0 0; }
</style>
