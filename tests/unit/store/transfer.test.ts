import { beforeEach, expect, test } from 'vitest';
import { routeHash } from '../../../src/core/route/hash.ts';
import { openDb } from '../../../src/store/db.ts';
import { exportAll, importAll } from '../../../src/store/export.ts';
import { readJournal, writeDay } from '../../../src/store/journal.ts';
import { editChecklist, readChecklist } from '../../../src/store/packing-list.ts';
import { listSavedRoutes, prepareSavedRoutes, readSavedRoute } from '../../../src/store/saved-routes.ts';
import { readTrip, saveTrip } from '../../../src/store/trip.ts';
import { editBudget, readBudget } from '../../../src/store/trip-budget.ts';
import { listTours, openTour, renameTour, saveTour } from '../../../src/store/trip-library.ts';
import { listVariants, saveVariant } from '../../../src/store/variants.ts';
import { dumpStorage, freshStore, route, trip } from './helpers.ts';

beforeEach(freshStore);
const day = { date: '2026-10-17', title: 'The pass', note: 'Fog', km: 61.2, up: 870, photos: ['data:image/jpeg;base64,/9j/AA=='] };
async function source() {
  const r = route({ source: 'gpx', gpxStops: [{ name: 'Bench', lat: 49, lon: 8 }] });
  r.hash = await routeHash(r.points);
  const t = trip({ route: r });
  await saveTrip(t, await prepareSavedRoutes(undefined, r, undefined, new Date(5000)));
  await editBudget(t, { type: 'add', expense: { day: 1, kind: 'food', amount: 970, note: 'Breakfast' }, currency: 'EUR' });
  await editChecklist(t, { type: 'add', name: 'Passports' });
  await saveTour(t, 'Over the pass', null);
  await writeDay(t, null, day);
  await saveVariant(t, 'Scenic alternative');
  return t;
}

test('[YOU-TRANSFER] opt in to transfer two different journeys on one GPX, private details and a working comparison', async () => {
  const t = await source();
  await openTour((await listTours())[0]!, t, null, '2027-07-14');
  const repeat = (await readTrip())!;
  await saveTour(repeat, 'Again', null);
  expect((await exportAll()).library).toBeUndefined();
  const file = await exportAll(true);
  expect(file.library?.tracks).toHaveLength(1);
  expect(file.library?.tours).toHaveLength(2);
  freshStore();
  expect((await importAll(JSON.parse(JSON.stringify(file)))).ok).toBe(true);
  expect(await readTrip()).toEqual(repeat);
  expect(await readJournal(repeat)).toEqual([]);
  expect((await listVariants())[0]?.name).toBe('Scenic alternative');
  expect((await readSavedRoute((await listSavedRoutes())[0]!.id)).gpxStops).toEqual(t.route.gpxStops);
  const first = (await listTours()).find((v) => v.name === 'Over the pass')!;
  await openTour(first, repeat, null, t.departureDate);
  expect(await readJournal(t)).toEqual([day]);
  expect((await readChecklist(t)).extra[0]?.name).toBe('Passports');
  expect((await readBudget(t)).expenses[0]?.note).toBe('Breakfast');
});

test('[YOU-TRANSFER] library only is additive and idempotent and never replaces an active trip, settings or local edits', async () => {
  await source();
  const file = await exportAll(true);
  file.settings.theme = 'dark';
  freshStore();
  const here = trip({ route: route({ hash: 'here' }, 45) });
  await saveTrip(here);
  await saveTour(here, 'At home', null);
  const before = dumpStorage();
  expect((await importAll(file, true)).ok).toBe(true);
  const imported = (await listTours()).find((t) => t.name === 'Over the pass')!;
  await renameTour(imported, 'Renamed');
  expect((await importAll(file, true)).ok).toBe(true);
  expect((await listTours()).map((t) => t.name).sort()).toEqual(['At home', 'Renamed']);
  expect(await listSavedRoutes()).toHaveLength(1);
  expect(await listVariants()).toHaveLength(1);
  expect(await readTrip()).toEqual(here);
  expect(await readJournal(here)).toEqual([]);
  expect(dumpStorage()).toBe(before);
});

test('[YOU-TRANSFER] a damaged library cannot partially replace other sections or smuggle in an external photo', async () => {
  await source();
  const file = await exportAll(true);
  file.settings.theme = 'dark';
  freshStore();
  const here = trip();
  await saveTrip(here);
  const before = dumpStorage();
  const library = file.library!;
  for (const bad of [
    { ...library, v: 2 }, { ...library, tracks: [] }, { ...library, routes: [null] },
    { ...library, tours: [...library.tours, ...library.tours] },
    { ...library, tours: [{ ...library.tours[0], journal: [{ ...day, photos: ['https://example.org/a.jpg'] }] }] },
    { ...library, variants: [{ ...library.variants[0], stages: [null] }] },
    { ...library, tracks: [{ ...library.tracks[0], points: library.tracks[0]!.points.slice(1) }] },
  ]) {
    expect((await importAll({ ...file, library: bad })).ok).toBe(false);
    expect(await listTours()).toEqual([]);
    expect(await readTrip()).toEqual(here);
    expect(dumpStorage()).toBe(before);
  }
  expect((await importAll(await exportAll(), true)).ok).toBe(false);
});

test('[YOU-TRANSFER] restoring another active copy on the same line leaves the saved journal intact', async () => {
  const t = await source();
  const file = await exportAll();
  const other = { ...day, title: 'From another phone', photos: [] };
  expect((await importAll({ ...file, trip: { ...file.trip, journal: [other] } })).ok).toBe(true);
  expect(await readJournal(t)).toEqual([other]);
  expect((await exportAll(true)).library!.tours[0]!.journal).toEqual([day]);
});

test('[YOU-TRANSFER] a local edit under the same saved id survives full transfer and further edits', async () => {
  const t = await source();
  const file = await exportAll(true);
  const local = { ...day, title: 'Local note' };
  await writeDay(t, day, local);
  expect((await importAll(file)).ok).toBe(true);
  await writeDay(t, day, null);
  const result = await exportAll(true);
  expect(result.library!.tours).toHaveLength(1);
  expect(result.library!.tours[0]!.journal).toEqual([local]);
});

test('[YOU-TRANSFER] adding a library over an identical active plan cannot overwrite either journey on a later switch or transfer', async () => {
  const t = await source();
  const from = await exportAll(true);
  freshStore();
  await saveTrip(t);
  const local = { ...day, title: 'Local note', photos: [] };
  await writeDay(t, null, local);
  expect((await importAll(from, true)).ok).toBe(true);
  const saved = (await listTours())[0]!;
  expect(await readJournal(t)).toEqual([local]);
  await openTour(saved, t, null, '2027-07-14');
  const file = await exportAll(true);
  const original = file.library!.tours.find((row) => row.id === saved.id)!;
  expect(original.journal).toEqual([day]);
  expect(original.packing?.checklist?.extra[0]?.name).toBe('Passports');
  expect(original.budget?.expenses[0]?.amount).toBe(970);
  expect(file.library!.tours.find((row) => row.id !== saved.id)?.journal).toEqual([local]);
  freshStore();
  expect((await importAll(file)).ok).toBe(true);
  expect((await importAll(file, true)).ok).toBe(true);
  expect(await listTours()).toHaveLength(2);
  const copy = (await listTours()).find((v) => v.id === saved.id)!;
  await openTour(copy, await readTrip(), null, t.departureDate);
  expect(await readJournal(t)).toEqual([day]);
});

test('[YOU-TRANSFER] a missing track fails the requested transfer without blocking the standard export', async () => {
  const t = await source();
  await (await openDb()).delete('meta', 'tour-track:' + t.route.hash);
  await expect(exportAll(true)).rejects.toThrow();
  expect((await exportAll()).trip?.route.hash).toBe(t.route.hash);
});

test('[YOU-TRANSFER] a fresh restore keeps the link to the saved journal, never to an unrelated local entry with the same id', async () => {
  const t = await source();
  const file = await exportAll(true);
  freshStore();
  expect((await importAll(file)).ok).toBe(true);
  const edited = { ...day, title: 'The other side' };
  await writeDay(t, day, edited);
  expect((await exportAll(true)).library?.tours[0]?.journal).toEqual([edited]);

  freshStore();
  const local = { ...t, departureDate: '2027-01-03' };
  await saveTrip(local);
  const here = await saveTour(local, 'Another journey', null);
  file.library!.tours[0]!.id = here.id;
  delete file.trip!.journal;
  expect((await importAll(file)).ok).toBe(true);
  await writeDay(t, null, edited);
  expect((await exportAll(true)).library?.tours[0]?.journal).toBeUndefined();
});

test('[YOU-TRANSFER] a storage conflict midway through a restore rolls back the library and settings', async () => {
  await source();
  const file = await exportAll(true);
  file.settings.theme = 'dark';
  freshStore();
  const local = trip({ route: route({ hash: 'here' }, 45) });
  await saveTrip(local);
  const db = await openDb();
  await db.put('meta', [day], 'tour-journal:' + file.library!.tours[0]!.id);
  const before = dumpStorage();
  const keys = await db.getAllKeys('meta');
  expect((await importAll(file)).ok).toBe(false);
  expect(await db.getAllKeys('meta')).toEqual(keys);
  expect(await readTrip()).toEqual(local);
  expect(dumpStorage()).toBe(before);
});
