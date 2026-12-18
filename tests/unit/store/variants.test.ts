import { beforeEach, expect, test } from 'vitest';
import { readTrip, saveTrip } from '../../../src/store/trip.ts';
import { inTx } from '../../../src/store/db.ts';
import { deleteCopilotData, exportAll } from '../../../src/store/export.ts';
import { applyStart, forgetVariant, listVariants, saveVariant } from '../../../src/store/variants.ts';
import { flatRoute, testTrip } from '../../fixtures/build.ts';
import { freshStore } from './helpers.ts';

const original = testTrip();
const later = { ...original, startTime: '10:15', departureDate: '2026-10-19' };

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
