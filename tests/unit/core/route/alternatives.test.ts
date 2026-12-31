import { expect, test } from 'vitest';
import { alternatives, timeline } from '../../../../src/core/route/alternatives.ts';
import { bikeShop, cafe, flatRoute, lodging, pointAtKm, repairStation, shelter, station, tap, testTrip } from '../../../fixtures/build.ts';
import { leaveFacts } from '../engines/leaveby-helpers.ts';

const route = flatRoute(100, { stageEnds: [60] });
const trip = testTrip({ route });
const now = new Date('2026-10-17T05:30:00Z');
const facts = { ...leaveFacts({ now, trip, spots: [
  { km: 15, b: shelter({ name: 'Roof' }) }, { km: 18, b: cafe('24/7', { name: 'Coffee' }) },
  { km: 21, b: cafe('Mo 09:00-10:00', { name: 'Closed' }) },
  { km: 30, b: station({ name: 'Rail' }), off: 190 }, { km: 35, b: station({ tags: { access: 'private' } }) },
  { km: 37, b: bikeShop('24/7', { tags: { 'service:bicycle:repair': 'no' } }) },
  { km: 41, b: repairStation() }, { km: 43, b: tap() }, { km: 44, b: tap({ waterClass: 'D' }) },
  { km: 48, b: lodging({ name: 'Hotel' }) }, { km: 65, b: station({ name: 'Second day' }) },
] }), roofs: [] };

const weather = (code: number, atKm = 30) => ({
  fetchedAt: now, has15: false, runs: [], grid: route.sampleGrid.map((km) => ({
    km, ...pointAtKm(km), hours: Array.from({ length: 36 }, (_, i) => ({
      at: new Date(Date.parse('2026-10-17T06:00:00Z') + i * 3600000), t: 12, rh: 80, ghi: 0, windFrom: 0,
      mm: km === atKm ? 2 : 0, code: km === atKm ? code : 0, pp: km === atKm ? 90 : 0, windMs: 1, gustMs: 3,
    })),
  })),
});

test('[TRIP-MAP] the clock uses stage-local time after rest days and links both ways to the real pace model', () => {
  const holiday = { ...trip, journey: {
    id: 'travel', starts: { '2026-10-19': '11:30' },
    days: [true, false, true].map((ride, i) => ({ id: String(i), ride })),
  } };
  const entry = timeline({ ...facts, trip: holiday }, 1)!;
  expect(entry.date).toBe('2026-10-19');
  expect(entry.clock(60)).toBe('11:30');
  expect(entry.at(0)).toBe(60);
  expect(entry.at(-10)).toBe(60);
  expect(entry.at(entry.minutes + 20)).toBe(100);
  expect(entry.at(entry.minutes)).toBe(100);
  expect(entry.clock(entry.at(60))).toBe('12:30');
  for (const km of [60.2, 64.3, 73, 82.1, 99.9]) expect(entry.at(entry.elapsed(km))).toBeCloseTo(km, 4);
  expect(timeline(facts, 99)).toBeNull();
  expect(timeline({ ...facts, trip: { ...trip, departureDate: null } }, 0)).toBeNull();
  expect(timeline({ ...facts, trip: { ...trip, flatKph: NaN } }, 0)).toBeNull();
});

test('[TRIP-MAP] the time preview uses only the selected stage’s saved weather and clears unusable windows', () => {
  const forecast = weather(95);
  const input = { ...facts, forecast };
  const current = timeline(input, 0)!;
  expect(current.weather).toBe('thunder');
  expect(current.windows[0]?.thunderKms).toContain(30);
  expect(timeline(input, 1)!.windows).toHaveLength(0);
  expect(timeline({ ...facts, forecast: weather(61) }, 0)!.weather).toBe('rain');
  for (const [data, reason] of [
    [{ ...input, now: new Date('2026-10-20T05:30Z') }, 'past'],
    [{ ...input, forecast: { ...forecast, fetchedAt: new Date('2026-10-15') } }, 'stale'],
    [{ ...input, forecast: { ...forecast, grid: forecast.grid.map(row => ({ ...row, lat: -20 })) } }, 'missing'],
    [facts, 'missing'],
  ] as const) {
    const preview = timeline(data, 0)!;
    expect(preview.windows).toEqual([]);
    expect(preview.weather).toBe(reason);
  }
});

test('[TRIP-ALTERNATIVES] stage boundaries, no private stops, no unsupported repairs, no invented water or coverage', () => {
  const result = alternatives({ ...facts, savedKm: [{ fromKm: 0, toKm: 40 }] }, 0)!;
  expect(result.complete).toBe(false);
  expect(result.weather).toBe('missing');
  expect(result.options.train.map((s) => [s.name, s.offM])).toEqual([['Rail', 190]]);
  expect(result.options.bike.map((s) => s.km)).toEqual([41]);
  expect(result.options.water.map((s) => s.km)).toEqual([43]);
  expect(result.options.bed.map((s) => s.name)).toEqual(['Hotel']);
  expect(alternatives(facts, 1)!.options.train.map((s) => s.name)).toEqual(['Second day']);
  expect(alternatives(facts, 2)).toBeNull();
});

test('[TRIP-ALTERNATIVES] ahead of rain use the ride plan. Thunder excludes roofs and closed buildings, including at the start', () => {
  const rain = alternatives({ ...facts, forecast: weather(61) }, 0)!;
  expect(rain.weather).toBe('rain');
  expect(rain.options.shelter.map((s) => s.name)).toContain('Roof');
  const storm = alternatives({ ...facts, forecast: weather(95) }, 0)!;
  expect(storm.weather).toBe('thunder');
  expect(storm.options.shelter.map((s) => s.name)).toEqual(['Coffee']);
  expect(storm.hazardKm).toBe(30);
  const start = alternatives({ ...facts, forecast: weather(95, 0) }, 0)!;
  expect(start.weather).toBe('thunder');
  expect(start.options.shelter).toEqual([]);
});

test('[TRIP-ALTERNATIVES] no dates, expired forecasts or unrelated coordinates cannot give a current weather ruling', () => {
  const forecast = weather(95);
  const undated = alternatives({ ...facts, forecast, trip: { ...trip, departureDate: null } }, 0)!;
  expect(undated.weather).toBe('undated');
  expect(undated.options.shelter.map((s) => s.name)).toEqual(['Roof']);
  expect(alternatives({ ...facts, forecast: { ...forecast, fetchedAt: new Date('2026-10-16') } }, 0)!.weather).toBe('stale');
  expect(alternatives({ ...facts, forecast: { ...forecast, grid: forecast.grid.map((g) => ({ ...g, lat: 2 })) } }, 0)!.weather).toBe('missing');
});

test('[TRIP-ALTERNATIVES] a shower at departure still offers mapped stops. A storm on the edge of a forecast gap stays visible', () => {
  const rain = alternatives({ ...facts, forecast: weather(61, 0) }, 0)!;
  expect(rain.options.shelter.map((s) => s.name)).toContain('Roof');
  const edge = weather(95, 0);
  edge.grid = [{ ...edge.grid[0]!, hours: [edge.grid[0]!.hours[0]!] }];
  const storm = alternatives({ ...facts, forecast: edge }, 0)!;
  expect(storm.weather).toBe('thunder');
  expect(storm.options.shelter).toEqual([]);
});

test('[TRIP-ALTERNATIVES] storm at the camp blocks open shelters even when the ride only has rain', () => {
  const forecast = weather(61);
  const atCamp = forecast.grid.find((p) => p.km === 60)!;
  atCamp.hours.find((h) => h.at.toISOString().startsWith('2026-10-17T22'))!.code = 95;
  const result = alternatives({ ...facts, forecast }, 0)!;
  expect(result.nightStorm).toBe(true);
  expect(result.options.shelter.map((s) => s.name)).toEqual(['Coffee']);
});
