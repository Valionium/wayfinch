import { beforeEach, expect, test } from 'vitest';
import { flatRoute, testTrip } from '../../fixtures/build.ts';
import { freshStore } from './helpers.ts';
import { journeyOf, stayLonger, withJourney, type Journey, type NightChoice } from '../../../src/core/route/journey.ts';
import { prepareCalendar } from '../../../src/core/route/calendar-edit.ts';
import { readTrip, saveTrip } from '../../../src/store/trip.ts';
import { applyPlan, applyReplan } from '../../../src/store/variants.ts';
import { readLocalSettings } from '../../../src/store/settings-local.ts';
import { exportAll, importAll } from '../../../src/store/export.ts';
import { settleStops } from '../../../src/data/day-stops.ts';
import { validJourney } from '../../../src/core/route/journey-record.ts';
import { proposalText } from '../../../src/store/proposal.ts';

const route = flatRoute(180, { stageEnds: [60, 120] });
const source = testTrip({ route, departureDate: '2027-06-02' });
const night: NightChoice = {
  status: 'booked', kind: 'accommodation', by: 'rider', placeId: 'n80',
  name: 'Mountain Inn', note: 'Side door', contact: { phone: '+493012345678', website: 'https://inn.example/' },
};
const days: Journey = { startDate: '2027-06-02', days: [{ id: 'a', ride: true, night }, { id: 'b', ride: true }, { id: 'c', ride: true }] };

beforeEach(freshStore);

test('[TRIP-NIGHT] choosing a bed is independent of explicitly ending the stage there', () => {
  const attached = prepareCalendar(source, days, 'visit');
  expect(attached.trip.route.stages.map(s => s.endKm)).toEqual([60, 120, 180]);
  expect(attached.trip.journey?.days?.[0]?.night).toEqual(night);
  const draft = structuredClone(days);
  draft.days[0]!.endHere = 65;
  const moved = prepareCalendar(source, draft, 'visit');
  expect(moved.trip.route.stages.map(s => s.endKm - s.startKm)).toEqual([65, 55, 60]);
  expect(moved.trip.stops?.days[0]).toMatchObject({ placeId: 'n80', by: 'rider', km: 65 });
  expect(moved.trip.journey?.days?.[0]).not.toHaveProperty('endHere');
  draft.days[0]!.endHere = 120;
  expect(() => prepareCalendar(source, draft, 'visit')).toThrow();
  expect(source.route.stages[0]!.endKm).toBe(60);
});

test('[TRIP-NIGHT] a changed boundary also flags the booked rest night and a fixed boundary stays put', () => {
  const rest = stayLonger(structuredClone(days), 'a', 'rest');
  rest.days[0]!.night = { ...night, status: 'planned' };
  rest.days[1]!.night = { ...night };
  const original = prepareCalendar(source, rest, 'visit').trip;
  const draft = structuredClone(rest);
  draft.days[0]!.endHere = 65;
  const moved = prepareCalendar(original, draft, 'visit');
  expect(moved.review).toContain('rest');
  expect(moved.trip.journey?.days?.[1]?.night).toMatchObject({ name: night.name, status: 'planned', bookedFor: '2027-06-03' });
  expect(original.journey?.days?.[1]?.night?.status).toBe('booked');
  const fixed = { ...original, stops: { ...original.stops!, fixedThrough: 1 } };
  expect(() => prepareCalendar(fixed, draft, 'visit')).toThrow('nightStop');
});

test('[TRIP-NIGHT] a confirmed stay survives missing places, a date change, private transfer and undo', async () => {
  const trip = withJourney(source, days, 'visit');
  await saveTrip(trip);
  await settleStops(new Date('2027-06-01T10:00:00Z'));
  const current = (await readTrip())!;
  expect(journeyOf(current).days[0]!.night).toEqual(night);
  const later = { ...days, startDate: '2027-06-04' };
  const proposal = prepareCalendar(current, later, 'draft');
  expect(proposal.review).toContain('a');
  const previous = await applyReplan(current, proposal.trip, readLocalSettings().settings.nights);
  const active = (await readTrip())!;
  expect(active.journey!.days![0]!.night).toEqual({ ...night, status: 'planned', bookedFor: '2027-06-02' });
  const longer = stayLonger(journeyOf(active), 'a', 'rest');
  expect(longer.days[1]!.night).toMatchObject({ name: night.name, contact: night.contact, status: 'suggested' });
  expect(longer.days[1]!.night).not.toHaveProperty('bookedFor');
  const file = await exportAll(true);
  await freshStore();
  expect((await importAll(file)).ok).toBe(true);
  const restored = (await readTrip())!;
  expect(restored.journey).toEqual(active.journey);
  await applyPlan(restored, previous, 2);
  expect((await readTrip())!.journey?.days?.[0]?.night).toEqual(night);
});

test('[TRIP-NIGHT] private contacts stay out of public proposals and malformed records are refused', () => {
  const trip = withJourney(source, days, 'visit');
  const text = proposalText(trip, 'Visit', '');
  for (const word of [night.name, night.note, night.contact!.phone, night.contact!.website]) expect(text).not.toContain(word);
  for (const invalid of [{ note: 'x'.repeat(301) }, { name: 10 }, { name: 'x'.repeat(161) }, { bookedFor: '2027-02-29' },
    { contact: { phone: '+49;1234' } }, { contact: { website: 'javascript:alert(1)' } }]) {
    const broken = structuredClone(trip);
    Object.assign(broken.journey!.days![0]!.night!, invalid);
    expect(validJourney(broken, 3)).toBe(false);
  }
});
