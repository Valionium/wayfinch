import { expect, test } from 'vitest';
import { routeStops } from '../../../../src/core/screen/route-stops.ts';
import type { TourCheck } from '../../../../src/core/screen/tour-check.ts';
import type { ScreenInputs } from '../../../../src/core/types.ts';
import { at, bakery, flatRoute, supermarket, tap } from '../../../fixtures/build.ts';
import { dayTo, leaveFacts, FRI, SAT, TAPS, type LeaveCase } from '../engines/leaveby-helpers.ts';

const shop = { b: supermarket('Mo-Sa 08:00-12:00', { name: 'Markt am Fluss' }), km: 30 };
const trip = dayTo(90, {}, 165, 165);
const inputs = (opts: LeaveCase = {}): ScreenInputs => ({
  ...leaveFacts({ trip, sun: { sunset: '17:00', dusk: '17:35' }, spots: [...TAPS, shop], ...opts }),
  roofs: [], rescuePoints: [], dayStarts: [], routeEndDate: null, planTomorrow: null, demo: null,
  settings: { campWaterL: 0, keepFresh: true },
});
function check(i: ScreenInputs) {
  let result: TourCheck | null = null;
  routeStops(i, (value) => { result = value; });
  return result as TourCheck | null;
}

test('[TRIP-TOUR-CHECK] a shop closing at noon moves the limit from daylight to 09:45, without changing the route or strip', () => {
  const i = inputs();
  const stops = routeStops(i);
  expect(check(i)).toMatchObject({ day: 1, kind: 'food', time: '09:45', at: { name: 'Markt am Fluss', km: 30, closes: '12:00' } });
  expect(routeStops(i)).toEqual(stops);
  expect(i.trip.startTime).toBe('08:30');
  expect(check(inputs({ spots: TAPS }))).toMatchObject({ day: 1, kind: 'daylight', time: '11:15', sunset: '17:00', partial: true });
});

test('[TRIP-TOUR-CHECK] water windows, a later tighter day, and a day too long for daylight', () => {
  expect(check(inputs({ spots: [{ b: bakery('Mo-Su 06:00-12:00'), km: 12 }, { b: tap(), km: 50 }] })))
    .toMatchObject({ kind: 'water', time: '10:45', at: { km: 12, closes: '12:00' } });
  const longer = { ...trip, departureDate: FRI, route: flatRoute(165, { stageEnds: [55, 165] }) };
  expect(check(inputs({ trip: longer, now: '2026-10-15 18:00', spots: TAPS }))).toMatchObject({ day: 2, kind: 'daylight' });
  expect(check(inputs({ trip: dayTo(240), spots: TAPS }))).toMatchObject({ day: 1, kind: 'shorten' });
});

test('[TRIP-TOUR-CHECK] no date, gaps or missing hours cannot turn into a reassuring shop recommendation', () => {
  expect(check(inputs({ trip: { ...trip, departureDate: null } }))).toBeNull();
  for (const partial of [{ savedKm: [] }, { hours: [] }, { spots: [...TAPS, { b: supermarket(null), km: 30 }] }]) {
    expect(check(inputs(partial))).toMatchObject({ kind: 'daylight', partial: true });
  }
  expect(check(inputs({ now: at(`${SAT} 10:30`) }))).toMatchObject({ kind: 'food', passed: true });
  expect(check(inputs({ now: '2026-10-21 08:30' }))).toBeNull();
});

test('[TRIP-TOUR-CHECK] do not suggest a departure before dawn or assume a shop will be open during its lunch break', () => {
  const morning = { b: supermarket('Mo-Sa 05:00-09:00'), km: 30 };
  expect(check(inputs({ spots: [...TAPS, morning] }))).toMatchObject({ kind: 'food', beforeDawn: true });
  const lunch = { b: supermarket('Mo-Sa 07:00-10:00,11:00-13:00'), km: 30 };
  expect(check(inputs({ spots: [...TAPS, lunch] }))).toMatchObject({ kind: 'food', window: true });
  const tomorrow = { ...trip, departureDate: FRI };
  expect(check(inputs({ trip: tomorrow, now: `${SAT} 07:00` }))).toMatchObject({ day: 2 });
});
