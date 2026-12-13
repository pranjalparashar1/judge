<script lang="ts">
  import { app, db, saveSettings, newActivity, toast, connectSync, disconnectSync, runSync } from '../lib/store.svelte';
  import { loadSyncConfig } from '../lib/sync';
  import { fmtClock } from '../lib/time';
  import { exportAll, importAll } from '../lib/db';
  import { ANCHORS, ANCHOR_LABEL, type Activity } from '../lib/types';
  import { fmtDur, dateKey } from '../lib/time';
  import ActivityEditor from '../components/ActivityEditor.svelte';

  let editing = $state<string | null>(null);
  let draft = $state<Activity | null>(null);
  let showArchived = $state(false);
  const list = $derived(
    app.activities.filter((a) => !a.deleted && (showArchived || !a.archived)).sort((a, b) => a.order - b.order),
  );
  const archivedCount = $derived(app.activities.filter((a) => !a.deleted && a.archived).length);

  function setHours(v: number) {
    if (v >= 8 && v <= 20) void saveSettings({ wakingHoursPerDay: v });
  }
  function setFloor(a: (typeof ANCHORS)[number], pct: number) {
    if (pct >= 0 && pct <= 60) void saveSettings({ floors: { ...app.settings.floors, [a]: pct / 100 } });
  }
  function add() {
    draft = newActivity();
    editing = draft.id;
  }

  // Sync pairing
  const saved = loadSyncConfig();
  let syncUrl = $state(saved?.url ?? '');
  let syncCode = $state('');
  let pairing = $state(false);
  let pairError = $state('');
  let offArmed = $state(false);
  async function pair() {
    pairError = '';
    if (!/^https:\/\//.test(syncUrl.trim())) {
      pairError = 'The address starts with https://';
      return;
    }
    pairing = true;
    try {
      await connectSync({ url: syncUrl, token: syncCode });
      syncCode = '';
      toast('Synced.');
    } catch (e) {
      pairError = e instanceof Error ? e.message : 'Could not reach the sync server.';
    } finally {
      pairing = false;
    }
  }
  function unpair() {
    if (!offArmed) {
      offArmed = true;
      setTimeout(() => (offArmed = false), 4000);
      return;
    }
    offArmed = false;
    void disconnectSync();
  }

  async function doExport() {
    const data = await exportAll(db);
    const blob = new Blob([JSON.stringify(data, null, 1)], { type: 'application/json' });
    const file = new File([blob], `judge-${dateKey(new Date())}.json`, { type: 'application/json' });
    if (navigator.canShare?.({ files: [file] })) {
      try {
        await navigator.share({ files: [file] });
        return;
      } catch {
        /* cancelled, or not allowed: fall back to a download */
      }
    }
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = file.name;
    a.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  }
  async function doImport(e: Event) {
    const input = e.currentTarget as HTMLInputElement;
    const f = input.files?.[0];
    input.value = '';
    if (!f) return;
    try {
      const n = await importAll(db, JSON.parse(await f.text()));
      toast(n ? `Brought in ${n} records.` : 'Nothing new in that file.');
    } catch (err) {
      toast(err instanceof Error ? err.message : 'That file could not be read.');
    }
  }
</script>

<div class="page">
  <h1>Settings</h1>

  <div class="cols">
    <div>
      <h2>Your day</h2>
      <section class="card stack">
        <div class="spread">
          <span>Waking hours a day</span>
          <input class="num" type="number" inputmode="numeric" min="8" max="20" value={app.settings.wakingHoursPerDay} onchange={(e) => setHours(+e.currentTarget.value)} />
        </div>
        <div class="spread">
          <span>Focus timer (minutes)</span>
          <input class="num" type="number" inputmode="numeric" min="5" max="120" step="5" value={app.settings.pomodoroMin} onchange={(e) => { const v = +e.currentTarget.value; if (v >= 5 && v <= 120) void saveSettings({ pomodoroMin: v }); }} />
        </div>
      </section>

      <h2>Floors</h2>
      <section class="card stack">
        <p class="muted small note">The least each anchor should get, as a share of waking time. A period is judged Providence when every anchor reaches its floor.</p>
        {#each ANCHORS as a (a)}
          <div class="spread">
            <span class="row"><span class="dot {a}"></span>{ANCHOR_LABEL[a]}</span>
            <span class="row">
              <span class="muted small">{fmtDur(app.settings.floors[a] * app.settings.wakingHoursPerDay * 60)}/day</span>
              <input class="num" type="number" inputmode="numeric" min="0" max="60" value={Math.round(app.settings.floors[a] * 100)} onchange={(e) => setFloor(a, +e.currentTarget.value)} />
              <span class="muted">%</span>
            </span>
          </div>
        {/each}
      </section>

      <h2>Sync</h2>
      <section class="card stack">
        {#if app.sync.on}
          <div class="spread">
            <span class="row"><span class="dot" class:ok={app.sync.status !== 'error'} class:bad={app.sync.status === 'error'}></span>
              {app.sync.status === 'syncing' ? 'Syncing…' : app.sync.status === 'error' ? 'Not synced' : 'Synced'}</span>
            <span class="muted small">{app.sync.lastAt ? `Last at ${fmtClock(app.sync.lastAt)}` : ''}</span>
          </div>
          {#if app.sync.error}<div class="small err">{app.sync.error}</div>{/if}
          <div class="row">
            <button class="btn full" onclick={() => runSync()}>Sync now</button>
            <button class="btn ghost" onclick={unpair}>{offArmed ? 'Tap again' : 'Turn off'}</button>
          </div>
        {:else}
          <p class="muted small note">Pair this device with your sync server so phone and laptop share one record. Use the same address and code on both.</p>
          <label class="field">Server address <input type="url" inputmode="url" autocapitalize="off" autocorrect="off" spellcheck="false" placeholder="https://judge-sync.….workers.dev" bind:value={syncUrl} /></label>
          <label class="field">Pairing code <input type="password" autocapitalize="off" autocorrect="off" spellcheck="false" bind:value={syncCode} /></label>
          {#if pairError}<div class="small err">{pairError}</div>{/if}
          <button class="btn primary full" disabled={pairing || !syncUrl || !syncCode} onclick={pair}>{pairing ? 'Pairing…' : 'Pair'}</button>
        {/if}
      </section>

      <h2>Data</h2>
      <section class="card stack">
        <div class="row">
          <button class="btn full" onclick={doExport}>Export</button>
          <label class="btn full">Import<input type="file" accept="application/json,.json" onchange={doImport} hidden /></label>
        </div>
        <p class="muted small note">Export now and then as a backup. It doesn't depend on sync.</p>
      </section>
    </div>

    <div>
      <h2>Activities</h2>
      <section class="card acts">
        {#each list as a (a.id)}
          <div class="act">
            <button class="act-row" class:arch={a.archived} onclick={() => { draft = null; editing = editing === a.id ? null : a.id; }}>
              <span class="row"><span class="dots">{#each a.anchors as s (s.anchor)}<span class="dot {s.anchor}"></span>{:else}<span class="dot none"></span>{/each}</span>{a.name}</span>
              <span class="muted small">{a.anchors.map((s) => (a.anchors.length > 1 ? `${ANCHOR_LABEL[s.anchor]} ${Math.round(s.weight * 100)}%` : ANCHOR_LABEL[s.anchor])).join(' · ') || 'Purgatory'}</span>
            </button>
            {#if editing === a.id && !draft}
              <ActivityEditor activity={a} onclose={() => (editing = null)} />
            {/if}
          </div>
        {/each}
        {#if draft && editing === draft.id}
          <ActivityEditor activity={draft} onclose={() => { editing = null; draft = null; }} />
        {:else}
          <button class="btn ghost full add" onclick={add}>+ New activity</button>
        {/if}
        {#if archivedCount}
          <button class="btn ghost full add" onclick={() => (showArchived = !showArchived)}>{showArchived ? 'Hide archived' : `Show archived (${archivedCount})`}</button>
        {/if}
      </section>
    </div>
  </div>
  <p class="muted small foot">Judge 1.1</p>
</div>

<style>
  .stack { display: flex; flex-direction: column; gap: 14px; }
  .num { width: 76px; text-align: center; }
  .note { margin: 0; }
  .acts { display: flex; flex-direction: column; padding: 4px 14px 10px; }
  .act { border-bottom: 1px solid var(--line); }
  .act-row { width: 100%; min-height: 54px; background: none; border: 0; text-align: left; display: flex; flex-direction: column; justify-content: center; gap: 0; padding: 8px 0; }
  .act-row .row { font-weight: 600; gap: 8px; }
  .act-row.arch { opacity: .5; }
  .add { color: var(--muted); margin-top: 6px; }
  label.btn { cursor: pointer; }
  .dot.ok { background: var(--physical); }
  .dot.bad { background: #8e8c85; }
  .err { color: #ff8a80; }
  input[type="url"], input[type="password"] { background: var(--surface2); border: 1px solid var(--line); border-radius: 10px; min-height: 44px; padding: 8px 12px; font-size: 16px; width: 100%; }
  .foot { text-align: center; opacity: .55; font-size: 12.5px; }
</style>
