<script lang="ts">
  import { verdictText, type Judgement } from '../lib/judge';
  let { j, big = true }: { j: Judgement; big?: boolean } = $props();
  const t = $derived(verdictText(j));
  const word = $derived(j.verdict === 'providence' ? 'Providence' : 'Purgatory');
</script>

<div class="verdict" class:big>
  <div class="word {j.verdict}">
    {#if j.inProgress}<span class="lean">{j.verdict === 'providence' ? 'On the path to' : 'Leaning'}</span>{/if}
    {word}
  </div>
  <p class="obs">{t.observation}</p>
  <p class="ruling muted">{t.ruling}</p>
</div>

<style>
  .verdict { display: flex; flex-direction: column; gap: 6px; }
  .word { font-size: 26px; font-weight: 800; letter-spacing: -.02em; line-height: 1.15; }
  .big .word { font-size: 38px; }
  .lean { display: block; font-size: 14px; font-weight: 600; letter-spacing: 0; color: var(--muted); }
  .word.providence { color: var(--providence); }
  .word.purgatory { color: #8e8c85; }
  p { margin: 0; text-wrap: pretty; }
  .obs { font-weight: 400; font-size: 16px; line-height: 1.55; }
  .ruling { font-size: 15px; font-weight: 400; }
</style>
