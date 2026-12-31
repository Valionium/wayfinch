import { expect, test } from 'vitest';
import type { PlaceHours, StoredForecast, Trip } from '../../../src/core/types.ts';
import { checkOffline } from '../../../src/store/offline-check.ts';
import { at, pointAtKm, settlement, shelter, shop } from '../../fixtures/build.ts';
import { exactRoute } from '../../fixtures/route.ts';

function data() {
  const route = exactRoute([[0, 100], [10, 110]]);
  route.sampleGrid = [0, 10];
  route.stages = [{ day: 1, startKm: 0, endKm: 10, ridingHours: 1, ascentM: 10 }];
  const trip: Trip = { route, startTime: '08:00', departureDate: '2026-10-25', flatKph: 20, stay: 'camping', campWaterL: 2 };
  const now = at('2026-10-25 00:00');
  const end = at('2026-10-26 00:00'); // 25 hours in Berlin
  const p = shop(null).atKm(1);
  const h: PlaceHours = { placeId: p.id, windowStart: now, windowEnd: end, spans: [{ from: now, to: end, state: 'unknown' }] };
  const forecast: StoredForecast = {
    runs: [], fetchedAt: now, has15: false,
    grid: route.sampleGrid.map(km => ({ km, ...pointAtKm(km), hours: Array.from({ length: 26 }, (_, j) => ({
      at: new Date(+now + j * 3600000), t: 10, rh: 80, ghi: 0, pp: null, mm: 1, code: 61, windMs: 1, windFrom: 0, gustMs: 2,
    })) })),
  };
  const records = {
    places: [p, shelter().atKm(7), settlement('Town').atKm(9)], matches: [1, 4].map(km => ({ km, placeId: p.id, offRouteM: 4 })),
    hours: [h], ranges: [{ fromKm: 0, toKm: 10 }], forecast, list: undefined as unknown,
  };
  const check = () => checkOffline(trip, now, 'Europe/Berlin', records);
  return { trip, records, check, h, p, forecast, end };
}

test('[TRIP-OFFLINE-CHECK] visible gaps use exact route kilometres split at each stage, including touching and repeated coverage', () => {
  const { trip, records, check } = data();
  const first = trip.route.stages[0]!;
  first.endKm = 5;
  trip.route.stages.push({ ...first, day: 2, startKm: 5, endKm: 10 });
  records.ranges = [
    { fromKm: 7, toKm: 10 }, { fromKm: 0, toKm: 2 }, { fromKm: 2, toKm: 3 },
    { fromKm: 3.5, toKm: 4.5 }, { fromKm: 9, toKm: 6 }, { fromKm: 1, toKm: 1.5 },
  ];
  expect(check().offline.stages).toEqual([
    { day: 1, gaps: [[3, 3.5], [4.5, 5]] },
    { day: 2, gaps: [[5, 7]] },
  ]);
  records.ranges.push({ fromKm: 3, toKm: 7 });
  expect(check().offline.stages).toEqual([{ day: 1, gaps: [] }, { day: 2, gaps: [] }]);
  records.matches.length = 0;
  records.places.length = 0;
  expect(check().offline.stages).toEqual([{ day: 1, gaps: [[0, 5]] }, { day: 2, gaps: [[5, 10]] }]);
});

test('[TRIP-OFFLINE-CHECK] a repeat pass counts once, empty stretches and orphaned matches never stand in for places', () => {
  const { records, trip, check } = data();
  expect(check()).toMatchObject({ places: 3, offline: { onRoute: 1, coverage: 'whole', heights: true, hasHours: true } });
  records.ranges[0]!.toKm = 9;
  trip.route.points[0]!.ele = null;
  expect(check()).toMatchObject({ places: 3, offline: { onRoute: 1, coverage: 'partial', heights: false } });
  records.ranges[0]!.toKm = 10;
  records.places.shift();
  expect(check().offline).toMatchObject({ coverage: 'partial', hasHours: false });
  records.places.length = 0;
  records.matches.length = 0;
  expect(check().offline.coverage).not.toBe('whole');
});

test('[TRIP-OFFLINE-CHECK] local days, kitchen hours and the next departure all matter', () => {
  const { records, trip, p, check, h, end } = data();
  p.stop!.kitchenHours = '24/7';
  expect(check().offline).toMatchObject({ expected: 2, found: 1, hasHours: false });
  records.hours.push({ ...h, placeId: p.id + ':kitchen' });
  expect(check().offline.hasHours).toBe(true);
  h.spans[0]!.to = new Date(+end - 1);
  expect(check().offline.hasHours).toBe(false);
  h.spans[0]!.to = end;
  trip.departureDate = '2026-10-26';
  expect(check().offline).toMatchObject({ hasHours: false, short: true });
});

test('[TRIP-OFFLINE-CHECK] forecast coverage needs every point and every hour, including the clock change', () => {
  const { forecast, check, end } = data();
  expect(check()).toMatchObject({ offline: { weatherOK: true, short: false }, forecastTo: end });
  const a = forecast.grid[0]!;
  a.hours.pop();
  expect(check()).toMatchObject({ offline: { weatherOK: true, short: true }, forecastTo: new Date(+end - 3600000) });
  a.lat += 1;
  expect(check().offline.weatherOK).toBe(false);
  a.lat = pointAtKm(0).lat;
  a.hours.splice(10, 1);
  expect(check().offline.weatherOK).toBe(false);
  forecast.grid.shift();
  expect(check().offline.weatherOK).toBe(false);
});

test('[TRIP-OFFLINE-CHECK] booked dates include non-riding days and a private saved stay survives removal of the place', () => {
  const { trip, check, records } = data();
  trip.journey = { id: 'my-trip', days: [
    { id: 'train', ride: false, night: { status: 'booked', bookedFor: '2026-10-24', placeId: 'old', name: 'Inn' } },
    { id: 'ride', ride: true, night: { status: 'suggested', placeId: records.places[0]!.id } },
    { id: 'back', ride: false },
  ] };
  expect(check().offline).toMatchObject({ nights: 2, stays: 2, booked: 1, review: false, short: true, list: 'standard' });
  trip.departureDate = '2026-10-26';
  expect(check().offline.review).toBe(true);
  records.list = { checked: 'damaged' };
  expect(check().offline.list).toBe('invalid');
});

test('[TRIP-OFFLINE-CHECK] unreadable rows stay isolated from the other categories', () => {
  const { records, check } = data();
  Object.assign(records, { forecast: { grid: [null] }, hours: [{ placeId: records.hours[0]!.placeId, spans: 'broken' }] });
  expect(check().offline).toMatchObject({ coverage: 'whole', damaged: true, hasHours: false, list: 'standard' });
  Object.assign(records, { places: [null], matches: [null], forecast: { grid: {} } });
  expect(check().offline).toMatchObject({ coverage: 'partial', damaged: true, hasHours: false });
});
