<script lang="ts">
  import { app } from './lib/store.svelte';
  import Today from './screens/Today.svelte';
  import Day from './screens/Day.svelte';
  import Judge from './screens/Judge.svelte';
  import Settings from './screens/Settings.svelte';

  const routes = { today: Today, day: Day, judge: Judge, settings: Settings } as const;
  type Route = keyof typeof routes;
  const parse = (): Route => {
    const r = location.hash.replace(/^#\/?/, '') as Route;
    return r in routes ? r : 'today';
  };
  let route = $state<Route>(parse());
  $effect(() => {
    const on = () => {
      route = parse();
      window.scrollTo(0, 0);
    };
    window.addEventListener('hashchange', on);
    return () => window.removeEventListener('hashchange', on);
  });
  const Screen = $derived(routes[route]);
</script>

<div class="statusbar"></div>
{#if app.ready}
  {#key route}<Screen />{/key}
{/if}

<nav class="tabs">
  <div class="tabs-in">
    <a href="#/today" class:on={route === 'today'}>
      <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><circle cx="12" cy="12" r="8.5"/><path d="M12 7.5V12l3 2"/></svg>Today</a>
    <a href="#/day" class:on={route === 'day'}>
      <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><path d="M5 6h14M5 12h14M5 18h9"/></svg>Day</a>
    <a href="#/judge" class:on={route === 'judge'}>
      <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M12 4v16M8 20h8M5 8h14"/><path d="M5 8l-2.5 6a2.5 2.5 0 0 0 5 0L5 8zM19 8l-2.5 6a2.5 2.5 0 0 0 5 0L19 8z"/></svg>Judge</a>
    <a href="#/settings" class:on={route === 'settings'}>
      <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><path d="M4 7h10M18 7h2M4 17h4M12 17h8"/><circle cx="16" cy="7" r="2"/><circle cx="10" cy="17" r="2"/></svg>Settings</a>
  </div>
</nav>

{#if app.toast}<div class="toast" role="status">{app.toast}</div>{/if}
