import { expect, test } from 'vitest';
import { buildScreen } from '../../../../src/core/screen/screen.ts';
import { computer } from '../../../../src/core/screen/computer.ts';
import { flatRoute, pos, shop, tap, testTrip } from '../../../fixtures/build.ts';
import { inputsOf, type InputCase } from './screen-helpers.ts';

function ride(c: InputCase = {}) {
  const built = buildScreen(inputsOf({ now: '2026-10-17 07:30', trip: testTrip({ route: flatRoute(150, { stageEnds: [78, 150] }) }), ...c }));
  return computer(built.parts);
}
const spots = [{ b: shop('24/7'), km: 27 }, { b: tap(), km: 18 }];

test('[AH-DAY-BRIEF] computer shows a planned estimate and recomputes remaining distances after a position, with no background tracking', () => {
  const planned = ride({ spots })!;
  expect(planned.start).toBe('08:30');
  expect(planned).toMatchObject({ stage: 1, total: 2, km: 78, up: '0', water: 18, shop: 27, time: '07:30' });
  // An open shop is also a possible place to get water.
  expect(ride({ spots: [{ b: shop('24/7'), km: 18 }, { b: tap(), km: 27 }] })).toMatchObject({ shop: 18, water: 18 });
  expect(planned.arrival).toMatch(/^1[23]:[0-5][05]$/);
  expect(planned.minutes).toBeGreaterThan(228); // includes breaks
  const onTrip = ride({ now: '2026-10-17 09:00', positions: [pos({ km: 10, at: '2026-10-17 09:00' })], spots })!;
  expect(onTrip).toMatchObject({ km: 68, water: 8, shop: 17, time: '09:00' });
  expect(onTrip.minutes!).toBeLessThan(planned.minutes!);
  const ahead = ride({ now: '2026-10-17 12:00', positions: [pos({ km: 48, at: '2026-10-17 12:00' })], spots });
  expect(ahead).toMatchObject({ km: 30, water: null, shop: null });
});

test('[AH-FROM-START] keep unavailable distance targets, altitude and times unknown and do not invent a stage on rest days', () => {
  expect(ride({ hours: [], spots: [
    { b: tap({ waterClass: 'D' }), km: 10 }, { b: tap(), km: 98 }, { b: shop(null), km: 9 }, { b: shop('24/7'), km: 90 },
  ] })).toMatchObject({ water: null, shop: null });
  expect(ride({ trip: testTrip({ flatKph: NaN }) })).toMatchObject({ minutes: null, arrival: null });
  expect(ride({ trip: testTrip({ route: flatRoute(30, { ele: null }) }) })).toMatchObject({ up: null });
  const holiday = testTrip({ route: flatRoute(150, { stageEnds: [78, 150] }),
    journey: { id: 'travel', days: [true, false, true].map((ride, i) => ({ id: String(i), ride })) } });
  expect(ride({ trip: holiday, now: '2026-10-18 07:30' })).toBeNull();
  expect(ride({ trip: holiday, now: '2026-10-19 07:30' })).toMatchObject({ stage: 2, total: 2, km: 72 });
});
