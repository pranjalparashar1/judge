<script lang="ts">
  // Each anchor against its floor: how far along, and whether it's met.
  import { ANCHORS, ANCHOR_LABEL } from '../lib/types';
  import { fmtDur } from '../lib/time';
  import type { Judgement } from '../lib/judge';

  let { j }: { j: Judgement } = $props();
</script>

<div class="rows">
  {#each ANCHORS as a (a)}
    {@const pct = j.floorMin[a] > 0 ? Math.min(1, j.anchorMin[a] / j.floorMin[a]) : 0}
    <div class="row-a">
      <div class="spread">
        <span class="name"><span class="dot {a}"></span>{ANCHOR_LABEL[a]}</span>
        <span class="nums">
          {fmtDur(j.anchorMin[a])}<span class="muted">&nbsp;/&nbsp;{fmtDur(j.floorMin[a])}</span>
          {#if j.met[a]}<span class="ok" aria-label="floor met">✓</span>{/if}
        </span>
      </div>
      <div class="track"><div class="fill {a}" style:transform={`scaleX(${pct})`}></div></div>
    </div>
  {/each}
</div>

<style>
  .rows { display: flex; flex-direction: column; gap: 14px; }
  .row-a { display: flex; flex-direction: column; gap: 6px; }
  .name { display: inline-flex; align-items: center; gap: 8px; font-weight: 600; }
  .nums { font-size: 15px; font-weight: 600; }
  .ok { color: var(--ink); margin-left: 6px; }
  .track { height: 8px; border-radius: 99px; background: var(--surface2); overflow: hidden; }
  .track .fill { height: 100%; transform-origin: left; transition: transform .52s cubic-bezier(.32,.72,0,1); }
</style>
