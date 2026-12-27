import { beforeEach, expect, test } from 'vitest';
import { alignPassports } from '../../../src/ui/you/passport-import.ts';
import { freshStore } from './helpers.ts';
import { deleteCopilotData, exportAll, importAll } from '../../../src/store/export.ts';
import { NewerDataError } from '../../../src/store/changed.ts';
import { readLog, saveLog } from '../../../src/store/service-log.ts';
import { newPass, costs, remaining, warranty, readPass, savePass } from '../../../src/store/bike-pass.ts';

beforeEach(freshStore);
const check = { name: 'Chain', km: 900, date: '2024-01-03', everyKm: 200, everyDays: null };
const log = { bike: 'bike_a', km: 1200, tasks: [check] };
const bike = { id: log.bike, name: 'Tourer' };
const part = { name: 'Chain', spare: '11s', fitted: 900, interval: 500 };
const pass = () => ({ ...newPass(bike, log), serial: 'AB-123', since: 200, price: 90500, parts: [part] });

test('[BIKE-PASSPORT] use paid cents and distance owned, never guess a denominator or wear interval', () => {
  const p = pass();
  p.history[0]!.cost = 2500;
  expect(costs(p, 1200)).toEqual({ total: 93000, distance: 1000, perKm: 93 });
  for (const km of [null, 100, 200]) expect(costs(p, km).perKm).toBeNull();
  expect(costs(newPass(bike, null), 1200).perKm).toBeNull();
  expect(remaining(part, 1200)).toBe(200);
  expect(remaining(part, 1500)).toBe(0);
  expect(remaining(part, 800)).toBeNull();
  expect(remaining({ ...part, interval: null }, 1200)).toBeNull();
  expect(warranty('2028-03-01', '2028-02-28')).toBe(2);
  expect(warranty('2028-03-01', '2028-03-01')).toBe(0);
  expect(warranty('', '2028-02-28')).toBeNull();
});

test('[BIKE-PASSPORT] explicit creation, atomic care history, no double completion, stale saves refused', async () => {
  await saveLog(null, log);
  expect((await exportAll()).passports).toBeUndefined();
  const p = pass();
  await savePass(null, p);
  const completed = { ...check, km: log.km, date: '2024-02-01' };
  const changed = { ...log, tasks: [completed] };
  await saveLog(log, changed, 0);
  await saveLog(changed, changed, 0);
  const after = await readPass(bike.id);
  expect(after?.history.map((h) => h.km)).toEqual([900, 1200]);
  await expect(savePass(p, null)).rejects.toBeInstanceOf(NewerDataError);
  await expect(savePass(after, { ...p, bike: 'bike_b' })).rejects.toThrow();
  await savePass(after, null);
  expect(await readPass(bike.id)).toBeNull();
  expect(await readLog(bike.id)).toEqual(changed);
});

test('[BIKE-PASSPORT] private backups round-trip and reject damaged or external data before writing anything', async () => {
  const p = pass();
  await savePass(null, p);
  const file = await exportAll();
  await deleteCopilotData();
  expect(await readPass(bike.id)).toBeNull();
  for (const bad of [{ price: -1 }, { parts: [{ ...part, interval: 0 }] }, { bought: '2025-02-29' },
    { photos: ['https://outside.test/a.jpeg'] }, { receipt: 'data:image/svg+xml,<svg/>' }, { history: [{ ...p.history[0], cost: 0.1 }] }]) {
    expect((await importAll({ ...file, service: [log], passports: [{ ...p, ...bad }] })).ok).toBe(false);
  }
  expect(await readLog(bike.id)).toBeNull();
  await savePass(null, { ...p, bike: 'bike_b', serial: 'Other' });
  expect((await importAll(file)).ok).toBe(true);
  expect(await readPass(bike.id)).toEqual(p);
  expect((await readPass('bike_b'))?.serial).toBe('Other');
  expect((await importAll({ ...file, passports: undefined })).ok).toBe(true);
  expect(await readPass(bike.id)).toEqual(p);
});

test('[BIKE-PASSPORT] a conflicting device profile keeps its own identity, and a removed profile stays separate', async () => {
  await savePass(null, pass());
  await saveLog(null, log);
  const local = [{ ...bike, name: 'Local bike' }];
  const file = await exportAll();
  const draft = { bikeProfile: { ...bike } };
  const planner = { bikeProfiles: [{ ...bike }], draft };
  file.settings.toolBike = bike.id;
  alignPassports(file, planner, local, () => '1');
  expect(file.passports?.[0]?.bike).toBe('bike_import_1');
  expect(file.service?.[0]?.bike).toBe('bike_import_1');
  expect(draft.bikeProfile.id).toBe('bike_import_1');
  expect(file.settings.toolBike).toBe('bike_import_1');
  const again = await exportAll();
  alignPassports(again, { bikeProfiles: [{ ...bike }] }, [...local, ...planner.bikeProfiles], () => '2');
  expect(again.passports?.[0]?.bike).toBe('bike_import_1');
  const orphan = await exportAll();
  alignPassports(orphan, { bikeProfiles: [] }, local, () => '3');
  expect(orphan.passports?.[0]?.bike).toBe('bike_import_3');
  expect(local[0]?.id).toBe(bike.id);
});
