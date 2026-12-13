import 'fake-indexeddb/auto';
import { describe, it, expect } from 'vitest';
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
    const r1 = await syncOnce(phone, mem);
    expect(r1.pushed).toBeGreaterThan(0);
    const r2 = await syncOnce(laptop, mem);
    expect(r2.pulled).toBe(r1.pushed);
    expect(await laptop.activities.count()).toBe(9);
  });
});
