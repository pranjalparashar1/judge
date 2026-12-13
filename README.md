# Judge

*If someone watched how you spend your days, would they conclude you're living like the person you want to be?*

Judge is a phone-first web app that counts where your waking hours go and gives a plain verdict.

- **Three anchors:** Physical, Personal, Professional. Time on them is the path to **Providence**.
- **Everything else is Purgatory:** time logged on anything unanchored, plus waking time nobody accounted for.
- **Floors:** each anchor should get at least 10% of waking time (16 hours a day by default). A day, week or month is ruled **Providence** when every anchor reaches its floor, and **Purgatory** otherwise. A period still in progress is measured only against the days that have started.
- An activity can serve two anchors (Building apps = Personal + Professional, Cooking healthy = Physical + Personal). Its time is split by weight and never counted twice.

Everything stays on the device (IndexedDB). Export and import JSON from Settings.

## Use it

Open https://pranjalparashar1.github.io/judge/ :
- **iPhone:** in Safari, Share → Add to Home Screen.
- **Laptop:** in Chrome, the install icon in the address bar, or just a tab.

To share one record between phone and laptop, set up sync once (below) and pair both devices in Settings.

## Screens

| Tab | What it does |
|---|---|
| **Today** | Focus timer (Pomodoro length from Settings) or open timer, and quick log: tap an activity, then a length. Today's verdict, the Providence/Purgatory bar (the tick is where the floors add up), each anchor against its floor. |
| **Day** | Any day's timeline with unaccounted gaps you can fill, edit or delete entries, Screen Time number, one-line reflection, and Close the day (stores the verdict). |
| **Judge** | Verdict for a day, week or month, with each day of the week or month shaded by how close it came. |
| **Settings** | Waking hours, focus length, floors per anchor, activities (anchors and split), export and import. |

## Run it

```bash
npm install
npm run dev       # http://localhost:5173
npm test          # unit tests (judgement maths, store, sync merge)
npm run build     # type-check + production build into dist/
BASE=/judge/ npm run build && BASE=/judge/ npm run preview   # as served on GitHub Pages
```

`.github/workflows/deploy.yml` tests and builds every push and pull request, and publishes `main` to GitHub Pages.

## How it fits together

| Area | Where |
|---|---|
| Data types (every record has `id`, `updatedAt`, `deleted`, `userId` for sync) | `src/lib/types.ts` |
| The judgement: Providence/Purgatory, floors, verdict sentences, gaps | `src/lib/judge.ts` (pure, tested in `tests/judge.test.ts`) |
| IndexedDB (Dexie), seed activities, export/import | `src/lib/db.ts` |
| Sync seam: `SyncBackend` interface, last-write-wins merge, `syncOnce` | `src/lib/sync.ts` |
| App state and actions (timer, quick log, edits) | `src/lib/store.svelte.ts` |
| Screens and components | `src/screens/`, `src/components/` |

Notes:
- **Timers never count in memory.** A running timer is a stored entry with `end = null`; elapsed time is worked out from its start whenever the app is open, so it survives the app closing or the phone restarting. A focus timer left running closes itself at the moment its time was up.
- **No background alerts in v1.** A soft chime plays when a focus timer ends only if the app is open (iOS web apps can't schedule local notifications).
- **Quick logs end now, or just before whatever is already logged**, so they never overlap.
- **Look and feel** follow Kiron's design system (`pranjalparashar1/kiron`, `DESIGN.md`): true black, Poppins, greys rising from black, colour only for state, transform/opacity-only motion. Purgatory is a quiet grey, never red: a fair judge, not a cruel one.
- **Sync** is local-first: every change goes to IndexedDB, then to the Worker within a second; the other device picks it up when it's opened or comes back to the front, and every 30 seconds while open. Last write wins per record; deletes are soft. Each local write is stamped later than anything already stored, so a device whose clock runs ahead can't hide a newer change. Another backend only needs a class implementing `SyncBackend`.

## Sync (Cloudflare Worker + D1)

`worker/` is a tiny Worker with three routes (`/health`, `/push`, `/pull`) and one D1 table. It sits behind one secret, the pairing code. Free tier is far more than one person needs.

One-time setup, on the laptop (needs a free Cloudflare account):

```bash
cd worker
npm install
npx wrangler login
npx wrangler d1 create judge          # copy the database_id it prints into wrangler.toml
npm run migrate                       # creates the table
npx wrangler secret put SYNC_TOKEN    # paste a long random code, e.g. from: openssl rand -base64 24
npm run deploy                        # prints https://judge-sync.<you>.workers.dev
```

Then in Judge, on each device: **Settings → Sync**, paste the Worker address and the code, tap **Pair**. Pair the device with the most data first.

Local test: `npx wrangler d1 migrations apply judge --local`, put `SYNC_TOKEN=...` in `worker/.dev.vars`, `npx wrangler dev`.
