<script lang="ts">
  // Add or edit one time entry on a given day. Times are local clock times on that day;
  // an end earlier than the start means it ran past midnight.
  import { app, backfill, updateEntry, deleteEntry } from '../lib/store.svelte';
  import { atClock, fmtClock, DAY_MS } from '../lib/time';
  import type { TimeEntry } from '../lib/types';

  let {
    day, entry = null, start = null, end = null, onclose,
  }: { day: Date; entry?: TimeEntry | null; start?: number | null; end?: number | null; onclose: () => void } = $props();

  // Seed the form once from whatever it was opened with.
  const init = (() => ({
    activityId: entry?.activityId ?? app.activeActivities[0]?.id ?? '',
    from: fmtClock(entry?.start ?? start ?? Date.now() - 30 * 60_000),
    to: fmtClock(entry?.end ?? end ?? Date.now()),
    note: entry?.note ?? '',
  }))();
  let activityId = $state(init.activityId);
  let from = $state(init.from);
  let to = $state(init.to);
  let note = $state(init.note);
  let error = $state('');
  let armed = $state(false);

  const choices = $derived(
    app.activities.filter((a) => !a.deleted && (!a.archived || a.id === entry?.activityId)).sort((a, b) => a.order - b.order),
  );

  async function save() {
    const base = entry ? new Date(entry.start) : day;
    const s = atClock(base, from);
    let e = atClock(base, to);
    if (e <= s) e += DAY_MS;
    if (e > Date.now() + 60_000) {
      error = 'That ends in the future.';
      return;
    }
    if (entry) await updateEntry(entry.id, { activityId, start: s, end: e, note });
    else await backfill(activityId, s, e);
    onclose();
  }
  async function remove() {
    if (!entry) return;
    if (!armed) {
      armed = true;
      setTimeout(() => (armed = false), 4000);
      return;
    }
    await deleteEntry(entry.id);
    onclose();
  }
</script>

<div class="form">
  <label class="field">Activity
    <select bind:value={activityId}>
      {#each choices as a (a.id)}<option value={a.id}>{a.name}</option>{/each}
    </select>
  </label>
  <div class="row">
    <label class="field grow">From <input type="time" bind:value={from} /></label>
    <label class="field grow">To <input type="time" bind:value={to} /></label>
  </div>
  {#if entry}
    <label class="field">Note <input type="text" bind:value={note} placeholder="Optional" /></label>
  {/if}
  {#if error}<div class="small err">{error}</div>{/if}
  <div class="row">
    <button class="btn primary full" onclick={save}>{entry ? 'Save' : 'Log it'}</button>
    <button class="btn ghost" onclick={onclose}>Cancel</button>
  </div>
  {#if entry && entry.end !== null}
    <button class="btn danger full" onclick={remove}>{armed ? 'Tap again to delete' : 'Delete'}</button>
  {/if}
</div>

<style>
  .form { display: flex; flex-direction: column; gap: 10px; padding-top: 10px; }
  .grow { flex: 1; }
  .err { color: #ff8a80; }
</style>
