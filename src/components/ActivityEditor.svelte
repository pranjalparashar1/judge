<script lang="ts">
  import { saveActivity } from '../lib/store.svelte';
  import { ANCHORS, ANCHOR_LABEL, type Activity, type AnchorId } from '../lib/types';

  let { activity, onclose }: { activity: Activity; onclose: () => void } = $props();

  const init = (() => {
    const w: Record<AnchorId, number> = { physical: 0, personal: 0, professional: 0 };
    for (const s of activity.anchors) w[s.anchor] = Math.round(s.weight * 100);
    return { name: activity.name, w, mins: activity.defaultMinutes };
  })();
  let name = $state(init.name);
  let weights = $state(init.w);
  let mins = $state(init.mins);
  let error = $state('');
  let armed = $state(false);

  const on = $derived(ANCHORS.filter((a) => weights[a] > 0));

  function toggle(a: AnchorId) {
    if (weights[a] > 0) weights[a] = 0;
    else weights[a] = 1;
    // Split evenly whenever the set of anchors changes; fine-tune after.
    const sel = ANCHORS.filter((x) => weights[x] > 0);
    for (const x of sel) weights[x] = Math.round(100 / sel.length);
  }
  // Two anchors: one slider sets the split between them.
  function setSplit(v: number) {
    if (on.length !== 2) return;
    weights[on[0]] = v;
    weights[on[1]] = 100 - v;
  }

  async function save() {
    if (!name.trim()) {
      error = 'Give it a name.';
      return;
    }
    const total = on.reduce((t, a) => t + weights[a], 0) || 1;
    await saveActivity({
      ...activity,
      name: name.trim(),
      anchors: on.map((a) => ({ anchor: a, weight: weights[a] / total })),
      defaultMinutes: Math.max(5, Math.round(mins || 30)),
    });
    onclose();
  }
  async function archive() {
    if (!armed) {
      armed = true;
      setTimeout(() => (armed = false), 4000);
      return;
    }
    await saveActivity({ ...activity, archived: !activity.archived });
    onclose();
  }
</script>

<div class="ed">
  <label class="field">Name <input type="text" bind:value={name} placeholder="e.g. Swimming" /></label>
  <div class="field-like">
    <div class="muted small">Anchors</div>
    <div class="chips">
      {#each ANCHORS as a (a)}
        <button class="chip" class:on={weights[a] > 0} onclick={() => toggle(a)}><span class="dot {a}"></span>{ANCHOR_LABEL[a]}</button>
      {/each}
    </div>
    {#if on.length === 0}
      <div class="small muted">No anchor: time on this counts as Purgatory.</div>
    {:else if on.length === 2}
      <input class="slider" type="range" min="10" max="90" step="5" value={weights[on[0]]} oninput={(e) => setSplit(+e.currentTarget.value)} />
      <div class="spread small"><span>{ANCHOR_LABEL[on[0]]} {weights[on[0]]}%</span><span>{weights[on[1]]}% {ANCHOR_LABEL[on[1]]}</span></div>
    {:else if on.length === 3}
      <div class="small muted">Split in three, a third each.</div>
    {/if}
  </div>
  <label class="field">Usual length (minutes) <input type="number" inputmode="numeric" min="5" step="5" bind:value={mins} /></label>
  {#if error}<div class="small err">{error}</div>{/if}
  <div class="row">
    <button class="btn primary full" onclick={save}>Save</button>
    <button class="btn ghost" onclick={onclose}>Cancel</button>
  </div>
  {#if activity.updatedAt && activity.name}
    <button class="btn ghost full" onclick={archive}>{armed ? 'Tap again' : activity.archived ? 'Bring back' : 'Archive'}</button>
  {/if}
</div>

<style>
  .ed { display: flex; flex-direction: column; gap: 12px; padding: 10px 0 6px; }
  .field-like { display: flex; flex-direction: column; gap: 8px; }
  .chips { display: flex; flex-wrap: wrap; gap: 8px; }
  .slider { width: 100%; accent-color: var(--accent); }
  .err { color: #ff8a80; }
</style>
