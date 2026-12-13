import { mount } from 'svelte';
import { registerSW } from 'virtual:pwa-register';
import App from './App.svelte';
import './app.css';
import { init, toast } from './lib/store.svelte';

mount(App, { target: document.getElementById('app')! });
void init();

// A new version waits until the app is next opened, so nothing reloads under a running timer.
const update = registerSW({
  onNeedRefresh() {
    document.addEventListener(
      'visibilitychange',
      () => {
        if (document.visibilityState === 'hidden') void update(true);
      },
      { once: true },
    );
    toast('An update is ready. It applies next time you open Judge.');
  },
});
