import { fc, test as property } from '@fast-check/vitest';
import { expect, test } from 'vitest';
import { addDaysIso } from '../../../../src/core/answers/time.ts';
import { arriveEarlier, calendarOf, changesFor, journeyOf, planJourney, previewJourney, stayLonger, type Journey, type JourneyDay } from '../../../../src/core/route/journey.ts';
import { planRidingStages, planStages, ridingDaysFor } from '../../../../src/core/route/stages.ts';
import { flatRoute, testTrip } from '../../../fixtures/build.ts';
import { assembleRoute } from '../../../../src/core/route/profile.ts';

const ride = (id: string): JourneyDay => ({ id, ride: true });
const train: JourneyDay = { id: 'rail', ride: false, arriveBy: 'train', night: { kind: 'accommodation' } };
const home: JourneyDay = { id: 'bus', ride: false, returnBy: 'bus' };
const rides = ['a', 'b', 'c', 'd'].map(ride);
const dates = (days: JourneyDay[], startDate: string | null = '2028-02-28'): Journey => ({ startDate, days });
const pace = { flatKph: 25, pace: 'sporting' as const };
const route = flatRoute(240);

test('[TRIP-CALENDAR] train on the first evening, four rides and a train home after riding', () => {
  const journey = dates([train, ...rides.slice(0, 3), { ...ride('d'), returnBy: 'train' }]);
  const { calendar, stages } = planJourney(route, journey, pace);
  expect(calendar.days.map(d => d.stage)).toEqual([null, 1, 2, 3, 4]);
  expect(calendar.rides.map(d => d.date)).toEqual(['2028-02-29', '2028-03-01', '2028-03-02', '2028-03-03']);
  expect(calendar.nights.map(n => n.afterStage)).toEqual([0, 1, 2, 3]);
  expect(calendar.nights[0]).toMatchObject({ dayId: 'rail', date: '2028-02-28', choice: { kind: 'accommodation' } });
  expect(calendar.days.at(-1)).toMatchObject({ returnBy: 'train', date: '2028-03-03' });
  expect(stages).toEqual(planStages(route, { ...pace, nights: 3 }));
  expect(stages.every(s => s.endKm > s.startKm)).toBe(true);
});

test('[TRIP-CALENDAR] the same totals with a night at the finish give different dates and overnight locations', () => {
  const c = calendarOf(dates([...rides, home]));
  expect(c.days.map(d => d.stage)).toEqual([1, 2, 3, 4, null]);
  expect(c.rides[0]!.date).toBe('2028-02-28');
  expect(c.rides.at(-1)!.date).toBe('2028-03-02');
  expect(c.nights.map(n => n.afterStage)).toEqual([1, 2, 3, 4]);
  expect(c.days.at(-1)!.date).toBe('2028-03-03');
});

test('[TRIP-CALENDAR] consecutive nights can share a stop without adding riding time or extending a booking', () => {
  const stay = { ...ride('b'), night: { kind: 'accommodation', placeId: 'hotel', status: 'booked' } } as const;
  const rest: JourneyDay = { id: 'rest', ride: false, night: { kind: 'accommodation', placeId: 'hotel', status: 'planned' } };
  const draft = dates([train, { ...ride('a'), night: { kind: 'camping' } }, stay, rest, ride('c'), ride('d')]);
  const { calendar, stages } = planJourney(route, draft, pace);
  expect(calendar.days.map(d => d.stage)).toEqual([null, 1, 2, null, 3, 4]);
  expect(calendar.nights.map(n => n.afterStage)).toEqual([0, 1, 2, 2, 3]);
  expect(calendar.nights.map(n => n.choice?.kind)).toEqual(['accommodation', 'camping', 'accommodation', 'accommodation', undefined]);
  expect(calendar.nights.slice(2, 4).map(n => n.choice?.status)).toEqual(['booked', 'planned']);
  expect(calendar.rides[2]!.date).toBe('2028-03-03');
  expect(stages).toEqual(planRidingStages(route, { ...pace, ridingDays: 4 }));
});

test('[TRIP-CALENDAR] an undated day ride can include both transfers and no overnight stay', () => {
  const day = { ...ride('loop'), arriveBy: 'ferry', returnBy: 'car' } as const;
  const c = calendarOf(dates([day], null));
  expect(c.nights).toEqual([]);
  expect(c.days).toEqual([{ ...day, number: 1, date: null, stage: 1 }]);
  expect(c.rides).toEqual(c.days);
});

test('[TRIP-CALENDAR] insert a day before the first ride or use the existing first day within a fixed period', () => {
  const original = dates([...rides, ride('e')], '2027-01-01');
  const earlier = arriveEarlier(original, 'new', 'train');
  expect(earlier.startDate).toBe('2026-12-31');
  expect(calendarOf(earlier).rides).toMatchObject(original.days);
  expect(calendarOf(earlier).rides.map(d => d.date)).toEqual(calendarOf(original).rides.map(d => d.date));
  expect(arriveEarlier(dates(rides, null), 'new', 'bus').startDate).toBeNull();
  const replaced = dates([{ ...original.days[0]!, ride: false, arriveBy: 'train' }, ...original.days.slice(1)], original.startDate);
  const review = previewJourney(route, original, replaced, pace);
  expect(review.calendar.days.at(-1)?.date).toBe('2027-01-05');
  expect(review.stages).toHaveLength(4);
  expect(review.longestKm).toBeCloseTo(60);
  expect(review.previousLongestKm).toBeCloseTo(48);
  expect(review.endChanged).toBe(false);
  expect(original.days[0]).toEqual(ride('a'));
});

test('[TRIP-CALENDAR] an extra night suggests the place, keeps the booking separate and flags a later return', () => {
  const old = dates([{ ...ride('a'), night: { placeId: 'hotel', status: 'booked', by: 'rider' } }, ride('b')]);
  const next = stayLonger(old, 'a', 'rest');
  const preview = previewJourney(route, old, next, pace);
  expect(preview.endChanged).toBe(true);
  expect(preview.review).toEqual([]);
  expect(preview.calendar.nights.map(n => n.choice)).toEqual([old.days[0]!.night, { placeId: 'hotel', status: 'suggested', by: 'auto' }]);
  expect(preview.calendar.days.map(d => d.id)).toEqual(['a', 'rest', 'b']);
  expect(() => stayLonger(old, 'missing', 'new')).toThrow(RangeError);
  expect(() => stayLonger(old, 'a', 'b')).toThrow(RangeError);
  expect(() => stayLonger(old, 'b', 'new')).toThrow(RangeError);
});

test('[TRIP-CALENDAR] journey dates are local calendar dates across year, leap day and both clock changes', () => {
  for (const [first, last] of [['2026-12-30', '2027-01-02'], ['2026-03-28', '2026-03-31'],
    ['2026-10-24', '2026-10-27'], ['2028-02-28', '2028-03-02']] as const) {
    expect(calendarOf(dates(rides, first)).days.at(-1)!.date).toBe(last);
  }
});

test('[TRIP-CALENDAR] reject invalid proposals instead of silently truncating days, dates or a final night', () => {
  for (const draft of [dates([]), dates([train, home]), dates([ride('x'), ride('x')]), dates([ride('  ')]),
    dates([ride('a'), train]), dates(rides, '2026-02-29'), dates(rides, '9999-12-31'),
    dates(Array.from({ length: 32 }, (_, i) => ride(String(i))))]) {
    expect(() => calendarOf(draft)).toThrow(RangeError);
  }
  for (const ridingDays of [0, -1, 2.5, 32, NaN, Infinity]) {
    expect(() => planRidingStages(route, { ...pace, ridingDays })).toThrow(RangeError);
  }
  expect(calendarOf(dates(Array.from({ length: 31 }, (_, i) => ride(String(i))))).nights).toHaveLength(30);
  expect(ridingDaysFor(route, 25, 'sporting')).toBe(2);
});

test('[TRIP-CALENDAR] legacy trips keep exact stage ends and hand-picked nights without writing the original', () => {
  const trip = testTrip();
  trip.stops = { routeId: trip.route.id, basis: [75, 150, 225], days: trip.route.stages.slice(0, -1).map((s, i) => ({
    km: s.endKm, by: i ? 'auto' : 'rider', name: 'Inn', placeId: 'p' + i, town: null,
  })) };
  const before = JSON.stringify(trip);
  const journey = journeyOf(trip);
  const c = calendarOf(journey);
  expect(c.rides.map(d => d.stage)).toEqual([1, 2, 3, 4]);
  expect(c.nights[0]!.choice).toMatchObject({ placeId: 'p0', status: 'planned' });
  expect(c.nights[1]!.choice?.status).not.toBe('planned');
  expect(c.days[0]!.date).toBe(trip.departureDate);
  expect(planJourney(trip.route, journey, pace).stages).toEqual(trip.route.stages);
  expect(planJourney(trip.route, dates([train, ...journey.days]), pace).stages).toEqual(trip.route.stages);
  expect(journeyOf(trip)).toEqual(journey);
  expect(JSON.stringify(trip)).toBe(before);
});

test('[TRIP-CALENDAR] a stage split follows effort and preserves a GPX section break across a rest day', () => {
  const r = assembleRoute([0, .01, .5, .51].map((lon, i) => ({ lat: 0, lon, ele: i < 2 ? 40 : 800,
    ...(i === 2 ? { break: true as const } : {}) })), 'Two tracks', 'gpx');
  const original = JSON.stringify(r);
  const { stages } = planJourney(r, dates([ride('a'), { id: 'break', ride: false }, ride('b')]), pace);
  expect(stages).toHaveLength(2);
  expect(stages.map(s => s.ascentM)).toEqual([0, 0]);
  expect(stages.at(-1)!.endKm).toBeCloseTo(r.lengthKm, 8);
  expect(JSON.stringify(r)).toBe(original);
});

test('[TRIP-CALENDAR] review shifted, removed and reassigned nights without changing the existing plan', () => {
  const fixed = { ...ride('b'), night: { kind: 'private', placeId: 'friend', status: 'booked' } } as const;
  const old = dates([ride('a'), fixed, ride('c')], '2027-03-03');
  const original = JSON.stringify(old);
  expect(changesFor(old, dates([train, ...old.days], '2027-03-02'))).toEqual([]);
  expect(changesFor(old, dates([train, ...old.days], old.startDate))).toEqual(['b']);
  expect(changesFor(old, dates([ride('a'), ride('c')], old.startDate))).toEqual(['b']);
  expect(changesFor(old, dates([train, fixed, ride('c')], old.startDate))).toEqual(['b']);
  expect(changesFor(old, dates([ride('a'), { ...fixed, night: { kind: 'camping' } }, ride('c')], old.startDate))).toEqual(['b']);
  expect(JSON.stringify(old)).toBe(original);
});

test('[TRIP-CALENDAR] all four journey patterns cover the full route including on a hilly profile', () => {
  const uphill = assembleRoute(Array.from({ length: 61 }, (_, i) => ({
    lon: i * .01, lat: 0, ele: i < 20 ? i * 40 : 800,
  })), 'Pass', 'gpx');
  const rest: JourneyDay = { id: 'rest', ride: false };
  for (const days of [[train, ...rides], [train, ...rides.slice(0, 2), rest, ...rides.slice(2)], [...rides, home], [ride('loop')]]) {
    const { stages, calendar } = planJourney(uphill, dates(days), pace);
    const split = planStages(uphill, { ...pace, nights: calendar.rides.length - 1 });
    expect(stages.map(s => s.endKm)).toEqual(split.map(s => s.endKm));
    expect(stages.reduce((km, s) => km + s.endKm - s.startKm, 0)).toBeCloseTo(uphill.lengthKm, 8);
    expect(stages.reduce((up, s) => up + s.ascentM!, 0)).toBeCloseTo(uphill.ascentM!, 8);
    if (stages.length === 4) expect(stages[0]!.endKm).toBeLessThan(uphill.lengthKm / 4);
  }
});

test('[TRIP-CALENDAR] a night train is a transition, a later ride must not move a booked finish into the route', () => {
  const rail: JourneyDay = { ...train, night: { kind: 'in-transit', by: 'rider' } };
  const last = { ...ride('a'), night: { kind: 'private', status: 'booked' } } as const;
  const old = dates([rail, last, home]);
  expect(calendarOf(stayLonger(old, rail.id, 'rest')).nights[1]!.choice).toBeUndefined();
  expect(changesFor(old, dates([rail, last, ride('b'), home]))).toEqual(['a']);
  expect(changesFor(old, dates([rail, last, { ...home, ride: true }]))).toEqual(['a']);
});

test('[TRIP-CALENDAR] a rest and a slower speed keep picked ends, recalculate hours and leave the old choice alone', () => {
  const trip = testTrip();
  const next = stayLonger(journeyOf(trip), 'stage-2', 'new');
  const { stages } = planJourney(trip.route, next, { ...pace, flatKph: 20 });
  expect(stages.map(s => s.endKm)).toEqual([78, 150, 222, 300]);
  expect(stages[0]!.ridingHours).toBeCloseTo(78 / (20 * .82));
  expect(trip.route.stages[0]!.ridingHours).toBeCloseTo(78 / (25 * .82));
});

test('[TRIP-CALENDAR] open, automatic and explicit no-stop nights are distinct, even without dates', () => {
  const trip = testTrip({ departureDate: null });
  trip.stops = { routeId: trip.route.id, basis: [78, 150, 222], days: trip.route.stages.slice(0, -1).map((s, i) => ({
    km: s.endKm, by: i ? 'auto' : 'rider', name: null, placeId: i === 1 ? 'p' : null, town: null,
  })) };
  const old = journeyOf(trip);
  const c = calendarOf(old);
  expect(c.nights.map(n => n.choice?.placeId)).toEqual([null, 'p', undefined]);
  expect(changesFor(old, dates(old.days.map(d => ride(d.id)), null))).toEqual(['stage-1']);
  trip.stops.routeId = 'another';
  expect(calendarOf(journeyOf(trip)).nights.every(n => n.choice === undefined)).toBe(true);
});

test('[TRIP-CALENDAR] the journey cannot invent zero-length stages on a broken or empty route', () => {
  expect(() => planJourney({ ...route, points: [] }, dates(rides), pace)).toThrow(RangeError);
  expect(() => planJourney(flatRoute(0), dates([ride('a')]), pace)).toThrow(RangeError);
  expect(() => planJourney(route, dates(rides), { ...pace, flatKph: 0 })).toThrow(RangeError);
});

property.prop([fc.array(fc.boolean(), { maxLength: 30 }), fc.integer({ min: 0, max: 365 })])(
  '[TRIP-CALENDAR] every day except the last owns one night, each real ride gets one contiguous stage', (flags, offset) => {
    const days = [ride('first'), ...flags.map((r, i) => ({ id: String(i), ride: r }))];
    const start = addDaysIso('2026-01-01', offset);
    const { calendar, stages } = planJourney(route, dates(days, start), pace);
    expect(calendar.nights).toHaveLength(flags.length);
    expect(stages).toHaveLength(days.filter(d => d.ride).length);
    expect(calendar.rides.map(d => d.stage)).toEqual(stages.map(s => s.day));
    expect(calendar.days.map(d => d.date)).toEqual(days.map((_, i) => addDaysIso(start, i)));
    expect(stages[0]!.startKm).toBe(0);
    expect(stages.at(-1)!.endKm).toBeCloseTo(route.lengthKm);
    expect(stages.reduce((n, s) => n + s.ridingHours, 0)).toBeCloseTo(route.lengthKm / (25 * .82));
  },
);
