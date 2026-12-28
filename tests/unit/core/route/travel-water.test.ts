import { expect, test } from 'vitest';
import { flatRoute, testTrip } from '../../../fixtures/build.ts';
import { factsOf } from '../engines/water-helpers.ts';
import { camp } from '../../../../src/core/engines/water.ts';
import { closingDay } from '../../../../src/core/engines/leaveby.ts';
import { withJourney } from '../../../../src/core/route/journey.ts';

test('[TRIP-CALENDAR-USE] the next riding morning is Sunday and two camping nights at the stop both need water', () => {
  const trip = withJourney(testTrip({ stay: 'accommodation', route: flatRoute(120, { stageEnds: [60] }), campWaterL: 2 }), {
    startDate: '2026-10-16',
    days: [{ id: 'fr', ride: true, night: { kind: 'camping' } }, { id: 'sa', ride: false, night: { kind: 'camping' } }, { id: 'su', ride: true }],
  }, 'camp');
  const f = factsOf({ trip, now: '2026-10-16 08:00' });
  expect(camp(f, 'now', { kind: 'end', km: 120 })).toBe(4);
  expect(camp(f, 'now', { kind: 'edge', km: 60 })).toBe(0);
  expect(closingDay({ ...f, holidays: {} }, f.ride)).toBe('sunday');
});

test('[TRIP-CALENDAR-USE] indoor nights override a trip-wide camping default', () => {
  const trip = withJourney(testTrip({ stay: 'camping', route: flatRoute(120, { stageEnds: [60] }), campWaterL: 2 }), {
    startDate: '2026-10-16',
    days: [{ id: 'fr', ride: true, night: { kind: 'private' } }, { id: 'sa', ride: true }],
  }, 'room');
  const f = factsOf({ trip, now: '2026-10-16 08:00' });
  expect(camp(f, 'now', { kind: 'end', km: 120 })).toBe(0);
});
