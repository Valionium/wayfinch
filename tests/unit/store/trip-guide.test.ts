// @vitest-environment jsdom
import { expect, test } from 'vitest';
import { testTrip } from '../../fixtures/build.ts';
import { guideFor, saveGuide } from '../../../src/store/trip-guide.ts';

test('[TRIP-GUIDE] follow a journey across reloads, do not mistake Later for a check, isolate changes and newer tabs', () => {
  const trip = testTrip({ journey: { id: 'rail' } });
  const a = guideFor(trip, 'road');
  expect(a.last).toBeUndefined();
  expect(saveGuide(a, 'bags', 'getready')).toBe(true);
  expect(saveGuide(a, 'go')).toBe(false);
  const b = guideFor(trip, 'road');
  expect(b.last).toBe('bags');
  expect(b.marks.getready).toBe('later');
  expect(saveGuide(b, 'bike', undefined, 'bags')).toBe(true);
  expect(guideFor({ ...trip, journey: { id: 'other' } }, 'road').last).toBeUndefined();
  expect(guideFor(trip, 'road').marks.bags).toBe('checked');
  expect(guideFor(trip, 'new').marks.bags).toBe('review');
  expect(guideFor({ ...trip, departureDate: '2027-01-03' }, 'road').marks.bags).toBe('review');
  expect(guideFor(trip, 'new').marks.getready).toBe('later');
  localStorage.clear();
});

test('[TRIP-GUIDE] a route edit is local to its tab and leaving for the standalone planner keeps reviewed steps', () => {
  const trip = testTrip({ journey: { id: 'tab' } });
  const guide = () => guideFor(trip, 'road');
  expect(saveGuide(guide(), 'route', undefined, 'bike')).toBe(true);
  expect(guide().last).toBe('route');
  sessionStorage.clear();
  expect(guide().last).toBeUndefined();
  expect(saveGuide(guide(), 'bags')).toBe(true);
  expect(saveGuide(guide(), undefined)).toBe(true);
  expect(guide().last).toBeUndefined();
  expect(guide().marks.bike).toBe('checked');
  localStorage.clear();
});

test('[TRIP-GUIDE] a new forecast asks for a gear review without resetting a reviewed bike', () => {
  const trip = testTrip({ journey: { id: 'weather' } });
  const first = () => guideFor(trip, 'road', 'current', 123);
  expect(saveGuide(first(), 'bike', undefined, 'bags')).toBe(true);
  expect(saveGuide(first(), 'go', undefined, 'bike')).toBe(true);
  const changed = guideFor(trip, 'road', 'current', 456);
  expect(changed.marks).toMatchObject({ bags: 'review', bike: 'checked' });
  expect(changed.last).toBe('go');
  localStorage.clear();
});

test('[TRIP-GUIDE] resume unfinished route edits until the departure changes', () => {
  const trip = testTrip({ journey: { id: 'moved' }, departureDate: '2027-01-02' });
  expect(saveGuide(guideFor(trip, 'road'), 'route')).toBe(true);
  expect(guideFor(trip, 'road').last).toBe('route');
  expect(guideFor({ ...trip, departureDate: '2027-01-03' }, 'road').last).toBeUndefined();
  localStorage.clear();
});
