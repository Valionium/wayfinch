import { expect, test } from 'vitest';
import { flatRoute, testTrip } from '../../../fixtures/build.ts';
import { withJourney } from '../../../../src/core/route/journey.ts';
import { packingList } from '../../../../src/core/route/packing-list.ts';
import { provisions, type FoodPlan } from '../../../../src/core/route/meals.ts';
import { prepFacts } from '../../../../src/core/prep/items.ts';
import { tripForecastDays } from '../../../../src/data/openmeteo.ts';
import { tripHours } from '../../../../src/core/hours/window.ts';
import { handOffTrip, tripAttributes, type HandoffDeps } from '../../../../src/ui/trip/handoff.ts';
import { DEFAULT_SETTINGS } from '../../../../src/store/rules.ts';

const route = flatRoute(120, { stageEnds: [60] });
const trip = withJourney(testTrip({ route, stay: 'camping' }), {
  startDate: '2027-02-26', days: [
    { id: 'rail', ride: false, arriveBy: 'train', night: { kind: 'private' } },
    { id: 'one', ride: true, night: { kind: 'accommodation' } },
    { id: 'break', ride: false, night: { kind: 'accommodation' } },
    { id: 'two', ride: true, night: { kind: 'private' } },
    { id: 'home', ride: false, returnBy: 'bus' },
  ],
}, 'spring');
const food: FoodPlan = { people: 2, interval: 60, diet: 'plant', dinner: 'cook', own: 400, out: 1200, fuel: 20, shops: [60, 90], checked: [] };

test('[TRIP-CALENDAR-USE] the date windows cover arrival through the return and retain the extra opening days', () => {
  expect(tripHours(trip, '2027-02-25')).toEqual({ from: '2027-02-26', plannedEnd: '2027-03-02', toExclusive: '2027-03-06' });
  expect(tripForecastDays(trip, '2027-02-25')).toBe(6);
  expect(prepFacts(trip, null, '2027-02-26')).toMatchObject({ days: 5, started: true });
});

test('[TRIP-CALENDAR-USE] meals follow nights, stops and days at the same place without adding cycling snacks', () => {
  const ordinary = provisions(route, food);
  const x = provisions(route, food, trip.journey);
  expect(x.days.map(d => d.snacks)).toEqual([0, ordinary.days[0]!.snacks, 0, ordinary.days[1]!.snacks, 0]);
  expect(x.days.map(d => d.endKm)).toEqual([0, 60, 60, 120, 120]);
  expect(x.blocks.map(b => b.dinners)).toEqual([2, 4, 2]);
  expect(x.blocks.map(b => b.day)).toEqual([1, 2, 4]);
  expect(x.blocks.flatMap(b => b.items).filter(i => i.id === 'wraps').reduce((n, i) => n + i.count, 0)).toBe(20);
  expect(x.own).toBe(3200);
  expect(x.blocks.reduce((n, b) => n + b.fuel, 0)).toBe(80);
});

test('[TRIP-CALENDAR-USE] the checklist covers every night while riding supplies are confined to the actual stages', () => {
  const list = packingList({ trip, now: new Date('2027-02-20T08:00:00Z'), routeZones: [], forecast: null, rates: { water: 0.6, food: 1 } });
  expect(list.days).toBe(5);
  expect(list.stages.map(d => d.day)).toEqual([2, 4]);
  expect(list.stages.map(d => d.water)).toEqual(route.stages.map(s => s.ridingHours * 0.6));
  expect(list.items.map(i => i.id)).not.toContain('tent');
  expect(list.items.map(i => i.id)).toContain('booking');
});

test('[TRIP-CALENDAR-USE] a legacy handoff cannot turn a non-riding day into a stage or write a partial envelope', async () => {
  const untouched = new Proxy({}, { get: () => { throw Error('handoff accessed'); } }) as HandoffDeps;
  expect(await handOffTrip(trip, DEFAULT_SETTINGS, untouched)).toMatchObject({ ok: false });
  expect(() => tripAttributes(trip, DEFAULT_SETTINGS, { start: null, end: null })).toThrow();
});
