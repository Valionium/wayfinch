import { beforeEach, expect, test } from 'vitest';
import { rideRange, observedRate, batteryAt, batteryPlan, type BatteryPlan } from '../../../src/core/route/ebike.ts';
import { exactRoute } from '../../fixtures/route.ts';
import { buildRoute } from '../../../src/core/route/profile.ts';
import { planStages } from '../../../src/core/route/stages.ts';
import { DEFAULT_SETTINGS } from '../../../src/store/rules.ts';
import { readTrip, saveTrip } from '../../../src/store/trip.ts';
import { readBattery, saveBattery, saveTour, listTours, openTour } from '../../../src/store/trip-library.ts';
import { exportAll, importAll } from '../../../src/store/export.ts';
import { proposalText } from '../../../src/store/proposal.ts';
import { freshStore, trip } from './helpers.ts';

beforeEach(freshStore);
const base: BatteryPlan = { wh: 500, start: 80, spare: 0, reserve: 10, rate: 5, mode: 1,
  mass: 100, bags: 0, temp: 20, watts: 100, stops: [] };
const flat = exactRoute([[0, 0], [100, 0]]);
flat.stages = planStages(flat, { ...DEFAULT_SETTINGS, nights: 1 });
const at = (km: number, min = 60) => ({ km, min });

test('[TRIP-EBIKE] distinguish the reserve, exhaustion and a full spare, never recharge just for crossing a stage end', () => {
  const r = rideRange(flat, base);
  expect(r.used).toBeCloseTo(500);
  expect(r.range).toBeCloseTo(70);
  expect(r.low).toBeCloseTo(70);
  expect(r.empty).toBeCloseTo(80);
  expect(r.days).toEqual([30, null]);
  const spare = rideRange(flat, { ...base, spare: 500 });
  expect(spare.range).toBeCloseTo(160);
  expect(spare.low).toBeNull();
  expect(spare.end).toBeCloseTo(40);
  expect(rideRange(flat, { ...base, start: 0 }).empty).toBe(0);
  expect(rideRange(flat, { ...base, start: 10 }).low).toBe(0);
});

test('[TRIP-EBIKE] charge once at a stage end, stop at full, skip unreachable chargers and retain earlier reserve warnings', () => {
  const plan = (stops: BatteryPlan['stops']) => rideRange(flat, { ...base, stops });
  expect(plan([at(50, 900)]).days).toEqual([30, 50]);
  expect(plan([at(50, 900)]).charges[0]).toBeCloseTo(350);
  expect(plan([at(81, 900)]).charges[0]).toBeNull();
  expect(plan([at(81, 900)]).empty).toBeCloseTo(80);
  expect(plan([at(80)]).end).toBeCloseTo(0);
  expect(plan([at(75), at(90)]).low).toBeCloseTo(70);
  expect(plan([at(20), at(70)]).end).toBeCloseTo(20);
  expect(plan([at(20), at(70)]).low).toBeNull();
});

test('[TRIP-EBIKE] climbing early shortens the first leg even if total climb is the same. The descent never refills the battery', () => {
  const route = (early: boolean) => {
    const r = exactRoute([[0, 0], [10, early ? 500 : 0], [90, early ? 500 : 0], [100, 500]]);
    r.ascentM = 500;
    return r;
  };
  const heavy = rideRange(route(true), base);
  expect(heavy.used).toBeCloseTo(500 + 100 * 9.81 * 500 / 3600 * 0.6 / 0.8);
  expect(heavy.used).toBeCloseTo(rideRange(route(false), base).used);
  expect(heavy.range).toBeLessThan(rideRange(route(false), base).range);
  const down = rideRange(exactRoute([[0, 100], [100, 0]]), { ...base, spare: 300 });
  expect(down.used).toBeCloseTo(500);
  const missing = rideRange(exactRoute([[0, null], [100, null]]), base);
  expect(missing.fallback).toBe('missing-climbing');
  expect(missing.used).toBeCloseTo(500);
});

test('[TRIP-EBIKE] a measured ride reproduces its cost without double-counting climbing or crediting the next stop early', () => {
  const model = { ...base, bags: 12, mode: 0, temp: 4, wh: 800, rate: 6.35 };
  const climb = exactRoute([[0, 0], [60, 350]]);
  const spent = rideRange(climb, model).used / model.wh * 100;
  expect(observedRate(model, 60, climb.ascentM!, spent)).toBeCloseTo(model.rate);
  expect(observedRate(base, 0, 100, 50)).toBeNull();
  expect(observedRate(base, 10, 1000, 2)).toBeNull();
  const r = rideRange(flat, { ...base, stops: [at(40)] });
  expect(batteryAt(r.curve, 39)).toBeCloseTo(41);
  expect(batteryAt(r.curve, 40)).toBeCloseTo(60);
});

test('[TRIP-EBIKE] compare assistance and observed flat consumption, luggage and cold. Reject invalid or ambiguous inputs', () => {
  for (const change of [{ mode: 2 }, { temp: -5 }, { bags: 20 }, { mass: 130 }, { rate: 7 }])
    expect(rideRange(flat, { ...base, ...change }).range).toBeLessThan(70);
  expect(rideRange(flat, { ...base, mode: 0 }).range).toBeGreaterThan(70);
  for (const change of [{ mode: 3 }, { mode: 0.5 }, { start: 101 }, { wh: 0 }, { wh: '500' }, { temp: NaN }, { mass: null },
    { reserve: -1 }, { rate: 0 }, { spare: -1 }, { watts: Infinity }, { stops: [at(0)] }, { stops: [at(100)] },
    { stops: [at(1, -1)] }, { stops: [at(5), at(5)] }, { stops: [at(6), at(2)] }, { stops: [null] }])
    expect(batteryPlan({ ...base, ...change }, 100)).toBeNull();
  expect(batteryPlan({ ...base, unknown: 'discard' }, 100)).toEqual(base);
});

test('[TRIP-EBIKE] private plan survives backup and linked edits, refuses stale changes and drops charges for a different date', async () => {
  const route = await buildRoute([{ lat: 48, lon: 8, ele: 300 }, { lat: 49, lon: 8, ele: 500 }], 'Test', 'gpx');
  route.stages = planStages(route, { ...DEFAULT_SETTINGS, nights: 0 });
  const t = trip({ route, startTime: '09:00' });
  await readTrip();
  await saveTrip(t);
  const plan = { ...base, stops: [at(40)] };
  await saveBattery(t, null, plan);
  await expect(saveBattery(t, null, base)).rejects.toThrow();
  await saveTour(t, 'Test', null);
  const file = await exportAll(true);
  expect(file.trip?.battery).toEqual(plan);
  expect(file.library?.tours[0]?.battery).toEqual(plan);
  expect(proposalText(t, 'Test', '')).not.toContain('"battery"');
  expect((await importAll({ ...file, trip: { ...file.trip, battery: { ...plan, wh: 0 } } })).ok).toBe(false);
  await saveBattery(t, plan, null);
  expect((await listTours())[0]?.battery).toBeUndefined();
  expect((await importAll(file)).ok).toBe(true);
  expect(await readBattery((await readTrip())!)).toEqual(plan);
  // A colliding saved row belongs to this device. A fresh device gets both copies.
  expect((await listTours())[0]?.battery).toBeUndefined();
  freshStore();
  expect((await importAll(file)).ok).toBe(true);
  const old = (await listTours())[0]!;
  expect(old.battery).toEqual(plan);
  await openTour(old, (await readTrip())!, null, '2027-01-21');
  expect(await readBattery((await readTrip())!)).toBeNull();
});
