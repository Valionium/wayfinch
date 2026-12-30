import { expect, test } from 'vitest';
import { testTrip } from '../../fixtures/build.ts';
import { moment } from '../../../src/ui/trip/now.tsx';

test('[TRIP-LINE] a suggestion follows the route clock, actual travel days and per-day starts without assuming a ride is complete', () => {
  const trip = testTrip({ journey: { id: 'my-trip', starts: { '2026-10-17': '10:30' },
    days: [true, false, true, true, true].map((ride, i) => ({ id: String(i), ride })) } });
  const saved = structuredClone(trip);
  const local = (day: number, time = '08:00', zone = 'Europe/Berlin') =>
    moment(trip, new Date('2026-10-' + day + 'T' + time + ':00Z'), zone);
  expect(local(10)).toBe('planning');
  expect(local(15)).toBe('preparation');
  expect(local(17, '08:28')).toBe('morning');
  expect(local(17, '08:30')).toBe('day');
  expect(local(17, '16:00')).toBe('evening');
  expect(local(17, '16:00', 'America/New_York')).toBe('day');
  expect(local(18)).toBe('pause');
  expect(local(19, '07:30')).toBe('day');
  expect(local(21, '22:30')).toBe('past');
  expect(local(21, '22:30', 'America/New_York')).toBe('evening');
  expect(moment({ ...trip, departureDate: null }, new Date(), 'UTC')).toBe('planning');
  expect(trip).toEqual(saved);
});
