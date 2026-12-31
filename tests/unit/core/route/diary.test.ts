import { expect, test } from 'vitest';
import { diaryDays, highlights, sketch } from '../../../../src/core/route/diary.ts';
import { emptyBudget } from '../../../../src/core/route/trip-budget.ts';
import { flatRoute, testTrip } from '../../../fixtures/build.ts';

const route = flatRoute(180, { stageEnds: [50, 110, 180] });
const trip = testTrip({ route, departureDate: '2026-12-30', stay: 'camping' });
const day = (date: string, km: number | null, up: number | null = null) =>
  ({ date, km, up, title: 'Hill', note: 'Snow', photos: [] });
const entries = [day('2027-01-02', 62, 900), day('2027-01-01', 0, 0), day('2026-12-31', 27.1, 1200), day('2026-12-30', 70.2, 0)];

test('[TRIP-RECAP] year, rest days and dates of real payments stay separate from the plan', () => {
  const b = emptyBudget();
  b.plan.daily = 99999;
  b.plan.currency = 'CHF';
  b.expenses = [1, 2, 3, 4, 5].map(day => ({ id: String(day), day, kind: 'food', note: '', amount: 105 * day }));
  b.expenses[3]!.outside = '2026-12-31';
  b.expenses[4]!.outside = '@removed';
  const journey = { id: 'a', days: [true, true, false, true].map((ride, i) => ({ id: String(i), ride })) };
  const rows = diaryDays({ ...trip, journey }, entries, b, []);
  expect(rows.map(d => [d.date, d.paid, d.night])).toEqual([
    ['2026-12-30', 105, 'camping'], ['2026-12-31', 630, 'camping'],
    ['2027-01-01', 315, 'camping'], ['2027-01-02', null, undefined],
  ]);
  expect(entries[0]!.date).toBe('2027-01-02');
  const first = highlights(rows.filter(d => d.date.startsWith('2026')));
  expect(first).toMatchObject({ km: 97.3, up: 1200, rides: 2, longest: { km: 70.2 }, hardest: { km: 27.1 },
    spent: { CHF: 735 }, nights: { camping: 2 } });
  expect(highlights(rows)).toMatchObject({ km: 159.3, rides: 3, longest: { km: 70.2 }, hardest: { km: 62 } });
});

test('[TRIP-RECAP] the annual view preserves unknowns, distinct currencies, genuine zeroes and shared dates', () => {
  const missing = diaryDays(trip, [day('2026-12-30', null)], undefined, []);
  expect(highlights(missing)).toMatchObject({ km: null, up: null, rides: 0, spent: {} });
  expect(highlights(diaryDays(trip, [day('2026-12-30', 0, 0)], undefined, [])))
    .toMatchObject({ km: 0, up: 0, rides: 0 });
  const a = emptyBudget();
  a.expenses.push({ id: 'a', day: 1, amount: 500, kind: 'travel', note: '' });
  const first = diaryDays(trip, [day('2026-12-30', 11.1)], a, []);
  a.plan.currency = 'GBP';
  const second = diaryDays(trip, [day('2026-12-30', 0.1)], a, []);
  const stats = highlights([...first, ...second]);
  expect(stats).toMatchObject({ km: 11.2, up: null, rides: 1, spent: { EUR: 500, GBP: 500 } });
  expect(stats.hardest).toBeUndefined();
  expect(diaryDays({ ...trip, departureDate: null }, entries, a, []).every(d => d.paid === null && !d.night)).toBe(true);
});

test('[TRIP-RECAP] riding speed needs a unique matching log with known distance and climbing', () => {
  const r = { date: '2026-12-30', km: 18.5, up: 300, minutes: 90, loaded: true };
  const speed = (records: typeof r[], up: number | null = 300) =>
    diaryDays(trip, [day(r.date, r.km, up)], undefined, records)[0]!.speed;
  expect(speed([r])).toBeCloseTo(12.333, 2);
  expect(speed([{ ...r, loaded: false }, r])).toBeUndefined();
  expect(speed([r], null)).toBeUndefined();
  expect(speed([r], 301)).toBeUndefined();
  expect(speed([{ ...r, km: 18.6 }])).toBeUndefined();
});

test('[TRIP-RECAP] printable outlines preserve endpoints, GPX breaks and gaps across the date line', () => {
  const points = Array.from({ length: 10_000 }, (_, i) => ({ lon: i / 100, lat: 20 + i / 1000, break: i === 3001 }));
  const line = sketch(points);
  expect(line.length).toBeLessThan(600);
  expect(line[0]).toEqual(points[0]);
  expect(line.at(-1)).toEqual(points.at(-1));
  expect(line).toContainEqual(points[3000]);
  expect(line).toContainEqual(points[3001]);
  expect(sketch([{ lon: 179, lat: 20 }, { lon: -179, lat: 30 }])[1]?.break).toBe(true);
  expect(sketch([{ lon: NaN, lat: 20 }])).toEqual([]);
});
