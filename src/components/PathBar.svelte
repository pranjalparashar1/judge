<script lang="ts">
  // Providence vs Purgatory as one bar: anchor time (coloured by anchor) from the left, Purgatory grey behind.
  // The tick marks where the floors add up to (30% by default).
  import { ANCHORS } from '../lib/types';
  import { fmtDur } from '../lib/time';
  import type { Judgement } from '../lib/judge';

  let { j }: { j: Judgement } = $props();
  const total = $derived(Math.max(1, j.wakingMin));
  const floorPct = $derived(ANCHORS.reduce((t, a) => t + j.floorMin[a], 0) / total);
</script>

<div class="path">
  <div class="bar" role="img" aria-label={`Providence ${fmtDur(j.providenceMin)}, Purgatory ${fmtDur(j.purgatoryMin)}`}>
    {#each ANCHORS as a (a)}
      <div class="fill {a}" style:flex-grow={j.anchorMin[a] / total}></div>
    {/each}
    <div class="rest" style:flex-grow={Math.max(0, 1 - j.providenceMin / total)}></div>
    <div class="tick" style:left={`${Math.min(100, floorPct * 100)}%`}></div>
  </div>
  <div class="spread legend">
    <span><b class="prov">Providence</b> {fmtDur(j.providenceMin)}</span>
    <span class="muted">{fmtDur(j.purgatoryMin)} <b>Purgatory</b></span>
  </div>
</div>

<style>
  .path { display: flex; flex-direction: column; gap: 8px; }
  .bar { position: relative; display: flex; height: 14px; border-radius: 99px; overflow: hidden; background: var(--purgatory); }
  .bar > div { flex-basis: 0; min-width: 0; }
  .rest { background: var(--purgatory); }
  .tick { position: absolute; top: -2px; bottom: -2px; width: 2px; margin-left: -1px; background: var(--ink); opacity: .55; }
  .legend { font-size: 14px; }
  .legend b { font-weight: 700; }
  .prov { color: var(--providence); }
</style>
