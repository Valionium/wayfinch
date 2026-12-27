import { beforeEach, expect, test } from 'vitest';
import { foodPlan, provisions, type FoodPlan } from '../../../src/core/route/meals.ts';
import { exactRoute } from '../../fixtures/route.ts';
import { buildRoute } from '../../../src/core/route/profile.ts';
import { planStages } from '../../../src/core/route/stages.ts';
import { DEFAULT_SETTINGS } from '../../../src/store/rules.ts';
import { readTrip, saveTrip } from '../../../src/store/trip.ts';
import { readFood, saveFood, saveTour, listTours, openTour } from '../../../src/store/trip-library.ts';
import { exportAll, importAll } from '../../../src/store/export.ts';
import { proposalText } from '../../../src/store/proposal.ts';
import { freshStore, trip } from './helpers.ts';

beforeEach(freshStore);
const base: FoodPlan = { people: 2, interval: 120, diet: 'plant', dinner: 'cook', fuel: 18, own: 450, out: 1400, shops: [], checked: [] };
const route = exactRoute([[0, 0], [100, 0]]);
route.stages = [0, 50].map((startKm, i) => ({ day: i + 1, startKm, endKm: startKm + 50, ridingHours: i ? 5 : 2, ascentM: null }));

test('[TRIP-MEALS] longer riding days need more snacks. Count a night, its fuel and each meal once, including group size', () => {
  const p = provisions(route, base);
  expect(p.days.map(d => d.snacks)).toEqual([2, 6]);
  expect(p.blocks).toHaveLength(1);
  const b = p.blocks[0]!;
  expect(b.fuel).toBe(18);
  expect(b.dinners).toBe(2);
  expect(b.items.find(i => i.id === 'bars')?.grams).toBe(400);
  expect(b.items.find(i => i.id === 'oats')?.grams).toBe(160);
  expect(b.items.find(i => i.id === 'wraps')?.count).toBe(8);
  expect(b.grams).toBe(b.items.reduce((s, i) => s + i.grams, 0));
  expect(b.ml).toBe(b.items.reduce((s, i) => s + i.ml, 0));
  expect(p.own).toBe(900);
  expect(p.out).toBe(2800);
});

test('[TRIP-MEALS] a chosen restock splits the list without rounding up snacks twice. A shop on a night supplies dinner', () => {
  const total = provisions(route, base).blocks[0]!;
  const parts = provisions(route, { ...base, shops: [10, 50, 81] }).blocks;
  expect(parts.map(b => b.fuel)).toEqual([0, 0, 18, 0]);
  for (const key of ['ml', 'grams', 'dinners', 'fuel'] as const)
    expect(parts.reduce((v, b) => v + b[key], 0)).toBe(total[key]);
  expect(parts.flatMap(b => b.items).reduce((s, i) => s + (i.id === 'bars' ? i.count : 0), 0)).toBe(8);
});

test('[TRIP-MEALS] cold meals and restaurants require no stove. A day ride has no camp dinner. No dietary swaps leave old ticks', () => {
  const list = (dinner: FoodPlan['dinner'], diet: FoodPlan['diet']) => provisions(route, { ...base, dinner, diet }).blocks[0]!;
  expect(list('cold', 'plant').fuel).toBe(0);
  expect(list('cold', 'plant').items.find(i => i.id === 'wraps')?.count).toBe(12);
  expect(list('out', 'veggie').items.map(i => i.id)).toContain('cheese');
  expect(list('out', 'mixed').items.map(i => i.id)).toContain('tuna');
  expect(list('out', 'plant').items.map(i => i.id)).not.toContain('couscous');
  expect(list('out', 'plant').fuel).toBe(0);
  const short = provisions({ ...route, stages: route.stages.slice(0, 1) }, base);
  expect(short.own).toBe(0);
  expect(short.blocks[0]!.dinners).toBe(0);
  expect(provisions(route, { ...base, people: 3 }).blocks[0]!.items[0]!.key).not.toBe(list('cook', 'plant').items[0]!.key);
});

test('[TRIP-MEALS] refuse broken shopping points, arbitrary checkbox data and invalid prices', () => {
  for (const bad of [{ people: 0 }, { interval: 0 }, { diet: 'unknown' }, { dinner: false }, { fuel: -1 }, { out: NaN }, { own: 4.5 },
    { shops: [0] }, { shops: [100] }, { shops: [4, 3] }, { shops: [3, 3] }, { shops: ['1'] }, { checked: ['secret'] }])
    expect(foodPlan({ ...base, ...bad }, 100)).toBeNull();
  expect(foodPlan({ ...base, extra: true }, 100)).toEqual(base);
});

test('[TRIP-MEALS] saved lists, private exports, stale edits, import and repeat without old shopping stops and ticks', async () => {
  const path = await buildRoute([{ lat: 48, lon: 8, ele: 300 }, { lat: 49, lon: 8, ele: 500 }], 'Test', 'gpx');
  path.stages = planStages(path, { ...DEFAULT_SETTINGS, nights: 1 });
  const t = trip({ route: path, startTime: '09:00' });
  await readTrip();
  await saveTrip(t);
  const plan = { ...base, shops: [70], checked: [provisions(path, base).blocks[0]!.items[0]!.key] };
  await saveFood(t, null, plan);
  await saveTour(t, 'Test', null);
  await expect(saveFood(t, null, base)).rejects.toThrow();
  const file = await exportAll(true);
  expect(file.trip?.meals).toEqual(plan);
  expect(file.library?.tours[0]?.meals).toEqual(plan);
  expect(proposalText(t, 'Test', '')).not.toContain('"meals"');
  expect((await importAll({ ...file, trip: { ...file.trip, meals: { ...plan, fuel: -1 } } })).ok).toBe(false);
  await saveFood(t, plan, null);
  expect((await listTours())[0]?.meals).toBeUndefined();
  freshStore();
  expect((await importAll(file)).ok).toBe(true);
  const old = (await listTours())[0]!;
  expect(await readFood((await readTrip())!)).toEqual(plan);
  await openTour(old, (await readTrip())!, null, '2027-01-21');
  expect(await readFood((await readTrip())!)).toEqual(base);
});
