import { expect, test } from 'vitest';
import { dayRide, offersPlanTomorrow, scheduleFor, tomorrowRide } from '../../../../src/core/engines/tripday.ts';
import { withJourney } from '../../../../src/core/route/journey.ts';
import { tripLineOf } from '../../../../src/ui/trip/trip-info.ts';
import { flatRoute, sun, testTrip } from '../../../fixtures/build.ts';

const trip = withJourney(testTrip({ route: flatRoute(240, { stageEnds: [78, 170] }) }), {
  startDate: '2028-02-27', days: [
    { id: 'rail', ride: false, arriveBy: 'train' },
    { id: 'a', ride: true }, { id: 'rest', ride: false }, { id: 'rest2', ride: false },
    { id: 'b', ride: true }, { id: 'c', ride: true }, { id: 'home', ride: false, returnBy: 'bus' },
  ],
}, 'spring');
const env = { sun: sun({}, 'UTC'), routeZones: [] };
const at = (date: string, time = '06:00') => dayRide(trip, [], null, null, new Date(date + 'T' + time + ':00Z'), env);

test('[TRIP-CALENDAR-NOW] travel dates surround the rides, including two rests over leap day', () => {
  expect(tripLineOf(trip, '2028-02-27').when).toContain('Starts today');
  expect(tripLineOf(trip, '2028-03-04').when).toContain('7 of 7');
  expect(at('2028-02-27')).toMatchObject({ noRide: true, startKm: 0, stopKm: 0, tomorrowKm: 78 });
  expect(at('2028-02-28')).toMatchObject({ noRide: false, startKm: 0, stopKm: 78, tomorrowKm: null });
  expect(at('2028-02-29')).toMatchObject({ noRide: true, startKm: 78, stopKm: 78, tomorrowKm: null });
  expect(at('2028-03-01')).toMatchObject({ noRide: true, startKm: 78, stopKm: 78, tomorrowKm: 170 });
  expect(at('2028-03-02')).toMatchObject({ noRide: false, startKm: 78, stopKm: 170, tomorrowKm: 240 });
  expect(at('2028-03-03')).toMatchObject({ noRide: false, startKm: 170, stopKm: 240, tomorrowKm: null });
  expect(at('2028-03-04')).toMatchObject({ noRide: true, startKm: 240, stopKm: 240, tomorrowKm: null });
});

test('[TRIP-CALENDAR-NOW] no invented next ride before a break, or after the last ride', () => {
  expect(offersPlanTomorrow(at('2028-02-28'))).toBe(false);
  expect(tomorrowRide(at('2028-02-28'), trip, env).noRide).toBe(true);
  expect(at('2028-02-28', '23:30').noRide).toBe(true);
  expect(tomorrowRide(at('2028-03-01'), trip, env)).toMatchObject({ date: '2028-03-02', startKm: 78, stopKm: 170, noRide: false });
  expect(at('2028-03-03', '23:30').noRide).toBe(true);
});

test('[TRIP-CALENDAR-NOW] later arrivals skip two rest days, the return and the day after the trip never repeat a stage', () => {
  const schedule = scheduleFor(at('2028-02-28'), trip, env);
  expect(schedule.rideOf(84).date).toBe('2028-03-02');
  expect(schedule.rideOf(210).date).toBe('2028-03-03');
  expect(at('2028-03-04').pause?.kind).toBe('return');
  expect(at('2028-03-05')).toMatchObject({ noRide: true, pause: { kind: 'ended', next: null } });
  expect(at('2028-02-26')).toMatchObject({ phase: 'before-trip', tomorrowKm: null });
});
