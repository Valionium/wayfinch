import { beforeEach, expect, test } from 'vitest';
import { flatRoute, pointAtKm } from '../../fixtures/build.ts';
import { placeAt } from '../../fixtures/places.ts';
import { openDb } from '../../../src/store/db.ts';
import { freshStore } from '../store/helpers.ts';
import type { Trip, TripStop } from '../../../src/core/types.ts';
import { redistribute } from '../../../src/core/route/replan.ts';
import { previewReplan, acceptReplan } from '../../../src/data/replan.ts';
import { settleStops, stopChoices } from '../../../src/data/day-stops.ts';
import { readInputs } from '../../../src/store/inputs.ts';
import { applyPlan, listVariants } from '../../../src/store/variants.ts';
import { readTrip, saveTrip } from '../../../src/store/trip.ts';
import { readLocalSettings } from '../../../src/store/settings-local.ts';
import { exportAll, importAll } from '../../../src/store/export.ts';

const now = new Date('2026-10-16T08:00:00Z');
const route = { ...flatRoute(240, { stageEnds: [80, 160] }), hash: 'a'.repeat(64) };
const trip: Trip = { route, flatKph: 25, pace: 'sporting', departureDate: '2026-10-16', startTime: '08:30', stay: 'mixed', campWaterL: 2 };
const request = { day: 1, distanceKm: 50, extraDays: 0 };
const stop = (km: number, name: string | null): TripStop => ({ placeId: name, km, name, town: null, by: name ? 'rider' : 'auto' });
const fixed = { ...trip, stops: { routeId: route.id, basis: [80, 160], days: [stop(80, 'West'), stop(160, 'East')] } };
beforeEach(() => {
  freshStore();
  localStorage.clear();
  localStorage.setItem('copilot:settings', JSON.stringify({ nights: 2, pace: 'sporting', updatedAt: '2026-10-16T07:00:00.000Z' }));
});

test('[TRIP-REPLAN] 50 instead of 80, add a day, longer days, previous days, single ride and invalid inputs', () => {
  expect(redistribute(trip, request)).toMatchObject({ basis: [50, 145], fixedThrough: 1 });
  expect(redistribute(trip, { ...request, distanceKm: 100 })).toMatchObject({ basis: [100, 170] });
  expect(redistribute(trip, { ...request, day: 2, extraDays: 1 })).toMatchObject({ basis: [80, 130, 185] });
  expect(redistribute(trip, { ...request, day: 3, extraDays: 1 })).toMatchObject({ basis: [80, 160, 210] });
  expect(redistribute({ ...trip, route: flatRoute(80) }, { ...request, extraDays: 1 })).toMatchObject({ basis: [50] });
  for (const bad of [{ distanceKm: 0 }, { day: 3 }, { day: 0 }, { day: 4 }, { extraDays: -1 }, { extraDays: 29 },
    { distanceKm: NaN }, { distanceKm: 239.9 }, { distanceKm: 240 }, { distanceKm: Infinity }])
    expect(typeof redistribute(trip, { ...request, ...bad })).toBe('string');
});

test('[TRIP-REPLAN] selected future stops stay on the same night and crossing one is refused', () => {
  const next = redistribute(fixed, request);
  expect(next).toMatchObject({ basis: [50, 160], days: [{ placeId: null }, { name: 'East' }] });
  expect(redistribute(fixed, { ...request, distanceKm: 163 })).toBe('stop');
  expect(fixed.stops.days[0]?.name).toBe('West');
});

test('[TRIP-REPLAN] balance remaining climbing effort with a distance fallback', () => {
  const hill = { ...route, ascentM: 1500, points: route.points.map(p => ({ ...p, ele: Math.max(0, p.km - 180) * 25 })) };
  const split = redistribute({ ...trip, route: hill }, request);
  expect(typeof split !== 'string' && split.basis[1]).toBeGreaterThan(160);
  const unknown = { ...trip, route: flatRoute(240, { stageEnds: [80, 160], ele: null }) };
  expect(redistribute(unknown, request)).toMatchObject({ basis: [50, 145] });
});

async function preview(extraDays = 0) {
  await readTrip();
  await saveTrip(trip);
  const inputs = await readInputs(now);
  const result = await previewReplan(inputs!, { ...request, extraDays });
  if (typeof result === 'string') throw Error(result);
  return result;
}

test('[TRIP-REPLAN] compare scheduled arrivals and changed nights, keep dated starts through an extra day, refuse undo over a later edit', async () => {
  const starts = { '2026-10-16': '09:15', '2026-10-18': '07:45' };
  const days = [true, false, true, true].map((ride, i) => ({ id: 'd' + i, ride }));
  const planned = { ...trip, journey: { id: 'my-trip', starts, days } };
  await readTrip();
  await saveTrip(planned);
  const input = (await readInputs(now))!;
  const proposal = await previewReplan(input, { ...request, distanceKm: 60, extraDays: 1 });
  if (typeof proposal === 'string') throw Error(proposal);
  expect(proposal.trip.journey?.starts).toEqual(starts);
  expect(proposal.trip.journey?.days?.map(d => d.ride)).toEqual([true, false, true, true, true]);
  expect(proposal.comparison).toEqual({ before: '13:44', after: '12:36', nights: 3 });
  expect((await readTrip())?.journey).toEqual(planned.journey);
  const previous = await acceptReplan(planned, proposal, 2, now);
  const next = (await readTrip())!;
  expect(next.journey?.starts).toEqual(starts);
  const changed = { ...next, journey: { ...next.journey!, starts: { ...starts, '2026-10-18': '09:00' } } };
  await saveTrip(changed);
  await expect(applyPlan(next, previous, 3)).rejects.toThrow();
  expect((await readTrip())?.journey).toEqual(changed.journey);
  await applyPlan(changed, previous, 3);
  expect((await readTrip())?.journey).toEqual(planned.journey);
});

test('[TRIP-REPLAN] no calendar means no invented arrival and a preserved named night is not counted as moved', async () => {
  await readTrip();
  const undated = { ...fixed, departureDate: null };
  await saveTrip(undated);
  const proposal = await previewReplan((await readInputs(now))!, request);
  if (typeof proposal === 'string') throw Error(proposal);
  expect(proposal.comparison).toEqual({ before: null, after: null, nights: 1 });
});

test('[TRIP-REPLAN] preview is read only, apply persists offline through settle, backup and undo', async () => {
  const plan = await preview(1);
  expect((await readTrip())?.route.stages).toEqual(route.stages);
  expect(await listVariants()).toHaveLength(0);
  const previous = await acceptReplan(trip, plan, 2, now);
  expect(readLocalSettings().settings.nights).toBe(3);
  await settleStops(now);
  const next = (await readTrip())!;
  expect(next.route.stages).toEqual(plan.trip.route.stages);
  expect(next.route.sampleGrid).toContain(50);
  expect(next.route.hash).toBe(route.hash);
  expect((await listVariants()).map(v => v.id)).toContain(previous.id);
  const file = await exportAll();
  expect(file.trip?.stops?.fixedThrough).toBe(1);
  await applyPlan(next, previous, 3);
  expect((await readTrip())?.route.stages).toEqual(route.stages);
  expect(readLocalSettings().settings.nights).toBe(2);
  expect((await importAll(file)).ok).toBe(true);
  await settleStops(now);
  expect((await readTrip())?.route.stages).toEqual(next.route.stages);
});

test('[TRIP-REPLAN] overnight suggestions follow the new ends while a fixed day survives later picks and preparation', async () => {
  const plan = await preview();
  await acceptReplan(trip, plan, 2, now);
  const db = await openDb();
  for (const km of [52, 144, 147]) {
    const p = pointAtKm(km);
    const place = placeAt('campsite', p.lat, p.lon, { id: 'camp-' + km, name: 'Camp ' + km });
    await db.put('places', place);
    await db.add('matches', { placeId: place.id, km, offRouteM: 0 });
  }
  await settleStops(now);
  const first = (await readTrip())!;
  expect(first.route.stages.map(s => s.endKm)).toEqual([50, 144, 240]);
  const options = await stopChoices(now, 2);
  const choice = options.find(p => p.km === 147)!;
  await settleStops(now, { day: 2, to: choice });
  await settleStops(now);
  const t = (await readTrip())!;
  expect(t.route.stages.map(s => s.endKm)).toEqual([50, 147, 240]);
  expect(t.stops?.days[1]?.by).toBe('rider');
  expect(redistribute(t, { ...request, distanceKm: 148 })).toBe('stop');
  const later = await previewReplan((await readInputs(now))!, { day: 2, distanceKm: 60, extraDays: 1 });
  if (typeof later === 'string') throw Error(later);
  expect(later.trip.route.stages[0]).toEqual(t.route.stages[0]);
  expect(later.trip.route.stages[1]?.endKm).toBe(110);
  expect(redistribute(later.trip, request)).toBe('day');
});

test('[TRIP-REPLAN] the preview cannot overwrite a change made later', async () => {
  const plan = await preview();
  await saveTrip({ ...(await readTrip())!, departureDate: '2026-11-02' });
  await expect(acceptReplan(trip, plan, 2, now)).rejects.toThrow();
  expect(await listVariants()).toHaveLength(0);
  expect((await readTrip())?.departureDate).toBe('2026-11-02');
});
