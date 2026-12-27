import { beforeEach, expect, test } from 'vitest';
import { forecast, type RideDay } from '../../../src/core/engines/personal-pace.ts';
import { readTimes, saveTime, times } from '../../../src/store/ride-times.ts';
import { deleteCopilotData, exportAll, importAll } from '../../../src/store/export.ts';
import { NewerDataError } from '../../../src/store/changed.ts';
import { exactRoute } from '../../fixtures/route.ts';
import { freshStore } from './helpers.ts';

beforeEach(freshStore);
const today = '2026-03-20';
const ride: RideDay = { date: today, km: 36, up: 100, minutes: 120, loaded: true };
const light = { ...ride, minutes: 90, loaded: false };
const route = exactRoute([[0, 0], [20, 0], [40, 100]]);
route.ascentM = 100;
route.stages = [0, 20].map((startKm, i) => ({ day: i + 1, startKm, endKm: startKm + 20, ascentM: i * 100, ridingHours: 2 }));

test('[TRIP-PERSONAL-PACE] match the load, count climbing once and respect the current stage ends without changing the plan', () => {
  const before = structuredClone(route);
  expect(forecast(route, [ride], false, today)).toBeNull();
  expect(forecast(route, [ride], true, '2026-03-19')).toBeNull();
  const result = forecast(route, [light, ride], true, today)!;
  expect(result).toMatchObject({ count: 1, minutes: 132, days: [60, 72], range: null });
  expect(result.withBreaks).toBeCloseTo(151.8);
  expect(forecast(route, [light, ride], false, today)?.minutes).toBe(99);
  expect(route).toEqual(before);
  const flat = exactRoute([[0, null], [40, null]]);
  flat.stages = route.stages;
  expect(forecast(flat, [ride], true, today)?.minutes).toBe(120);
});

test('[TRIP-PERSONAL-PACE] use the middle of the latest twelve matching days regardless of import order or one extreme ride', () => {
  const history = Array.from({ length: 14 }, (_, i) => ({ ...ride, date: '2026-03-' + String(i + 1).padStart(2, '0'),
    minutes: i < 2 ? 80 : i === 13 ? 450 : i < 8 ? 110 : 130 }));
  const r = forecast(route, [light, ...history], true, today)!;
  expect(r.count).toBe(12);
  expect(r.minutes).toBe(132);
  expect(r.range).toEqual([121, 143]);
  expect(forecast(route, history.reverse(), true, today)).toEqual(r);
});

test('[TRIP-PERSONAL-PACE] refuse invalid or duplicated days before touching local data and project only the five fields', async () => {
  await saveTime(null, ride);
  const file = await exportAll();
  for (const bad of [{ km: 0 }, { up: null }, { up: -1 }, { minutes: 0 }, { minutes: 1441 }, { minutes: 1 },
    { date: '2026-02-29' }, { loaded: 'no' }, { km: 0.001 }]) {
    expect((await importAll({ ...file, rideTimes: [{ ...ride, ...bad }] })).ok).toBe(false);
  }
  expect(times([ride, ride])).toBeNull();
  expect(times([{ ...ride, note: 'private' }])).toEqual([ride]);
  expect(await readTimes()).toEqual([ride]);
});

test('[TRIP-PERSONAL-PACE] restore without a route, merge by day and luggage, refuse stale corrections and support deletion', async () => {
  await saveTime(null, ride);
  const file = await exportAll();
  expect(file.rideTimes).toEqual([ride]);
  expect(file.trip).toBeNull();
  await deleteCopilotData();
  expect(await readTimes()).toEqual([]);
  await saveTime(null, light);
  expect((await importAll(file)).ok).toBe(true);
  expect((await importAll(file)).ok).toBe(true);
  expect(await readTimes()).toHaveLength(2);
  const next = { ...ride, minutes: 150 };
  await saveTime(ride, next);
  await expect(saveTime(ride, null)).rejects.toBeInstanceOf(NewerDataError);
  await expect(saveTime(null, ride)).rejects.toBeInstanceOf(NewerDataError);
  expect((await importAll({ ...file, rideTimes: undefined })).ok).toBe(true);
  expect(await readTimes()).toContainEqual(next);
  await saveTime(next, null);
  expect(await readTimes()).toEqual([light]);
});
