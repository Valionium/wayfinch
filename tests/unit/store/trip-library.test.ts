import { beforeEach, expect, test, vi } from 'vitest';
import { buildRoute } from '../../../src/core/route/profile.ts';
import { deleteCopilotData, exportAll } from '../../../src/store/export.ts';
import { openDb } from '../../../src/store/db.ts';
import { removeTrip } from '../../../src/store/remove-trip.ts';
import { readSettings, writeSettings } from '../../../src/store/settings.ts';
import { readTrip, saveTrip } from '../../../src/store/trip.ts';
import { finishTour, forgetTour, listTours, openTour, readRecap, renameTour, saveTour, SectionConflictError, tourPeriod } from '../../../src/store/trip-library.ts';
import { testTrip, flatRoute } from '../../fixtures/build.ts';
import { freshStore } from './helpers.ts';
import { readJournal, writeDay } from '../../../src/store/journal.ts';
import { editBudget } from '../../../src/store/trip-budget.ts';
import { previousRide } from '../../../src/store/finch.ts';

const may = testTrip({ departureDate: '2026-05-30', pace: 'steady', stops: {
  routeId: 'test-route', basis: [78, 150, 222],
  days: [78, 150, 222].map((km) => ({ by: 'rider', name: 'Inn', placeId: String(km), town: null, km })),
} });
may.route.gpxStops = [{ lat: 49, lon: 8.4, name: 'Meet us here' }];
const autumn = { ...may, departureDate: '2026-09-10', startTime: '07:00' };
const other = testTrip({ route: { ...flatRoute(56), id: 'other', source: 'gpx' }, departureDate: null });

beforeEach(async () => {
  freshStore();
  await saveTrip(may);
  await readSettings();
  await writeSettings({ nights: 3 });
});

const log = { date: '2026-05-30', km: 61.2, up: 820, title: 'The pass', note: 'Private', photos: [] };
test('[FINCH-HISTORY] use the last saved journal without activating a tour or returning private text', async () => {
  await writeDay(may, null, log);
  await finishTour(may, 3, await readRecap(may));
  await saveTrip(other);
  const active = await readTrip();
  expect(await previousRide('2026-05-30')).toBeNull();
  expect(await previousRide('2026-06-05')).toEqual({
    date: log.date, km: 61.2, up: 820, days: 1, average: 61.2, delta: -16.8,
  });
  expect(await readTrip()).toEqual(active);
  expect(await readJournal(other)).toEqual([]);
});

test('[TRIP-RECAP] finish updates the linked copy once, preserves its name, costs and journal and opens no other trip', async () => {
  const saved = await saveTour(may, 'Spring', 3);
  await writeDay(may, null, log);
  await editBudget(may, { type: 'add', currency: 'EUR', expense: { day: 1, amount: 1250, kind: 'food', note: '' } });
  const preview = await readRecap(may);
  expect(preview).toMatchObject({ km: 61.2, spent: 1250 });
  expect(JSON.stringify(preview)).not.toContain('Private');
  await finishTour(may, 3, preview);
  expect(await readTrip()).toBeNull();
  const tours = await listTours();
  expect(tours).toHaveLength(1);
  expect(tours[0]).toMatchObject({ id: saved.id, name: 'Spring' });
  await saveTrip(other);
  expect(await readRecap(tours[0]!)).toEqual(preview);
  expect((await readTrip())?.route.id).toBe(other.route.id);
  expect(await readJournal(other)).toEqual([]);
  await openTour(tours[0]!, other, null, may.departureDate);
  expect(await readJournal((await readTrip())!)).toEqual([log]);
});

test('[TRIP-RECAP] unreadable costs cannot silently disappear when finishing', async () => {
  const preview = await readRecap(may);
  const db = await openDb();
  const broken = { expenses: [{ amount: 1250 }] };
  await db.put('meta', broken, 'route:budget');
  await expect(finishTour(may, 3, preview)).rejects.toThrow();
  expect((await readTrip())?.route.id).toBe(may.route.id);
  expect(await db.get('meta', 'route:budget')).toEqual(broken);
  expect(await listTours()).toEqual([]);
});

test('[TRIP-RECAP] a changed entry, plan, or a failed archive cannot clear the current ride', async () => {
  const empty = await readRecap(may);
  await writeDay(may, null, log);
  await expect(finishTour(may, 3, empty)).rejects.toThrow();
  const current = await readRecap(may);
  await expect(finishTour(autumn, 3, current)).rejects.toThrow();
  await expect(finishTour(may, 2, current)).rejects.toThrow();
  expect(await listTours()).toEqual([]);
  expect(await readJournal(may)).toEqual([log]);
  const fail = vi.spyOn(IDBObjectStore.prototype, 'delete').mockImplementationOnce(() => { throw Error('abort'); });
  try { await expect(finishTour(may, 3, current)).rejects.toThrow(); } finally { fail.mockRestore(); }
  expect(await listTours()).toEqual([]);
  expect(await readJournal(may)).toEqual([log]);
  await finishTour(may, 3, current);
  await expect(finishTour(may, 3, current)).rejects.toThrow();
  expect(await listTours()).toHaveLength(1);
});

test('[TRIP-LIBRARY] a different section break must never attach a new plan to an existing track', async () => {
  const points = [49, 49.05, 50, 50.05].map((lat) => ({ lat, lon: 8, ele: 100 }));
  const whole = testTrip({ route: await buildRoute(points, 'Continuous', 'gpx') });
  const split = testTrip({ route: await buildRoute(points.map((p, i) => i === 2 ? { ...p, break: true } : p), 'Split', 'gpx') });
  expect(whole.route.hash).toBe(split.route.hash);
  expect(whole.route.lengthKm).toBeGreaterThan(split.route.lengthKm);
  await saveTrip(whole);
  const first = await saveTour(whole, 'Continuous', null);
  await saveTrip(split);
  await expect(saveTour(split, 'Split', null)).rejects.toBeInstanceOf(SectionConflictError);
  expect(await listTours()).toEqual([first]);
  expect((await readTrip())?.route.lengthKm).toBe(split.route.lengthKm);
});

test('[TRIP-LIBRARY] repeat journeys on one track stay distinct and are grouped by their last planned day', async () => {
  const spring = await saveTour(may, '  Spring  ', 3);
  expect(spring.name).toBe('Spring');
  expect(tourPeriod(spring, '2026-05-29')).toBe('upcoming');
  expect(tourPeriod(spring, '2026-06-02')).toBe('current');
  expect(tourPeriod(spring, '2026-06-03')).toBe('past');
  expect(await saveTour(may, 'Spring', 3)).toEqual(spring);
  await saveTrip(autumn);
  const fall = await saveTour(autumn, 'Autumn', 3);
  expect(fall.id).not.toBe(spring.id);
  const db = await openDb();
  const tracks = async () => (await db.getAllKeys('meta')).filter((k) => String(k).startsWith('tour-track:'));
  expect(await tracks()).toHaveLength(1);
  expect(await listTours()).toHaveLength(2);
  await forgetTour(spring);
  expect(await tracks()).toHaveLength(1);
  await forgetTour(fall);
  expect(await tracks()).toHaveLength(0);
  expect(await readTrip()).toEqual(autumn);
});

test('[TRIP-LIBRARY] reopen with a new date offline, keep both original plans, reset progress and restore each set of nights', async () => {
  const spring = await saveTour(may, 'Spring', 3);
  await saveTrip(other);
  const db = await openDb();
  await db.put('waterLeft', { litres: 1 }, 'current');
  await db.put('meta', [42], 'route:savedKm');
  localStorage.setItem('copilot:tripPrep:v1', 'old');
  await openTour(spring, other, null, '2027-05-30');
  expect(await readTrip()).toEqual({ ...may, departureDate: '2027-05-30' });
  expect((await readSettings()).nights).toBe(3);
  expect(await db.get('meta', 'route:savedKm')).toBeUndefined();
  expect(await db.count('waterLeft')).toBe(0);
  expect(localStorage.getItem('copilot:tripPrep:v1')).toBeNull();
  const all = await listTours();
  expect(all).toContainEqual(spring);
  const back = all.find((v) => v.id !== spring.id)!;
  expect(tourPeriod(back, '2026-06-02')).toBe('undated');
  await openTour(back, await readTrip(), 3, null);
  expect(await readTrip()).toEqual(other);
  expect((await readSettings()).nights).toBeNull();
  expect(await listTours()).toHaveLength(3);
});

test('[TRIP-LIBRARY] removed active trips can be reopened, while deleted library entries and stale tabs cannot replace the trip', async () => {
  const spring = await saveTour(may, 'Spring', 3);
  await saveTrip(autumn);
  await expect(openTour(spring, may, 3, null)).rejects.toThrow();
  await expect(saveTour(may, 'Old view', 3)).rejects.toThrow();
  await expect(openTour(spring, autumn, null, null)).rejects.toThrow();
  expect(await readTrip()).toEqual(autumn);
  await removeTrip(autumn.route);
  await openTour(spring, null, null, may.departureDate);
  expect(await readTrip()).toEqual(may);
  await forgetTour(spring);
  await expect(openTour(spring, may, 3, '2027-02-01')).rejects.toThrow();
  expect(await listTours()).toEqual([]);
  expect(await readTrip()).toEqual(may);
});

test('[TRIP-LIBRARY] a storage refusal leaves the active ride, its preparation and the saved list intact', async () => {
  const spring = await saveTour(may, 'Spring', 3);
  await saveTrip(other);
  const db = await openDb();
  await db.put('meta', [42], 'route:savedKm');
  const write = vi.spyOn(localStorage, 'setItem').mockImplementation(() => { throw new Error('full'); });
  try { await expect(openTour(spring, other, null, null)).rejects.toThrow(); } finally { write.mockRestore(); }
  expect(await readTrip()).toEqual(other);
  expect(await db.get('meta', 'route:savedKm')).toEqual([42]);
  expect(await listTours()).toEqual([spring]);
  expect((await readSettings()).nights).toBeNull();
});

test('[TRIP-LIBRARY] rename a previous journey without opening it and refuse an outdated delete confirmation', async () => {
  const spring = await saveTour(may, 'Spring', 3);
  await saveTrip(other);
  await renameTour(spring, '  First journey  ');
  expect(await listTours()).toEqual([{ ...spring, name: 'First journey' }]);
  await expect(forgetTour(spring)).rejects.toThrow();
  await expect(openTour(spring, other, null, null)).rejects.toThrow();
  expect(await readTrip()).toEqual(other);
});

test('[TRIP-LIBRARY] choosing another date keeps the inn without claiming it is closed on the new night', async () => {
  const dated = structuredClone(may);
  dated.stops!.days[0]!.closed = true;
  await saveTrip(dated);
  const saved = await saveTour(dated, 'Spring', 3);
  await openTour(saved, dated, 3, '2027-05-30');
  expect((await readTrip())!.stops).toEqual(may.stops);
  expect((await listTours())[0]!.plan.stops!.days[0]!.closed).toBe(true);
});

test('[TRIP-LIBRARY] the list stays local, survives a missing track and disappears with all app data', async () => {
  const spring = await saveTour(may, 'Private journey', 3);
  expect(JSON.stringify(await exportAll())).not.toContain('Private journey');
  const db = await openDb();
  await db.delete('meta', 'tour-track:' + may.route.hash);
  await expect(openTour(spring, may, 3, null)).rejects.toThrow();
  expect(await readTrip()).toEqual(may);
  await deleteCopilotData();
  await expect(saveTour(may, 'Stale', 3)).rejects.toThrow();
  expect(await listTours()).toEqual([]);
});
