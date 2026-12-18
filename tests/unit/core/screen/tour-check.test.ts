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

test('[TRIP-DAY-PLAN] the selected stage has its own check, even when another stage limits the trip', () => {
  const i = inputs({ trip: { ...trip, departureDate: FRI, route: flatRoute(165, { stageEnds: [55, 165] }) },
    now: '2026-10-15 18:00', spots: TAPS });
  const original = structuredClone(i.trip);
  const result = (day: number) => {
    let report: TourCheck | null = null;
    routeStops(i, (c) => { report = c; }, day);
    return report as TourCheck | null;
  };
  expect(check(i)?.day).toBe(2);
  expect(result(1)).toMatchObject({ day: 1, kind: 'daylight' });
  expect(result(1)?.later?.arrival).not.toBe(result(2)?.later?.arrival);
  expect(result(2)).toEqual(check(i));
  expect(result(3)).toBeNull();
  expect(i.trip).toEqual(original);
});

test('[TRIP-VARIANTS] compare against the shown limit using instants and withhold the margin during breaks and for past starts', () => {
  const plan = (startTime: string) => check(inputs({ trip: { ...trip, startTime } }));
  expect(plan('09:15')?.later).toMatchObject({ marginMinutes: 30 });
  expect(plan('10:15')?.later).toMatchObject({ marginMinutes: -30 });
  const lunch = { b: supermarket('Mo-Sa 07:00-10:00,11:00-13:00'), km: 30 };
  expect(check(inputs({ spots: [...TAPS, lunch] }))?.later?.marginMinutes).toBeUndefined();
  expect(check(inputs({ now: at(`${SAT} 10:30`) }))?.later?.marginMinutes).toBeUndefined();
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

test('[TRIP-START-COMPARE] a 45 minute preview keeps the original plan and names only newly affected stops', () => {
  const i = inputs({ trip: { ...trip, startTime: '09:15' } });
  const before = structuredClone(i.trip);
  const result = check(i)!;
  expect(result.later).toMatchObject({ start: '10:00', stops: [
    { name: 'Markt am Fluss', km: 30, closes: '12:00', gained: false, water: false },
  ] });
  expect(result.later!.light).toBeUndefined();
  expect(result.later!.stops[0]!.arrival).toMatch(/^11:4\d$/);
  expect(check(inputs())!.later).toMatchObject({ start: '09:15', stops: [] });
  expect(check(inputs({ trip: { ...trip, startTime: '10:30' } }))!.later!.stops).toEqual([]);
  expect(i.trip).toEqual(before);
  expect(check(i)).toEqual(result);
});

test('[TRIP-START-COMPARE] stop detours count on both rides and an alternative open shop still covers the food stop', () => {
  const plan = { ...trip, startTime: '09:15' };
  const direct = check(inputs({ trip: plan }))!.later!;
  const detour = check(inputs({ trip: plan, spots: [...TAPS, { ...shop, off: 400 }] }))!.later!;
  expect(detour.arrival > direct.arrival).toBe(true);
  expect(detour.laterArrival > direct.laterArrival).toBe(true);
  const backup = { b: supermarket('Mo-Sa 08:00-17:00'), km: 34, id: 'n77' };
  expect(check(inputs({ trip: plan, spots: [...TAPS, shop, backup] }))!.later!.stops).toEqual([]);
});

test('[TRIP-START-COMPARE] an unknown stretch after a known opening is not a confirmed closing time', () => {
  const i = inputs({ trip: { ...trip, startTime: '09:15' } });
  const noon = at(`${SAT} 12:00`);
  const hours = i.hours.map((h) => ({
    ...h, spans: h.spans.map((s) => s.from >= noon ? { ...s, state: 'unknown' as const } : s),
  }));
  const result = check({ ...i, hours })!;
  expect(result.later!.stops).toMatchObject([{ name: 'Markt am Fluss', closes: null }]);
  expect(result.partial).toBe(true);
  expect(result.at).toBeNull();
});

test('[TRIP-START-COMPARE] a lunch break can cut either way, even before the latest departure', () => {
  const lunch = { b: supermarket('Mo-Sa 07:00-11:00,12:00-16:00'), km: 30 };
  const compare = (startTime: string) => check(inputs({ trip: { ...trip, startTime }, spots: [...TAPS, lunch] }))!.later!;
  expect(compare('08:30').stops).toMatchObject([{ gained: false, closes: '11:00' }]);
  expect(compare('09:45').stops).toMatchObject([{ gained: true, closes: '16:00' }]);
  const water = check(inputs({ trip: { ...trip, startTime: '10:15' }, spots: [
    { b: bakery('Mo-Su 06:00-12:00'), km: 12 }, { b: tap(), km: 50 },
  ] }))!;
  expect(water.later!.stops).toMatchObject([{ km: 12, water: true, food: true, gained: false }]);
});

test('[TRIP-START-COMPARE] distinguish using the daylight reserve from sunset and preserve warnings about gaps', () => {
  const result = (startTime: string) => check(inputs({ trip: { ...trip, startTime }, hours: [] }))!;
  expect(result('10:45')).toMatchObject({ partial: true, later: { start: '11:30', light: 'margin', stops: [] } });
  const late = result('11:30').later!;
  expect(late.light).toBe('sunset');
  expect(late.arrival).toMatch(/^16:/);
  expect(late.laterArrival).toMatch(/^17:/);
  expect(check(inputs({ now: at(`${SAT} 10:30`) }))?.later).toBeUndefined();
  expect(check(inputs({ trip: dayTo(240), spots: TAPS }))?.later).toBeUndefined();
});
