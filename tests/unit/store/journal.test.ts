import { beforeEach, expect, test } from 'vitest';
import { freshStore, route, trip } from './helpers.ts';
import { readTrip, replaceRoute, saveTrip } from '../../../src/store/trip.ts';
import { exportAll, importAll } from '../../../src/store/export.ts';
import { listTours, openTour, saveTour } from '../../../src/store/trip-library.ts';
import { journalStats, readJournal, writeDay } from '../../../src/store/journal.ts';

beforeEach(freshStore);
const day = { date: '2026-06-11', title: 'The pass', note: 'Bright', km: 61.2, up: 870, photos: [] };
const second = { ...day, date: '2026-06-12', km: 40.1, up: null };

test('[TRIP-JOURNAL] totals use actual rides, entries survive concurrent additions and a stale editor cannot overwrite them', async () => {
  const t = trip();
  await saveTrip(t);
  await Promise.all([writeDay(t, null, day), writeDay(t, null, second)]);
  expect(journalStats(await readJournal(t))).toEqual({ km: 101.3, up: 870, days: 2, longest: 61.2 });
  await expect(writeDay(t, null, day)).rejects.toThrow();
  await expect(writeDay(t, day, second)).rejects.toThrow();
  await writeDay(t, day, { ...day, note: 'Sunny' });
  await expect(writeDay(t, day, null)).rejects.toThrow();
  expect(await writeDay(t, second, null)).toEqual([{ ...day, note: 'Sunny' }]);
  await replaceRoute(route({ id: 'b', hash: 'new' }));
  await expect(writeDay(t, second, day)).rejects.toThrow();
  expect(await readJournal((await readTrip())!)).toEqual([]);
});

test('[TRIP-JOURNAL] a saved tour keeps later entries, a repeat starts empty, restore refuses remote images and malformed rows', async () => {
  const t = trip({ departureDate: '2026-06-11' });
  await saveTrip(t);
  const old = await saveTour(t, 'Pass', null);
  await writeDay(t, null, day);
  const file = await exportAll();
  expect(file.trip?.journal).toEqual([day]);
  for (const bad of [{ ...day, date: '2026-02-30' }, { ...day, photos: ['https://example.org/a.jpg'] }, { ...day, km: -3 }]) {
    expect((await importAll({ ...file, trip: { ...file.trip, journal: [bad] } })).ok).toBe(false);
  }
  expect(await readJournal(t)).toEqual([day]);
  await openTour(old, t, null, '2026-08-03');
  const repeat = (await readTrip())!;
  expect(await readJournal(repeat)).toEqual([]);
  await writeDay(repeat, null, second);
  await openTour(old, repeat, null, t.departureDate);
  expect(await readJournal((await readTrip())!)).toEqual([day]);
  expect(JSON.stringify(await listTours())).not.toContain('Bright');
  await writeDay(t, day, null);
  expect((await importAll(file)).ok).toBe(true);
  expect(await readJournal(t)).toEqual([day]);
});
