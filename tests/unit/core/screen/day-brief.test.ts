import { expect, test } from 'vitest';
import { buildScreen } from '../../../../src/core/screen/screen.ts';
import { dayBrief } from '../../../../src/core/screen/day-brief.ts';
import { at, campsite, flatRoute, pos, settlement, shop, sun, tap, testTrip } from '../../../fixtures/build.ts';
import { inputsOf, type InputCase } from './screen-helpers.ts';

const now = '2026-10-17 07:30';
function plan(c: InputCase = {}) {
  const { screen, parts } = buildScreen(inputsOf({ now, ...c }));
  return dayBrief(screen, parts);
}

test('[AH-DAY-BRIEF] use the dated ride, its own pace, and a nearby destination only before riding', () => {
  const spots = [{ b: settlement('Freiburg'), km: 78 }, { b: shop('24/7'), km: 10 }, { b: tap(), km: 50 }];
  const a = plan({ spots });
  expect(a).toMatchObject({ km: 78, name: 'Freiburg', morning: true, up: '0', minutes: 228, start: '08:30' });
  expect(plan({ trip: testTrip({ flatKph: 15 }) })!.minutes).toBeGreaterThan(a!.minutes!);
  expect(plan({ trip: testTrip({ departureDate: null }) })).toBeNull();
  expect(plan({ now: '2026-10-16 07:30' })).toBeNull();
  expect(plan({ now: '2026-10-22 07:30' })).toBeNull();
  expect(plan({ positions: [pos({ km: 12, at: '2026-10-17 07:27' })] })).toBeNull();
  expect(plan({ now: '2026-10-18 07:30', spots })).toMatchObject({ name: null, km: 72 });
});

test('[AH-DAY-BRIEF] do not recommend a missed, dark or unverified start or invent ascent', () => {
  const spots = [{ b: shop('24/7'), km: 10 }, { b: tap(), km: 50 }];
  expect(plan({ spots })?.start).toBe('08:30');
  expect(plan()?.start).toBeNull(); // no shop before the Sunday closure
  expect(plan({ spots, now: '2026-10-17 13:15' })).toMatchObject({ start: null, morning: false });
  expect(plan({ spots, sun: sun({ dawn: '08:55' }) })?.start).toBeNull();
  expect(plan({ spots, forecast: null })?.start).toBeNull();
  expect(plan({ spots, savedKm: [{ fromKm: 0, toKm: 40 }] })?.start).toBeNull();
  expect(plan({ spots, spells: [{ range: [0, 78], stamps: ['2026-10-17 09:00', '2026-10-17 10:00'], pp: 80, mm: 3, code: 95 }] })?.start).toBeNull();
  expect(plan({ spots, trip: testTrip({ flatKph: 0 }) })).toMatchObject({ start: null, minutes: null });
  expect(plan({ spots, now: '2026-10-17 17:00' })).toMatchObject({ start: null, limit: null });
  expect(plan({ spots, opts: { fetchedAt: '2026-10-16 18:00' } })?.start).toBeNull();
  expect(plan({ spots, trip: testTrip({ route: flatRoute(30, { ele: null }) }) })).toMatchObject({ up: null, start: null });
});

test('[AH-DAY-BRIEF] the last mapped refill before the climb needs continuous coverage and reliable water', () => {
  const trip = testTrip();
  trip.route.climbs = [{ startKm: 34, topKm: 39, gainM: 300, avgGradePct: 6, steepest500mPct: 8 }];
  const spots = [5, 12, 32, 33, 40].map(km => ({ b: tap(km === 33 ? { waterClass: 'D' } : {}), km }));
  expect(plan({ trip, spots })).toMatchObject({ refill: 32, beforeClimb: true });
  expect(plan({ trip, spots, savedKm: [{ fromKm: 0, toKm: 25 }, { fromKm: 28, toKm: 100 }] }))
    .toMatchObject({ refill: 5, beforeClimb: false });
  expect(plan({ trip, spots: [{ b: tap({ waterClass: 'B' }), km: 12 }] })?.refill).toBeNull();
  expect(plan({ spots: [{ b: shop('24/7'), km: 10 }] })).toMatchObject({ food: 10, stockUp: true });
  expect(plan({ spots: [{ b: shop(null), km: 10 }], hours: [] })?.food).toBeNull();
});

test('[AH-DAY-BRIEF] respect rest days and the actual booked night, including a changed date and bounded hours', () => {
  const trip = testTrip();
  const night = { status: 'booked' as const, name: 'Camping', bookedFor: '2026-10-17', placeId: 'site' };
  trip.journey = { id: 'j', days: [{ id: 'a', ride: true, night }, { id: 'b', ride: false }, { id: 'c', ride: true },
    { id: 'd', ride: true }, { id: 'e', ride: true }] };
  const spots = [{ b: campsite(), km: [2, 78], id: 'site' }];
  const windowStart = at('2026-10-17 00:00'), end = at('2026-10-17 19:00'), windowEnd = at('2026-10-18 00:00');
  const hours = [{ placeId: 'site', windowStart, windowEnd, spans: [
    { from: windowStart, to: end, state: 'open' as const }, { from: end, to: windowEnd, state: 'closed' as const },
  ] }];
  expect(plan({ trip, spots, hours })).toMatchObject({ name: 'Camping', closes: '19:00', checkNight: false });
  expect(plan({ trip, spots: [{ b: campsite(), km: 2, id: 'site' }], hours })?.closes).toBeNull();
  expect(plan({ trip, spots, hours: [{ ...hours[0]!, windowEnd: end }] })?.closes).toBeNull();
  expect(plan({ trip, spots, hours, now: '2026-10-17 16:30' })).toMatchObject({ closes: null, checkNight: true });
  expect(plan({ trip, now: '2026-10-18 07:30' })).toBeNull();
  expect(plan({ trip, now: '2026-10-19 07:30' })?.km).toBe(72);
  night.bookedFor = '2026-10-16';
  expect(plan({ trip, spots, hours })).toMatchObject({ checkNight: true, start: null });
});
