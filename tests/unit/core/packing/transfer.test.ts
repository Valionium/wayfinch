import { expect, test } from 'vitest';
import { flatRoute, testTrip } from '../../../fixtures/build.ts';
import { kitNamesDE } from '../../../../src/core/wording/de-kit.ts';
import { packingCatalogue, packingSetup } from '../../../../src/core/packing/engine.js';
import { tripStamp, kitCalendar, tripKitSummary } from '../../../../src/core/packing/transfer.ts';
import type { LoadSummaryFull, Trip } from '../../../../src/core/types.ts';

const route = flatRoute(80, { stageEnds: [40] });
const trip = testTrip({ route, departureDate: '2026-07-01', journey: { id: 'my-trip', days: [
  { id: 'a', ride: false, night: { kind: 'private', name: 'Private name', note: 'Reservation number', contact: { phone: 'secret' } } },
  { id: 'b', ride: true }, { id: 'c', ride: true },
] } });
test('[TRIP-KIT] a copy belongs to one journey, its stages, overnight choices and bicycle', () => {
  const saved = { app: 'load-check', kind: 'load-summary', v: 1, bikeId: null, nights: 2,
    routeHash: trip.route.hash, departureDate: trip.departureDate,
    packing: { v: 2, stamp: tripStamp(trip), revision: 'a'.repeat(64) } } as LoadSummaryFull;
  expect(tripKitSummary(trip, saved, null)).toBe(saved);
  const variants: Trip[] = [
    { ...trip, journey: { ...trip.journey!, id: 'second' } },
    { ...trip, route: { ...route, hash: 'another' } },
    { ...trip, route: { ...route, stages: route.stages.map(s => ({ ...s, endKm: s.endKm + 2 })) } },
    { ...trip, departureDate: '2026-07-02' },
    { ...trip, journey: { ...trip.journey!, days: trip.journey!.days!.map(d => d.night ? { ...d, night: { kind: 'camping' } } : d) } },
  ];
  for (const other of variants) expect(tripKitSummary(other, saved, null)).toBeNull();
  expect(tripKitSummary(trip, saved, 'other-bike')).toBeNull();
  expect(tripKitSummary(trip, { ...saved, routeHash: 'another' }, null)).toBeNull();
  expect(tripKitSummary(trip, { ...saved, departureDate: null }, null)).toBeNull();
  expect(tripKitSummary(trip, { ...saved, packing: { ...saved.packing!, v: 3 } }, null)).toBeNull();
});

test('[TRIP-KIT] a change to a private note does not change the proposal or enter the transfer', () => {
  const other = structuredClone(trip);
  other.journey!.days![0]!.night!.note = 'Other note';
  expect(tripStamp(other)).toBe(tripStamp(trip));
  const calendar = kitCalendar(trip);
  expect(calendar.start).toBe('2026-06-30');
  expect(calendar.days.map(d => d.ride)).toEqual([false, true, true]);
  expect(calendar.stages).toHaveLength(2);
  expect(JSON.stringify([calendar, tripStamp(trip)])).not.toMatch(/Private name|Reservation number|secret/);
});

test('[TRIP-KIT] older setup records recover the chosen default, only for this bike and only with bags', () => {
  const setups = [{ id: 'a', bikeProfile: { id: 'road' }, count: 2 },
    { id: 'b', bikeProfile: { id: 'road' }, count: 1, kind: 'general', updated: '2026-03-01' },
    { id: 'c', bikeProfile: { id: 'tour' }, count: 0, kind: 'general' }];
  const marks = { app: 'load-check', kind: 'setup-marks', v: 1, marks: { a: { kind: 'general', isDefault: true } } };
  const bags = (s: { count: number }) => s.count > 0;
  expect(packingSetup(setups, 'road', bags, marks)).toBe(setups[0]);
  expect(packingSetup(setups, 'road', bags, { ...marks, v: 2 })).toBe(setups[1]);
  expect(packingSetup(setups, 'tour', bags, marks)).toBeNull();
  expect(packingSetup(setups, 'tour')).toBe(setups[2]);
  expect(packingSetup(setups, null)).toBeNull();
});

test('[TRIP-KIT] every built-in item can be named individually in a German overflow', () => {
  expect(Object.keys(kitNamesDE).sort()).toEqual(packingCatalogue().map(k => k.id).sort());
});
