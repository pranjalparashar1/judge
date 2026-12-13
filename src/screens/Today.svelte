<script lang="ts">
  import { app, startTimer, stopTimer, discardTimer, quickLog } from '../lib/store.svelte';
  import { judge } from '../lib/judge';
  import { periodOf, fmtTimer, fmtDur, weekdayName, MIN } from '../lib/time';
  import { unlockAudio } from '../lib/sound';
  import PathBar from '../components/PathBar.svelte';
  import AnchorRows from '../components/AnchorRows.svelte';
  import Verdict from '../components/Verdict.svelte';

  const today = $derived(periodOf('day', new Date(app.now)));
  const j = $derived(judge(today, app.entries, app.settings, app.now));
  const running = $derived(app.running);
  const runningActivity = $derived(running ? app.activityById(running.activityId) : undefined);

  let picked = $state<string | null>(null);
  const pickedActivity = $derived(picked ? app.activityById(picked) : undefined);
  const durations = $derived.by(() => {
    const d = new Set([15, 30, 45, 60, 90]);
    if (pickedActivity) d.add(pickedActivity.defaultMinutes);
    return [...d].sort((a, b) => a - b);
  });

  let discardArmed = $state(false);
  let discardTimerId: ReturnType<typeof setTimeout>;

  function pick(id: string) {
    unlockAudio();
    picked = picked === id ? null : id;
  }
  async function focus(min: number | null) {
    if (!picked) return;
    unlockAudio();
    await startTimer(picked, min);
    picked = null;
  }
  async function done(min: number) {
    if (!picked) return;
    await quickLog(picked, min);
    picked = null;
  }
  function discard() {
    if (!discardArmed) {
      discardArmed = true;
      discardTimerId = setTimeout(() => (discardArmed = false), 4000);
      return;
    }
    clearTimeout(discardTimerId);
    discardArmed = false;
    void discardTimer();
  }

  const elapsed = $derived(running ? app.now - running.start : 0);
  const remaining = $derived(running?.plannedMin ? running.start + running.plannedMin * MIN - app.now : 0);
  const progress = $derived(running?.plannedMin ? Math.min(1, elapsed / (running.plannedMin * MIN)) : 0);
  const evening = $derived(new Date(app.now).getHours() >= 19);
</script>

<div class="page">
  <div class="spread">
    <div>
      <div class="muted small">{weekdayName(today.start)}</div>
      <h1>Today</h1>
    </div>
  </div>

  <div class="cols">
    <div>
      {#if running}
        <section class="card timer">
          <div class="spread">
            <span class="row"><span class="dots">{#each running.splits as s (s.anchor)}<span class="dot {s.anchor}"></span>{/each}</span>
              <b>{runningActivity?.name ?? 'Activity'}</b></span>
            <span class="muted small">{running.plannedMin ? `Focus ${running.plannedMin}m` : 'Open timer'}</span>
          </div>
          <div class="clock">{running.plannedMin ? fmtTimer(remaining) : fmtTimer(elapsed)}</div>
          {#if running.plannedMin}
            <div class="track"><div class="fill-t" style:transform={`scaleX(${progress})`}></div></div>
          {/if}
          <div class="row">
            <button class="btn primary full" onclick={stopTimer}>Stop and log</button>
            <button class="btn ghost" onclick={discard}>{discardArmed ? 'Tap again' : 'Discard'}</button>
          </div>
        </section>
      {/if}

      <section class="card log">
        <div class="muted small">{running ? 'Switch to, or log something done' : 'Start a timer, or log something done'}</div>
        <div class="chips">
          {#each app.activeActivities as a (a.id)}
            <button class="chip" class:on={picked === a.id} onclick={() => pick(a.id)}>
              <span class="dots">{#each a.anchors as s (s.anchor)}<span class="dot {s.anchor}"></span>{:else}<span class="dot none"></span>{/each}</span>
              {a.name}
            </button>
          {/each}
        </div>
        {#if pickedActivity}
          <div class="actions">
            <div class="row">
              <button class="btn primary full" onclick={() => focus(app.settings.pomodoroMin)}>Focus {app.settings.pomodoroMin}m</button>
              <button class="btn full" onclick={() => focus(null)}>Open timer</button>
            </div>
            <div class="muted small">Already done</div>
            <div class="chips">
              {#each durations as d (d)}
                <button class="chip" onclick={() => done(d)}>{fmtDur(d)}</button>
              {/each}
            </div>
          </div>
        {/if}
      </section>
    </div>

    <div>
      <section class="card">
        <Verdict {j} big={false} />
      </section>
      <section class="card"><PathBar {j} /></section>
      <section class="card"><AnchorRows {j} /></section>
      {#if evening}
        <a class="btn full" href="#/day">Close the day</a>
      {/if}
    </div>
  </div>
</div>

<style>
  .timer { display: flex; flex-direction: column; gap: 12px; border-color: #3b2a22; }
  .clock { font-size: 56px; font-weight: 700; letter-spacing: -.02em; line-height: 1; text-align: center; padding: 6px 0; }
  .track { height: 6px; border-radius: 99px; background: var(--surface2); overflow: hidden; }
  .fill-t { height: 100%; background: var(--accent); transform-origin: left; transition: transform 1s linear; }
  .log { display: flex; flex-direction: column; gap: 12px; }
  .chips { display: flex; flex-wrap: wrap; gap: 8px; }
  .actions { display: flex; flex-direction: column; gap: 10px; padding-top: 4px; border-top: 1px solid var(--line); padding-top: 12px; animation: up .3s cubic-bezier(.25,.6,.3,1) both; }
  a.btn { text-decoration: none; }
</style>
