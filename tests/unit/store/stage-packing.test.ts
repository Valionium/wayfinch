import { beforeEach, expect, test } from 'vitest';
import { freshStore, route, trip } from './helpers.ts';
import { openDb } from '../../../src/store/db.ts';
import { EMPTY_PACKING, packingStageKey, readStagePacking, readSupplyRates, saveStagePackingField, saveSupplyRate } from '../../../src/store/stage-packing.ts';
import { RouteGoneError, readTrip, replaceRoute, saveTrip } from '../../../src/store/trip.ts';

beforeEach(freshStore);

test('[TRIP-STAGE-PACKING] concurrent edits to different fields survive, and replacement removes the old notes', async () => {
  const first = trip();
  const firstStage = packingStageKey(first.route.stages[0]!);
  await saveTrip(first);
  await Promise.all([
    saveStagePackingField(first.route.id, firstStage, 'water', ' 2 bottles '),
    saveStagePackingField(first.route.id, firstStage, 'food', '3 wraps'),
  ]);
  expect(await readStagePacking(first.route.id, firstStage)).toEqual({ water: '2 bottles', food: '3 wraps', gear: '' });

  await expect(saveStagePackingField(first.route.id, '0:1', 'gear', 'dry bag')).rejects.toBeInstanceOf(RouteGoneError);
  await readTrip();
  const changed = route({ id: 'route-new', hash: 'new' }, 50);
  await replaceRoute(changed);
  await expect(saveStagePackingField(first.route.id, firstStage, 'food', 'old note')).rejects.toBeInstanceOf(RouteGoneError);
  expect(await readStagePacking(changed.id, packingStageKey(changed.stages[0]!))).toEqual(EMPTY_PACKING);
  expect((await (await openDb()).getAllKeys('meta')).some((key) => String(key).startsWith('route:packing:'))).toBe(false);
});


test('[TRIP-STAGE-AMOUNTS] blank rates, independent updates, zero, and route cleanup', async () => {
  const first = trip();
  await saveTrip(first);
  expect(await readSupplyRates(first.route.id)).toEqual({ food: null, water: null });
  await Promise.all([saveSupplyRate(first.route.id, 'food', 1.5), saveSupplyRate(first.route.id, 'water', 0)]);
  expect(await readSupplyRates(first.route.id)).toEqual({ food: 1.5, water: 0 });
  await saveSupplyRate(first.route.id, 'water', null);
  expect(await readSupplyRates(first.route.id)).toEqual({ food: 1.5, water: null });
  const changed = route({ id: 'route-new', hash: 'new' }, 50);
  await replaceRoute(changed);
  await expect(saveSupplyRate(first.route.id, 'water', 1)).rejects.toBeInstanceOf(RouteGoneError);
  expect(await readSupplyRates(changed.id)).toEqual({ food: null, water: null });
});

