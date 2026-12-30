import { expect, test } from 'vitest';
import { routeStops } from '../../../../src/core/screen/route-stops.ts';
import { differences, type Review } from '../../../../src/core/screen/plan-changes.ts';
import { at, flatRoute, shop, testTrip } from '../../../fixtures/build.ts';
import { inputsOf, type InputCase } from './screen-helpers.ts';

const now = '2026-10-17 07:30';
const route = flatRoute(80, { stageEnds: [40] });
const trip = testTrip({ route });
function plan(c: InputCase = {}) {
  let review: Review | undefined;
  routeStops(inputsOf({ now, trip, ...c }), (_, r) => { review = r; });
  return review;
}

test('[TRIP-CHANGES] a fresh rainy stage follows the calendar including rest days and ignores stale forecasts', () => {
  const holiday = { ...trip, journey: { id: 'one', days: [
    { id: 'a', ride: true }, { id: 'rest', ride: false }, { id: 'b', ride: true },
  ] } };
  const old = plan({ trip: holiday })!;
  const wet = { trip: holiday, spells: [{ range: [40, 80] as [number, number],
    stamps: ['2026-10-19 09:00', '2026-10-19 10:00'], pp: 90, mm: 4, code: 63 }] };
  const next = plan(wet)!;
  const baseline = structuredClone(old.days);
  expect(differences(next, baseline)).toContainEqual({ kind: 'rain', day: 3 });
  expect(differences(next, next.days)).toEqual([]);
  const storm = plan({ ...wet, spells: wet.spells.map(s => ({ ...s, code: 95 })) })!;
  expect(differences(storm, next.days)).toEqual([{ kind: 'storm', day: 3 }]);
  expect(differences(plan({ ...wet, opts: { fetchedAt: '2026-10-16 07:30' } })!, baseline)).toEqual([]);
  expect(differences(plan({ ...wet, forecast: null })!, baseline)).toEqual([]);
  expect(plan({ trip: { ...trip, departureDate: null } })).toBeUndefined();
  let preview: Review | undefined;
  routeStops(inputsOf({ now, ...wet }), (_, r) => { preview = r; }, 2);
  expect(preview).toBeUndefined();
});

test('[TRIP-CHANGES] compare arrival at the same end and the exact former shopping stop even if it is no longer suggested', () => {
  const spots = [{ b: shop('08:00-09:35'), km: 10, id: 'corner' }];
  const a = at('2026-10-17 08:00'), b = at('2026-10-17 09:35'), c = at('2026-10-17 18:00');
  const hours = [{ placeId: 'corner', windowStart: a, windowEnd: c, spans: [
    { from: a, to: b, state: 'open' as const }, { from: b, to: c, state: 'closed' as const },
  ] }];
  const old = plan({ spots, hours })!;
  const later = { trip: { ...trip, startTime: '09:05' }, spots, hours };
  const next = plan(later)!;
  expect(differences(next, old.days)).toContainEqual({ kind: 'later', day: 1, value: 35 });
  expect(differences(next, old.days)).toContainEqual({ kind: 'shop', day: 1, value: 10 });
  expect(differences(old, next.days)).toContainEqual({ kind: 'earlier', day: 1, value: 35 });
  const small = plan({ ...later, trip: { ...trip, startTime: '08:34' } })!;
  expect(differences(small, old.days)).toEqual([]);
  expect(differences(plan({ ...later, hours: [] })!, old.days).some(x => x.kind === 'shop')).toBe(false);
  expect(differences(plan({ ...later, savedKm: [] })!, old.days).some(x => x.kind === 'shop')).toBe(false);
  expect(differences({ ...next, inputs: { ...next.inputs, places: [] } }, old.days).some(x => x.kind === 'shop')).toBe(false);
  expect(differences(plan({ ...later, spots: [{ b: shop(null), km: 10, id: 'other' }] })!, old.days)
    .some(x => x.kind === 'shop')).toBe(false);
});

test('[TRIP-CHANGES] a moved stage end is not a delay at the old destination, and date changes can invalidate bookings', () => {
  const days = [{ id: 'a', ride: true, night: { status: 'booked' as const, name: 'Private stay', bookedFor: '2026-10-17' } }, { id: 'b', ride: true }];
  const booked = { ...trip, journey: { id: 'tour', days } };
  const old = plan({ trip: booked })!;
  expect(JSON.stringify(old.days)).not.toContain('Private stay');
  const next = plan({ trip: { ...booked, departureDate: '2026-10-18', route: flatRoute(80, { stageEnds: [52] }) } })!;
  const changes = differences(next, old.days);
  expect(changes).toContainEqual({ kind: 'booking', day: 1 });
  expect(changes).toContainEqual({ kind: 'end', day: 1, value: 52 });
  expect(changes.some(x => x.day === 1 && x.kind === 'later')).toBe(false);
  expect(differences(plan({ now: '2026-10-18 07:30', trip: { ...booked, startTime: '09:05' } })!, old.days)
    .some(x => x.day === 1)).toBe(false);
  const finished = plan({ now: '2026-10-20 07:30', trip: { ...trip, route: flatRoute(80) } })!;
  expect(differences(finished, old.days)).toEqual([]);
  const shorter = plan({ trip: { ...trip, route: flatRoute(80) } })!;
  expect(differences(shorter, old.days)).toContainEqual({ kind: 'count', day: 1, value: 1 });
});
