<script lang="ts">
  import { app } from './lib/store.svelte';
  import Today from './screens/Today.svelte';
  import Settings from './screens/Settings.svelte';

  // One screen. Settings (activities, sync, backup) sits behind the gear.
  const routes = { today: Today, settings: Settings } as const;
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

{#if app.toast}<div class="toast" role="status">{app.toast}</div>{/if}
