import 'fake-indexeddb/auto';
import { describe, it, expect } from 'vitest';
import Dexie from 'dexie';
import { JudgeDB, ensureSeeded, exportAll, importAll } from '../src/lib/db';
import { applyRemote, syncOnce, type SyncBackend, type SyncRecord } from '../src/lib/sync';

describe('local store', () => {
  it('seeds nine activities without Maintenance, once', async () => {
    const db = new JudgeDB('t1');
    await ensureSeeded(db);
    await ensureSeeded(db);
    const acts = await db.activities.toArray();
    expect(acts).toHaveLength(9);
    const cooking = acts.find((a) => a.name === 'Cooking healthy')!;
    expect(cooking.anchors).toEqual([{ anchor: 'physical', weight: 0.5 }, { anchor: 'personal', weight: 0.5 }]);
    expect(acts.every((a) => a.anchors.every((s) => ['physical', 'personal', 'professional'].includes(s.anchor)))).toBe(true);
  });

  it('round-trips an export and keeps the newer record on import', async () => {
    const a = new JudgeDB('t2');
    await ensureSeeded(a);
    const file = await exportAll(a);
    const b = new JudgeDB('t3');
    expect(await importAll(b, JSON.parse(JSON.stringify(file)))).toBe(file.activities.length + file.settings.length);
    expect(await importAll(b, file)).toBe(0);
    await expect(importAll(b, { hello: 1 })).rejects.toThrow();
  });

  it('applies remote changes last-write-wins', async () => {
    const db = new JudgeDB('t4');
    await ensureSeeded(db);
    const act = (await db.activities.toArray())[0];
    const older: SyncRecord = { table: 'activities', row: { ...act, name: 'old', updatedAt: act.updatedAt - 1 } };
    const newer: SyncRecord = { table: 'activities', row: { ...act, name: 'new', updatedAt: act.updatedAt + 1 } };
    expect(await applyRemote(db, [older])).toBe(0);
    expect(await applyRemote(db, [newer])).toBe(1);
    expect((await db.activities.get(act.id))!.name).toBe('new');
  });

  it('syncOnce pushes local changes and pulls remote ones through any backend', async () => {
    const remote: SyncRecord[] = [];
    const mem: SyncBackend = {
      name: 'memory',
      ready: async () => true,
      push: async (r) => void remote.push(...r),
      pull: async (since) => ({ records: remote.filter((r) => r.row.updatedAt > since), cursor: Date.now() }),
    };
    const phone = new JudgeDB('t5');
    const laptop = new JudgeDB('t6');
    await ensureSeeded(phone);
    await ensureSeeded(laptop); // both devices seed on first open; fixed ids keep it at nine
    const r1 = await syncOnce(phone, mem);
    expect(r1.pushed).toBeGreaterThan(0);
    const r2 = await syncOnce(laptop, mem);
    expect(r2.pulled).toBe(0); // identical seeds: nothing newer to take
    expect(await laptop.activities.count()).toBe(9);
  });
});

describe('upgrade from 1.0', () => {
  it('re-keys seeded activities to fixed ids and keeps their entries attached', async () => {
    const old = new Dexie('t7');
    old.version(1).stores({ activities: 'id, updatedAt, deleted, order', entries: 'id, updatedAt, deleted, start, end', dayCloses: 'id, updatedAt, deleted, date', settings: 'id, updatedAt', meta: 'key' });
    await old.table('activities').bulkPut([
      { id: 'rand-1', name: 'Running', anchors: [{ anchor: 'physical', weight: 1 }], updatedAt: 5, deleted: 0 },
      { id: 'rand-2', name: 'Swimming', anchors: [{ anchor: 'physical', weight: 1 }], updatedAt: 5, deleted: 0 },
    ]);
    await old.table('entries').put({ id: 'e1', activityId: 'rand-1', start: 1, end: 2, updatedAt: 5, deleted: 0 });
    old.close();
    const db = new JudgeDB('t7');
    expect((await db.activities.toArray()).map((a) => a.id).sort()).toEqual(['rand-2', 'seed-running']);
    expect((await db.entries.get('e1'))!.activityId).toBe('seed-running');
  });
});
