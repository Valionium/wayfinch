import { expect, test } from 'vitest';
import { tripRecap } from '../../../../src/core/route/trip-recap.ts';
import { emptyBudget } from '../../../../src/core/route/trip-budget.ts';
import { flatRoute, testTrip } from '../../../fixtures/build.ts';

const route = flatRoute(180, { stageEnds: [50, 110, 180] });
const trip = testTrip({ route, departureDate: '2026-06-02' });
const day = (date: string, km: number | null, up: number | null = null) => ({ date, km, up, title: 'Summit' });

test('[TRIP-RECAP] compare the same dates, including a zero, with a transfer, rest day, missing stage and extra ride', () => {
  const journey = { id: 'a', days: [false, true, false, true, true].map((ride, i) => ({ id: String(i), ride })) };
  const dates = [day('2026-06-04', 0), day('2026-06-03', 4.1, 0), day('2026-06-02', 41.2, 304), day('2026-06-05', null)];
  const result = tripRecap({ ...trip, journey }, dates);
  expect(result.rows.map(d => [d.date, d.planned, d.km])).toEqual([
    ['2026-06-02', 50, 41.2], ['2026-06-03', null, 4.1], ['2026-06-04', 60, 0], ['2026-06-05', 70, null],
  ]);
  expect(result).toMatchObject({ km: 45.3, up: 304, rides: 2, average: 22.7, matched: 2, difference: -68.8 });
  expect(result.longest?.date).toBe('2026-06-02');
  expect(dates[0]!.date).toBe('2026-06-04');
});

test('[TRIP-RECAP] a missing distance is unknown, a deliberate zero is visible and neither invents a ride', () => {
  expect(tripRecap(trip, [])).toMatchObject({ km: null, up: null, average: null, difference: null, spent: null });
  const result = tripRecap({ ...trip, departureDate: null }, [day('2026-01-03', 0, 0)]);
  expect(result).toMatchObject({ km: 0, up: 0, rides: 0, longest: null, average: null, matched: 0, difference: null });
  expect(result.rows).toHaveLength(1);
  expect(result.rows[0]!.planned).toBeNull();
});

test('[TRIP-RECAP] actual expenses include unassigned purchases once and exclude estimates', () => {
  const b = emptyBudget();
  b.plan.food = 800;
  b.plan.currency = 'CHF';
  expect(tripRecap(trip, [], b).spent).toBeNull();
  b.expenses = [1, 2].map(day => ({ id: String(day), day, kind: 'food', note: '', amount: 105 * day }));
  b.expenses[1]!.outside = '2026-07-11';
  expect(tripRecap(trip, [], b)).toMatchObject({ spent: 315, currency: 'CHF' });
});
