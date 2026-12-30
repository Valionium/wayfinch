import { beforeEach, expect, test } from 'vitest';
import { freshStore, trip, route } from './helpers.ts';
import { readTrip, replaceRoute, saveTrip } from '../../../src/store/trip.ts';
import { CURRENT, openDb } from '../../../src/store/db.ts';
import { reference, remember } from '../../../src/store/plan-changes.ts';
import { routeStops } from '../../../src/core/screen/route-stops.ts';
import type { Review } from '../../../src/core/screen/plan-changes.ts';
import { inputsOf } from '../core/screen/screen-helpers.ts';

beforeEach(freshStore);

async function plan() {
  const inputs = inputsOf({ trip: (await readTrip())!, now: '2026-10-17 07:30', forecast: null });
  let review: Review | undefined;
  routeStops(inputs, (_, next) => { review = next; });
  return review!;
}

test('[TRIP-CHANGES] a review persists until acknowledged and is cleared by replacing the route', async () => {
  await saveTrip(trip());
  const first = await plan();
  expect(await reference(first)).toEqual(first.days);
  await saveTrip(trip({ startTime: '09:05' }));
  const later = await plan();
  expect(later.days).not.toEqual(first.days);
  expect(await reference(later)).toEqual(first.days);
  await remember(later, first.days);
  expect(await reference(later)).toEqual(later.days);
  await expect(remember(later, first.days)).rejects.toThrow('Plan changed');
  await replaceRoute(route({ id: 'next', hash: 'changed' }, 90));
  expect(await (await openDb()).get('meta', 'route:plan-review-v1')).toBeUndefined();
  await saveTrip({ ...(await readTrip())!, departureDate: '2026-10-17' });
  const next = await plan();
  expect(await reference(next)).toEqual(next.days);
  expect(next.days).not.toEqual(later.days);
});

test('[TRIP-CHANGES] an old tab cannot confirm a plan after a start time or forecast change', async () => {
  await saveTrip(trip());
  const first = await plan();
  const original = await reference(first);
  await saveTrip(trip({ startTime: '09:05' }));
  await expect(remember(first, original)).rejects.toThrow('Plan changed');
  const later = await plan();
  const db = await openDb();
  await db.put('forecast', inputsOf({ trip: later.inputs.trip }).forecast!, CURRENT);
  await expect(remember(later, original)).rejects.toThrow('Plan changed');
  expect(await reference(later)).toEqual(original);
});
