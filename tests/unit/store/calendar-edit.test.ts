import { beforeEach, expect, test } from 'vitest';
import { arriveEarlier, journeyOf, stayLonger, withJourney } from '../../../src/core/route/journey.ts';
import { changeRides, prepareCalendar, returnLater } from '../../../src/core/route/calendar-edit.ts';
import { travel } from '../../../src/core/route/travel.ts';
import { readTrip, saveTrip } from '../../../src/store/trip.ts';
import { applyPlan, applyReplan } from '../../../src/store/variants.ts';
import { readLocalSettings } from '../../../src/store/settings-local.ts';
import { testTrip, flatRoute } from '../../fixtures/build.ts';
import { freshStore } from './helpers.ts';
import { settleStops } from '../../../src/data/day-stops.ts';

const route = flatRoute(240, { stageEnds: [78, 170] });
const trip = testTrip({ route, departureDate: '2027-06-05', stops: { routeId: route.id, basis: [78, 170], days: [
  { by: 'rider', name: 'Inn', placeId: 'inn', town: null, km: 78 },
  { by: 'rider', name: null, placeId: null, town: null, km: 170 },
] } });
const original = journeyOf(trip);
beforeEach(() => freshStore());

test('[TRIP-CALENDAR-EDIT] preview has no side effects, keeps the two choices, commits atomically and can be undone', async () => {
  await saveTrip(trip);
  const draft = returnLater(stayLonger(arriveEarlier(original, 'prev', 'train'), 'stage-1', 'rest'), 'home');
  const preview = prepareCalendar(trip, draft, 'test');
  expect(travel(preview.trip).end).toBe('2027-06-09');
  expect(preview.trip.route.stages.map(s => s.endKm)).toEqual([78, 170, 240]);
  expect(preview.trip.stops).toEqual(trip.stops);
  expect(preview.review).toContain('stage-2');
  expect((await readTrip())!.journey).toBeUndefined();
  const undo = await applyReplan(trip, preview.trip, readLocalSettings().settings.nights);
  const active = (await readTrip())!;
  expect(journeyOf(active)).toEqual(draft);
  expect(active.stops).toEqual(trip.stops);
  await applyPlan(active, undo, 2);
  expect(journeyOf((await readTrip())!)).toEqual(original);
});

test('[TRIP-CALENDAR-EDIT] a moved booking needs review and stays confirmed only on its old date', () => {
  const draft = structuredClone(original);
  draft.days[0]!.night!.status = 'booked';
  const booked = withJourney(trip, draft, 'original');
  const after = prepareCalendar(booked, { ...draft, startDate: '2027-06-06' }, 'other');
  expect(after.review).toContain('stage-1');
  expect(after.trip.journey!.days![0]!.night!.status).toBe('planned');
  expect(booked.journey!.days![0]!.night!.status).toBe('booked');
  expect(after.trip.journey!.id).toBe('original');
});

test('[TRIP-CALENDAR-EDIT] extra riding days keep the home transfer, fixed destinations and the travel day limit', () => {
  const start = returnLater(arriveEarlier(original, 'prev', 'train'), 'home');
  const more = changeRides(start, 5);
  expect(more.days.at(-1)).toEqual(start.days.at(-1));
  expect(prepareCalendar(trip, more, 'resize').trip.route.stages.map(s => s.endKm)).toContain(78);
  expect(changeRides(more, 1).days.map(d => d.ride)).toEqual([false, true, false]);
  expect(() => changeRides(more, 30)).toThrow();
  expect(() => changeRides(more, 0)).toThrow();
});

test('[TRIP-CALENDAR-EDIT] changing the number of rides never transfers a confirmed final night to a new date', () => {
  const draft = returnLater(original, 'home');
  draft.days[2]!.night = { kind: 'accommodation', status: 'booked' };
  const booked = withJourney(trip, draft, 'final');
  for (const rides of [2, 4]) {
    const changed = changeRides(draft, rides);
    const snapshot = structuredClone(changed);
    const preview = prepareCalendar(booked, changed, 'preview');
    expect(preview.review).toContain('stage-3');
    expect(preview.trip.journey!.days!.at(-2)!.night).toMatchObject({ kind: 'accommodation', status: 'planned' });
    expect(changed).toEqual(snapshot);
  }
  expect(draft.days[2]!.night!.status).toBe('booked');
});

test('[TRIP-CALENDAR-EDIT] moving an arrival to the previous evening keeps a single transfer and previews leave the draft alone', () => {
  const combined = structuredClone(original);
  combined.days[0]!.arriveBy = 'ferry';
  const early = arriveEarlier(combined, 'early', 'ferry');
  expect(early.days.map(d => d.arriveBy).filter(Boolean)).toEqual(['ferry']);
  expect(combined.days[0]!.arriveBy).toBe('ferry');
  const more = changeRides(original, 7);
  const snapshot = structuredClone(more);
  prepareCalendar(trip, more, 'preview');
  expect(more).toEqual(snapshot);
});

test('[TRIP-CALENDAR-EDIT] a manual stop and its undo update the right night and leave other stage ends alone', async () => {
  const { trip: saved } = prepareCalendar(trip, stayLonger(original, 'stage-1', 'rest'), 'choices');
  await saveTrip(saved);
  const now = new Date('2027-06-05T09:00:00Z');
  await settleStops(now, { day: 2, to: { placeId: 'other', name: 'New', town: null, km: 173, offRouteM: 0, kind: 'campsite' } });
  const changed = (await readTrip())!;
  expect(changed.route.stages.map(s => s.endKm)).toEqual([78, 173, 240]);
  expect(journeyOf(changed).days[2]!.night?.placeId).toBe('other');
  expect(journeyOf(changed).days[1]).toEqual(journeyOf(saved).days[1]);
  await settleStops(now, { restore: saved.stops! });
  const restored = (await readTrip())!;
  expect(restored.stops).toEqual(saved.stops);
  expect(journeyOf(restored)).toEqual(journeyOf(saved));
});
