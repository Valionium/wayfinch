import { beforeEach, expect, test } from 'vitest';
import { routeHash } from '../../../src/core/route/hash.ts';
import { calendarOf, journeyOf, withJourney, type Journey } from '../../../src/core/route/journey.ts';
import { exportAll, fileProblem, importAll } from '../../../src/store/export.ts';
import { readTrip, replaceRoute, saveTrip } from '../../../src/store/trip.ts';
import { listTours, openTour, saveTour, tourPeriod } from '../../../src/store/trip-library.ts';
import { applyPlan, listVariants, saveVariant } from '../../../src/store/variants.ts';
import { readBudget } from '../../../src/store/trip-budget.ts';
import { readChecklist } from '../../../src/store/packing-list.ts';
import { readJournal } from '../../../src/store/journal.ts';
import { acceptRoute } from '../../../src/ui/trip/route-edits.ts';
import { readInputs } from '../../../src/store/inputs.ts';
import { openDb } from '../../../src/store/db.ts';
import { settleStops } from '../../../src/data/day-stops.ts';
import { acceptReplan, previewReplan } from '../../../src/data/replan.ts';
import { describeImport } from '../../../src/ui/you/services.ts';
import { testTrip, flatRoute, pointAtKm } from '../../fixtures/build.ts';
import { placeAt } from '../../fixtures/places.ts';
import { anotherWindow, freshStore } from './helpers.ts';

const now = new Date('2026-10-16T08:00:00Z');
const draft: Journey = { startDate: '2026-10-15', days: [
  { id: 'rail', ride: false, arriveBy: 'train', night: { kind: 'in-transit' } },
  { id: 'a', ride: true, night: { kind: 'accommodation', placeId: 'inn', by: 'rider', status: 'booked' } },
  { id: 'pause', ride: false, night: { kind: 'accommodation', placeId: 'inn', by: 'auto', status: 'suggested' } },
  { id: 'b', ride: true, night: { by: 'rider', placeId: null } },
  { id: 'c', ride: true, returnBy: 'bus' },
] };
async function base() {
  const route = flatRoute(240, { stageEnds: [80, 160] });
  route.hash = await routeHash(route.points);
  return testTrip({ route });
}
const sample = async () => withJourney(await base(), draft, 'journey-1');
beforeEach(() => freshStore());

test('[TRIP-CALENDAR-STORE] active, library and variant calendars survive offline export, import and reopening', async () => {
  const trip = await sample();
  await saveTrip(trip);
  expect((await readTrip())?.departureDate).toBe('2026-10-16');
  expect(journeyOf((await readTrip())!)).toEqual(draft);
  const tour = await saveTour(trip, 'Train and ride', null);
  expect(tourPeriod(tour, '2026-10-15')).toBe('current');
  expect(tourPeriod(tour, '2026-10-19')).toBe('current');
  expect(tourPeriod(tour, '2026-10-20')).toBe('past');
  await saveVariant(trip, 'With a rest');
  const file = JSON.parse(JSON.stringify(await exportAll(true)));
  expect(file.v).toBe(2);
  expect(file.trip.journey).toEqual({ id: 'journey-1', days: draft.days });
  expect(file.library.tours[0].plan.journey).toEqual(file.trip.journey);
  expect(file.library.variants[0].journey).toEqual(file.trip.journey);
  freshStore();
  expect((await describeImport(JSON.stringify(file))).ok).toBe(true);
  expect((await importAll(file)).ok).toBe(true);
  expect(journeyOf((await readTrip())!)).toEqual(draft);
  expect((await listVariants())[0]?.journey).toEqual(trip.journey);
  const restored = (await listTours())[0]!;
  await openTour(restored, await readTrip(), null, trip.departureDate);
  expect((await readTrip())!.journey).toEqual(trip.journey);
  expect((await exportAll(true)).trip?.journey).toEqual(trip.journey);
});

test('[TRIP-CALENDAR-STORE] restoring a different calendar with the same timestamp invalidates old tabs', async () => {
  const trip = await sample();
  await saveTrip(trip);
  const old = await anotherWindow();
  const stale = (await old.trip.readTrip())!;
  const file = await exportAll();
  file.trip!.journey!.days![0]!.arriveBy = 'car';
  expect((await importAll(file)).ok).toBe(true);
  await expect(old.trip.saveTrip(stale)).rejects.toThrow();
  expect((await readTrip())!.journey!.days![0]!.arriveBy).toBe('car');
});

test('[TRIP-CALENDAR-STORE] legacy backups stay v1, a calendar in the library alone still needs the new reader', async () => {
  const legacy = await base();
  await saveTrip(legacy);
  const file = await exportAll();
  expect(file.v).toBe(1);
  expect(file.trip).not.toHaveProperty('journey');
  freshStore();
  expect((await importAll(file)).ok).toBe(true);
  expect(await readTrip()).toEqual(legacy);
  await saveVariant(await sample(), 'Alternative');
  expect((await exportAll()).v).toBe(1);
  expect((await exportAll(true)).v).toBe(2);
  expect(fileProblem({ ...file, v: 2 })).not.toBeNull();
});

test('[TRIP-CALENDAR-STORE] reject malformed calendars before writing anything, also in saved and comparison plans', async () => {
  const trip = await sample();
  await saveTrip(trip);
  await saveTour(trip, 'Mine', null);
  await saveVariant(trip, 'Named');
  const before = await exportAll(true);
  for (const corrupt of [
    { id: '', days: draft.days }, { id: 'x', days: [] }, { id: 'x', days: [{ id: 'only', ride: true }] },
    ...[{ id: 'a' }, { ride: 1 }, { arriveBy: 'plane' }, { night: { status: 'unknown' } },
      { night: { placeId: 7 } }, { night: { kind: 'van' } }, { night: { by: 'guest' } }].map(patch =>
      ({ id: 'x', days: [{ ...draft.days[0], ...patch }, ...draft.days.slice(1)] })),
  ]) {
    const file = structuredClone(before);
    Object.assign(file.trip!, { journey: corrupt });
    expect((await importAll(file)).ok).toBe(false);
  }
  for (const part of ['tours', 'variants'] as const) {
    const file = structuredClone(before);
    const plan = part === 'tours' ? file.library!.tours[0]!.plan : file.library!.variants[0]!;
    Object.assign(plan, { journey: { id: 'bad', days: [] } });
    expect((await importAll(file)).ok).toBe(false);
  }
  expect((await importAll({ ...before, v: 1 })).ok).toBe(false);
  expect((await importAll({ ...before, v: 3 })).ok).toBe(false);
  expect(await exportAll(true)).toEqual(before);
});

test('[TRIP-CALENDAR-STORE] copy only the agreed fields, including nested choices', async () => {
  const trip = await sample();
  Object.assign(trip.journey!, { position: 'PRIVATE' });
  Object.assign(trip.journey!.days![1]!, { progress: 'PRIVATE' });
  Object.assign(trip.journey!.days![1]!.night!, { phone: 'PRIVATE' });
  await saveTrip(trip);
  await saveTour(trip, 'Plan', null);
  await saveVariant(trip, 'Plan');
  expect(JSON.stringify(await readTrip())).not.toContain('PRIVATE');
  expect(JSON.stringify(await exportAll(true))).not.toContain('PRIVATE');
});

test('[TRIP-CALENDAR-STORE] calendar-only changes from a second tab block stale writes and plan switches', async () => {
  const trip = await sample();
  await saveTrip(trip);
  const variant = await saveVariant(trip, 'First');
  const other = await anotherWindow();
  const copy = (await other.trip.readTrip())!;
  const changed = withJourney(copy, { ...draft, days: draft.days.map(d => d.id === 'rail' ? { ...d, arriveBy: 'car' } : d) });
  await other.trip.saveTrip(changed);
  await expect(saveTrip(trip)).rejects.toThrow();
  await expect(applyPlan(trip, variant, null)).rejects.toThrow();
  await expect(saveTour(trip, 'Stale', null)).rejects.toThrow();
  expect((await readTrip())!.journey).toEqual(changed.journey);
  await replaceRoute(flatRoute(45));
  expect((await readTrip())!.journey?.id).not.toBe(trip.journey!.id);
  expect((await readTrip())!.journey?.days).toBeUndefined();
});

test('[TRIP-CALENDAR-STORE] replan keeps day ids and a rest, refusal protects a booking, undo restores the exact calendar', async () => {
  const trip = await sample();
  await saveTrip(trip);
  const inputs = (await readInputs(now))!;
  const request = { day: 3, distanceKm: 30, extraDays: 1 };
  const proposal = await previewReplan(inputs, request);
  if (typeof proposal === 'string') throw Error(proposal);
  const calendar = calendarOf(journeyOf(proposal.trip));
  expect(calendar.days.map(d => d.stage)).toEqual([null, 1, null, 2, 3, 4]);
  expect(calendar.days.at(-1)?.returnBy).toBe('bus');
  expect(calendar.days.slice(0, 4).map(d => d.id)).toEqual(['rail', 'a', 'pause', 'b']);
  const undo = await acceptReplan(trip, proposal, null, now);
  const current = (await readTrip())!;
  expect(current.journey).toEqual(proposal.trip.journey);
  await applyPlan(current, undo, 3);
  expect((await readTrip())!.journey).toEqual(trip.journey);
  expect(await previewReplan(inputs, { day: 1, distanceKm: 30, extraDays: 0 })).toBe('stop');
});

test('[TRIP-CALENDAR-STORE] an imported route gets one private journey id, replacement gets another', async () => {
  const { route } = await base();
  const choice = { route, hadHeights: true };
  await acceptRoute(choice, null, () => now);
  const first = (await readTrip())!;
  expect(first.journey?.id).toBeTruthy();
  await acceptRoute(choice, first.route, () => now);
  expect((await readTrip())!.journey?.id).toBe(first.journey?.id);
  await acceptRoute({ route: flatRoute(25), hadHeights: true }, first.route, () => now);
  const second = (await readTrip())!;
  expect(second.journey?.id).toBeTruthy();
  expect(second.journey?.id).not.toBe(first.journey?.id);
  expect((await exportAll()).v).toBe(2);
});

test('[TRIP-CALENDAR-STORE] new dates make a new journey without copying bookings or changing the stored original', async () => {
  const trip = await sample();
  await saveTrip(trip);
  const tour = await saveTour(trip, 'Original', null);
  await openTour(tour, trip, null, '2027-01-01');
  const copy = (await readTrip())!;
  expect(copy.journey!.id).not.toBe(trip.journey!.id);
  expect(journeyOf(copy).startDate).toBe('2026-12-31');
  expect(copy.journey!.days![1]!.night).toMatchObject({ placeId: 'inn', status: 'planned' });
  expect((await listTours())[0]!.plan.journey!.days![1]!.night!.status).toBe('booked');
});

test('[TRIP-CALENDAR-STORE] unrelated journeys on the same line and date do not share stale detail editors', async () => {
  const trip = await sample();
  await saveTrip(trip);
  const stale = { ...trip, journey: { ...trip.journey!, id: 'another' } };
  await expect(readChecklist(stale)).rejects.toThrow();
  await expect(readBudget(stale)).rejects.toThrow();
  await expect(readJournal(stale)).rejects.toThrow();
  await expect(saveTrip(stale)).rejects.toThrow();
  expect((await readTrip())?.journey).toEqual(trip.journey);
});

test('[TRIP-CALENDAR-STORE] an automatic settle without places keeps the explicit ends and the saved nights', async () => {
  const route = flatRoute(240, { stageEnds: [78, 170] });
  const trip = withJourney(testTrip({ route }), draft, 'custom-ends');
  await saveTrip(trip);
  await settleStops(now);
  const stored = (await readTrip())!;
  expect(stored.route.stages.map(s => s.endKm)).toEqual([78, 170, 240]);
  expect(stored.journey).toEqual(trip.journey);
});

test('[TRIP-CALENDAR-STORE] newly downloaded alternatives cannot move a booked night or a rider’s no-stop end', async () => {
  const route = flatRoute(240, { stageEnds: [78, 170] });
  const trip = withJourney(testTrip({ route }), draft, 'custom-ends');
  await saveTrip(trip);
  const db = await openDb();
  for (const km of [81, 159]) {
    const p = pointAtKm(km);
    const place = placeAt('campsite', p.lat, p.lon, { id: 'other-' + km, name: 'Other' });
    await db.put('places', place);
    await db.add('matches', { placeId: place.id, km, offRouteM: 0 });
  }
  expect((await readInputs(now))!.matches).toHaveLength(2);
  await settleStops(now);
  const stored = (await readTrip())!;
  expect(stored.route.stages.map(s => s.endKm)).toEqual([78, 170, 240]);
  expect(stored.journey).toEqual(trip.journey);
});
