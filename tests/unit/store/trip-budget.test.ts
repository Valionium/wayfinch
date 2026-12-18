import { beforeEach, expect, test } from 'vitest';
import { freshStore, route, trip } from './helpers.ts';
import { readTrip, replaceRoute, RouteGoneError, saveTrip } from '../../../src/store/trip.ts';
import { editBudget, readBudget } from '../../../src/store/trip-budget.ts';
import { exportAll, importAll } from '../../../src/store/export.ts';
import { openTour, saveTour } from '../../../src/store/trip-library.ts';
import { emptyBudget } from '../../../src/core/route/trip-budget.ts';

beforeEach(freshStore);
const food = { day: 1, kind: 'food' as const, amount: 970, note: 'Breakfast' };
const add = { type: 'add' as const, expense: food, currency: 'EUR' as const };
const plan = { ...emptyBudget().plan, limit: 4500, night: 1200, nights: [1600] };
const changePlan = { type: 'plan' as const, before: emptyBudget().plan, plan };

test('[TRIP-BUDGET] concurrent purchases survive, stale edits and replacement routes cannot change a different ledger', async () => {
  const t = trip();
  await saveTrip(t);
  await Promise.all([editBudget(t, add), editBudget(t, add), editBudget(t, changePlan)]);
  const b = await readBudget(t);
  expect(b.expenses).toHaveLength(2);
  expect(b.plan).toEqual(plan);
  const before = b.expenses[0]!;
  const updated = await editBudget(t, { type: 'edit', before, expense: { ...food, amount: 1020 } });
  await expect(editBudget(t, { type: 'remove', before })).rejects.toThrow();
  await expect(editBudget(t, { ...changePlan, before: plan, plan: { ...plan, currency: 'CHF' } })).rejects.toThrow();
  await expect(editBudget(t, { ...add, expense: { ...food, day: 4 } })).rejects.toThrow();
  expect((await editBudget(t, { type: 'remove', before: updated.expenses[0]! })).expenses).toHaveLength(1);
  await readTrip();
  await replaceRoute(route({ id: 'other', hash: 'another' }));
  await expect(editBudget(t, add)).rejects.toBeInstanceOf(RouteGoneError);
  expect(await readBudget((await readTrip())!)).toEqual(emptyBudget());
});

test('[TRIP-BUDGET] repeat journeys keep only the estimate, the original keeps its purchases', async () => {
  const first = trip({ departureDate: '2026-06-20' });
  await saveTrip(first);
  await editBudget(first, changePlan);
  await editBudget(first, add);
  const tour = await saveTour(first, 'Lakes', null);
  await openTour(tour, first, null, '2026-07-12');
  const repeat = (await readTrip())!;
  expect(await readBudget(repeat)).toEqual({ plan, expenses: [] });
  await expect(editBudget(first, add)).rejects.toBeInstanceOf(RouteGoneError);
  await openTour(tour, repeat, null, first.departureDate);
  expect((await readBudget((await readTrip())!)).expenses).toHaveLength(1);
});

test('[TRIP-BUDGET] transfer a trip via backup and keep local values on malformed or older input', async () => {
  const t = trip();
  await saveTrip(t);
  const old = await exportAll();
  await editBudget(t, changePlan);
  const original = await editBudget(t, add);
  const file = JSON.parse(JSON.stringify(await exportAll())) as typeof old;
  await freshStore();
  expect((await importAll(file)).ok).toBe(true);
  expect(await readBudget(t)).toEqual(original);
  file.trip!.budget!.expenses[0]!.amount = -50;
  file.trip!.budget!.plan.limit = 200;
  expect((await importAll(file)).ok).toBe(true);
  expect((await importAll(old)).ok).toBe(true);
  expect(await readBudget(t)).toEqual(original);
});

test('[TRIP-BUDGET] a shortened plan keeps earlier expenses and refuses writes from a stale stage selection', async () => {
  const first = trip();
  await saveTrip(first);
  const original = await editBudget(first, { ...add, expense: { ...food, day: 3 } });
  const shorter = { ...first, route: { ...first.route, stages: [{
    ...first.route.stages[0]!, endKm: first.route.lengthKm,
    ridingHours: first.route.stages.reduce((hours, s) => hours + s.ridingHours, 0),
  }] } };
  await readTrip();
  await saveTrip(shorter);
  await expect(editBudget(first, add)).rejects.toBeInstanceOf(RouteGoneError);
  expect(await readBudget(shorter)).toEqual(original);
  const moved = await editBudget(shorter, { type: 'edit', before: original.expenses[0]!, expense: food });
  expect(moved.expenses[0]?.day).toBe(1);
});
