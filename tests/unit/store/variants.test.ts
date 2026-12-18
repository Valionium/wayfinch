import { beforeEach, expect, test, vi } from 'vitest';
import { readTrip, saveTrip } from '../../../src/store/trip.ts';
import { inTx } from '../../../src/store/db.ts';
import { deleteCopilotData, exportAll } from '../../../src/store/export.ts';
import { applyPlan, applyStart, forgetVariant, listVariants, saveVariant } from '../../../src/store/variants.ts';
import { readSettings, writeSettings } from '../../../src/store/settings.ts';
import { sampleGrid } from '../../../src/core/route/grid.ts';
import { flatRoute, testTrip } from '../../fixtures/build.ts';
import { freshStore } from './helpers.ts';

const original = testTrip();
const later = { ...original, startTime: '10:15', departureDate: '2026-10-19' };
const slower = { ...later, route: flatRoute(300, { stageEnds: [150], flatKph: 20 }), flatKph: 20 };

beforeEach(async () => {
  freshStore();
  await saveTrip(original);
});

test('[TRIP-VARIANTS] two named plans survive a route change, without saving a second track or changing the active ride', async () => {
  const b = await saveVariant(later, '  Sunday  ');
  expect(await readTrip()).toEqual(original);
  expect(b.name).toBe('Sunday');
  expect(JSON.stringify(b)).not.toContain('points');
  const other = testTrip({ route: flatRoute(145, { stageEnds: [70], ele: null }) });
  await saveTrip(other);
  const a = await saveVariant(other, 'Valley');
  expect(a.ascentM).toBeNull();
  expect(a.stages).toHaveLength(2);
  expect(await listVariants()).toEqual(expect.arrayContaining([a, b]));
  await expect(applyStart(other, b)).rejects.toThrow();
  await forgetVariant(a);
  expect(await listVariants()).toEqual([b]);
  expect(await readTrip()).toEqual(other);
});

test('[TRIP-VARIANTS] switching a start keeps the other plan, trips and settings intact and can be reversed', async () => {
  const b = await saveVariant(later, 'Sunday');
  await applyStart(original, b);
  expect(await readTrip()).toEqual(later);
  const choices = await listVariants();
  expect(choices).toHaveLength(2);
  const old = choices.find((v) => v.id !== b.id)!;
  expect(old.startTime).toBe('08:30');
  await applyStart(later, old);
  expect(await readTrip()).toEqual(original);
  expect(await listVariants()).toHaveLength(2);
});

test('[TRIP-VARIANTS] a new start, a different stage split or a deleted choice prevents a stale switch', async () => {
  const b = await saveVariant(later, 'Sunday');
  const changed = { ...original, startTime: '09:30' };
  await saveTrip(changed);
  await expect(applyStart(original, b)).rejects.toThrow();
  expect(await readTrip()).toEqual(changed);
  const single = testTrip({ route: flatRoute(300) });
  await saveTrip(single);
  await expect(applyStart(single, b)).rejects.toThrow();
  await saveTrip(original);
  await forgetVariant(b);
  await expect(applyStart(original, b)).rejects.toThrow();
  expect(await readTrip()).toEqual(original);
  expect(await listVariants()).toEqual([]);
});

test('[TRIP-VARIANTS] invalid or damaged choices never mask other plans', async () => {
  const b = await saveVariant(later, 'Sunrise');
  await expect(saveVariant(later, ' ')).rejects.toThrow();
  await expect(saveVariant({ ...later, startTime: '04:88' }, 'Too soon')).rejects.toThrow();
  await expect(saveVariant({ ...later, departureDate: '2026-02-31' }, 'Invalid')).rejects.toThrow();
  await inTx(['meta'], 'readwrite', async (tx) => {
    await tx.objectStore('meta').put({ ...b, id: 'broken', stages: [null] }, 'trip-variant:broken');
  });
  expect(await listVariants()).toEqual([b]);
});

test('[TRIP-VARIANTS] local comparisons stay out of backups and a stale editor cannot recreate deleted data', async () => {
  const b = await saveVariant(later, 'Private stop');
  expect(JSON.stringify(await exportAll())).not.toContain(b.name);
  await deleteCopilotData();
  await expect(saveVariant(later, 'Stale tab')).rejects.toThrow();
  expect(await listVariants()).toEqual([]);
});

test('[TRIP-VARIANT-PLAN] switch days and speed together and recover the original nights and rider choices', async () => {
  const trip = testTrip({ stops: {
    routeId: original.route.id, basis: [75, 150, 225],
    days: [78, 150, 222].map((km) => ({ by: 'rider', km, placeId: km === 150 ? null : String(km), town: null, name: null })),
  } });
  await saveTrip(trip);
  const b = await saveVariant(slower, 'Two days');
  const old = await applyPlan(trip, b, null);
  expect(await readSettings()).toMatchObject({ nights: 1, flatKph: 20, startTime: '10:15' });
  const next = (await readTrip())!;
  expect(next.stops).toBeUndefined();
  expect(next.route.stages).toEqual(slower.route.stages);
  expect(next.route.sampleGrid).toEqual(sampleGrid(trip.route, [], slower.route.stages));
  expect(next.departureDate).toBe(slower.departureDate);
  expect(next.route.points).toEqual(trip.route.points);
  expect(await applyPlan(next, old, 1)).toEqual(b);
  expect(await readSettings()).toMatchObject({ nights: null, flatKph: 25, startTime: '08:30' });
  const back = (await readTrip())!;
  expect(back.stops).toEqual(trip.stops);
  expect(back.route.stages).toEqual(trip.route.stages);
  expect(await listVariants()).toHaveLength(2);
});

test('[TRIP-VARIANT-PLAN] refuse a stale selection, different track, removed plan or changed nights without a partial switch', async () => {
  const b = await saveVariant(slower, 'Two days');
  await expect(applyPlan(original, { ...b, flatKph: 21 }, null)).rejects.toThrow();
  await writeSettings({ nights: 3 });
  await expect(applyPlan(original, b, null)).rejects.toThrow();
  expect(await readSettings()).toMatchObject({ nights: 3 });
  expect(await readTrip()).toEqual(original);
  const other = testTrip({ route: { ...original.route, hash: 'another-track' } });
  await saveTrip(other);
  await expect(applyPlan(other, b, null)).rejects.toThrow();
  expect(await readTrip()).toEqual(other);
  await saveTrip(original);
  await forgetVariant(b);
  await expect(applyPlan(original, b, 3)).rejects.toThrow();
  expect(await listVariants()).toEqual([]);
  expect(await readTrip()).toEqual(original);
});

test('[TRIP-VARIANT-PLAN] refused local storage also rolls back the trip and the safety copy', async () => {
  const b = await saveVariant(slower, 'Two days');
  const full = vi.spyOn(localStorage, 'setItem').mockImplementation(() => { throw new Error('full'); });
  try { await expect(applyPlan(original, b, null)).rejects.toThrow(); } finally { full.mockRestore(); }
  expect(await readTrip()).toEqual(original);
  expect(await listVariants()).toEqual([b]);
  expect((await readSettings()).nights).toBeNull();
});

test('[TRIP-VARIANT-PLAN] a late database failure restores the original settings and manual nights', async () => {
  await writeSettings({ nights: 3, slashKey: false });
  const before = localStorage.getItem('copilot:settings');
  const b = await saveVariant(slower, 'Two days');
  const put = IDBObjectStore.prototype.put;
  let written = false;
  const abort = vi.spyOn(IDBObjectStore.prototype, 'put').mockImplementation(function (this: IDBObjectStore, value, key) {
    if (this.name === 'trip') {
      written = localStorage.getItem('copilot:settings') !== before;
      throw new Error('transaction aborted');
    }
    return put.call(this, value, key);
  });
  try { await expect(applyPlan(original, b, 3)).rejects.toThrow(); } finally { abort.mockRestore(); }
  expect(written).toBe(true);
  expect(localStorage.getItem('copilot:settings')).toBe(before);
  expect(await readTrip()).toEqual(original);
  expect(await listVariants()).toEqual([b]);
});

test('[TRIP-VARIANT-PLAN] an older comparison works without a second track, damaged nights never hide it', async () => {
  const b = await saveVariant(slower, 'Earlier version');
  const legacy = { ...b };
  delete legacy.autoNights;
  await inTx(['meta'], 'readwrite', async (tx) => {
    await tx.objectStore('meta').put(legacy, 'trip-variant:' + b.id);
    await tx.objectStore('meta').put({ ...b, id: 'broken', stops: { days: [null] } }, 'trip-variant:broken');
  });
  expect(await listVariants()).toEqual([legacy]);
  await applyPlan(original, legacy, null);
  expect((await readTrip())!.route.stages).toEqual(slower.route.stages);
  expect((await readSettings()).nights).toBe(1);
});
