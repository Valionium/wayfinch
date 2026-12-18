import { expect, test } from 'vitest';
import { readFileSync } from 'node:fs';
import type { LoadSummaryFull } from '../../../../src/core/types.ts';
import { packingList, type PackContext } from '../../../../src/core/route/packing-list.ts';
import { flatRoute, pointAtKm, testTrip } from '../../../fixtures/build.ts';
import { placeAt } from '../../../fixtures/places.ts';

const route = flatRoute(80, { stageEnds: [40] });
const trip = testTrip({ route, stay: 'camping', startTime: '09:00', departureDate: '2026-06-11' });
const now = new Date('2026-06-11T07:00:00Z');
const zones = [{ fromKm: 0, toKm: 80, timeZone: 'Europe/Berlin', holidayZone: null, country: 'DE' }];
const hour = (at: string, t: number, pp = 0, windMs = 0) => ({
  at: new Date(at), t, pp, windMs, gustMs: windMs, rh: 80, ghi: 0, windFrom: 0, mm: 0, code: 0,
});
const forecast = { fetchedAt: now, has15: false, runs: [], grid: [
  { km: 10, ...pointAtKm(10), hours: [hour('2026-06-11T08:00:00Z', 8, 70), hour('2026-06-11T22:00:00Z', 33)] },
  { km: 60, ...pointAtKm(60), hours: [hour('2026-06-12T09:00:00Z', 16, 0, 10)] },
] };
const base: PackContext = { trip, now, routeZones: zones, forecast };
const ids = (ctx: PackContext) => packingList(ctx).items.map((i) => i.id);

test('[TRIP-PACKLIST] use riding dates, not the hottest unrelated hour, and distinguish missing coverage from a dry forecast', () => {
  const list = packingList(base);
  expect(list.weather.status).toBe('partial');
  expect(list.weather.min).toBe(8);
  expect(list.weather.max).toBe(16);
  expect(ids(base)).toEqual(expect.arrayContaining(['rain', 'warm', 'wind', 'tent', 'sleep', 'power']));
  expect(ids(base)).not.toContain('sun');
  expect(packingList({ ...base, now: new Date('2026-06-12') }).weather.status).toBe('stale');
  expect(packingList({ ...base, trip: { ...trip, departureDate: null } }).weather.status).toBe('undated');
  const moved = { ...base, forecast: { ...forecast, grid: forecast.grid.map((g) => ({ ...g, lat: 10 })) } };
  expect(packingList(moved).weather.status).toBe('missing');
  expect(ids(moved)).not.toContain('wind');
});

test('[TRIP-PACKLIST] a day ride skips camping, preferences and the chosen bicycle change the kit without duplicates', () => {
  const day = { ...base, trip: { ...trip, route: flatRoute(25) }, cook: true };
  expect(ids(day)).not.toContain('tent');
  expect(ids(day)).not.toContain('stove');
  expect(ids({ ...base, trip: { ...trip, stay: 'accommodation' } })).not.toContain('sleep');
  const kit = ids({ ...base, cook: true, ebike: true, tyres: 'tubeless', shifting: 'electronic', drive: 'belt' });
  expect(kit).toEqual(expect.arrayContaining(['charger', 'plugs', 'shift', 'stove']));
  expect(kit).not.toContain('link');
  expect(kit).toHaveLength(new Set(kit).size);
});

test('[TRIP-PACKLIST] show mapped gaps only for saved stretches and personalise stage totals using only entered rates', () => {
  const saved = { places: [placeAt('water', 49, 8, { id: 'tap' })], matches: [{ placeId: 'tap', km: 15, offRouteM: 0 }],
    savedKm: [{ fromKm: 0, toKm: 40 }] };
  const out = packingList({ ...base, saved, rates: { food: 1.5, water: null } });
  expect(out.stages[0]?.waterGap).toBe(25);
  expect(out.stages[1]?.waterGap).toBeNull();
  expect(out.stages[0]?.foodGap).toBe(40);
  expect(out.stages[0]?.food).toBeCloseTo(route.stages[0]!.ridingHours * 1.5);
  expect(out.stages[1]?.water).toBeNull();
});

test('[TRIP-PACKLIST] a fully covered dry ride reacts to heat and personal cold sensitivity', () => {
  const route = flatRoute(10);
  const day = { ...base, trip: { ...trip, route }, forecast: { ...forecast, grid: route.sampleGrid.map((km) => ({
    km, ...pointAtKm(km), hours: [hour('2026-06-11T08:00:00Z', km === 0 ? 16 : 26)],
  })) } };
  expect(packingList(day).weather.status).toBe('covered');
  expect(ids(day)).not.toContain('rain');
  expect(ids(day)).not.toContain('warm');
  expect(ids(day)).toContain('sun');
  expect(ids({ ...day, cold: true })).toContain('warm');
  expect(ids({ ...day, forecast: null })).toContain('rain');
});

test('[TRIP-PACKLIST] water kit comes only from a plan matching the bicycle and tour details', () => {
  const plan = JSON.parse(readFileSync(new URL('../../../../contracts/load-summary/full.json', import.meta.url), 'utf8')) as LoadSummaryFull;
  const bags = { ...plan, nights: 1, kit: { waterFilter: true }, water: { ...plan.water, extraL: 1, totalL: 2.25 } };
  const ctx = { ...base, bags, bikeId: bags.bikeId };
  expect(ids(ctx)).toEqual(expect.arrayContaining(['filter', 'reservoir']));
  expect(packingList({ ...ctx, bikeId: null }).bags).toBeNull();
  for (const change of [{ nights: 0 }, { month: 8 }, { departureDate: '2026-06-12' }]) {
    expect(packingList({ ...ctx, bags: { ...bags, ...change } }).bags).toBeNull();
  }
});
