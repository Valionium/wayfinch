import { beforeEach, expect, test } from 'vitest';
import { freshStore } from './helpers.ts';
import { exportAll, importAll } from '../../../src/store/export.ts';
import { due, readLog, saveLog } from '../../../src/store/service-log.ts';

beforeEach(freshStore);
const item = { name: 'Check the chain', km: 1100, date: '2028-02-28', everyKm: 200, everyDays: 2 };
const bike = { bike: 'bike_a', km: 1200, tasks: [item] };

test('[BC-LOG] either threshold triggers a reminder, even across a leap day, and completion resets both', () => {
  expect(due(item, 1299, '2028-02-29')).toBe(false);
  expect(due(item, 1300, '2028-02-29')).toBe(true);
  expect(due(item, 1111, '2028-03-01')).toBe(true);
  expect(due({ ...item, date: '2028-03-01', km: 1310 }, 1310, '2028-03-01')).toBe(false);
  expect(due({ ...item, everyKm: null }, 5000, '2028-02-29')).toBe(false);
  expect(due({ ...item, everyDays: null }, 1150, '2028-06-01')).toBe(false);
});

test('[BC-LOG] only explicit saves write, separate bikes, reject stale or invalid changes and restore the backup', async () => {
  expect(await readLog(bike.bike)).toBeNull();
  expect((await exportAll()).service).toBeUndefined();
  await saveLog(null, bike);
  await saveLog(null, { ...bike, bike: 'bike_b', km: 1600 });
  await expect(saveLog(null, { ...bike, km: 5000 })).rejects.toThrow();
  await expect(saveLog(bike, { ...bike, km: 900 })).rejects.toThrow();
  await expect(saveLog(bike, { ...bike, tasks: [{ ...item, everyKm: null, everyDays: null }] })).rejects.toThrow();
  const backup = await exportAll();
  await saveLog(bike, { ...bike, tasks: [] });
  expect((await readLog('bike_b'))?.km).toBe(1600);
  expect((await importAll(backup)).ok).toBe(true);
  expect(await readLog('bike_a')).toEqual(bike);
  expect((await importAll({ ...backup, service: [{ ...bike, km: -1 }] })).ok).toBe(false);
  expect(await readLog('bike_a')).toEqual(bike);
});
