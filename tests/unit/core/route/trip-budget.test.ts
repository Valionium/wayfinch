import { expect, test } from 'vitest';
import { cents, costsOf, emptyBudget } from '../../../../src/core/route/trip-budget.ts';

test('[TRIP-BUDGET] parse exact minor units with either decimal separator and reject ambiguous amounts', () => {
  expect(cents(' 12,03 ')).toBe(1203);
  expect(cents('0.1')).toBe(10);
  expect(cents(',50')).toBe(50);
  expect(cents('0')).toBe(0);
  for (const bad of ['', '-', '1e5', '-2', '1.999', '1,000.20', 'Infinity', '0x10', '9999999999999']) expect(cents(bad)).toBeNull();
});

test('[TRIP-BUDGET] days, nights, free stays, nightly overrides and one-off costs never double count expenses', () => {
  const b = emptyBudget();
  expect(costsOf(b, 1)).toMatchObject({ budget: null, planned: null, spent: 0 });
  Object.assign(b.plan, { limit: 5000, food: 1030, daily: 270, night: 2000, nights: [0, 4100], travel: 1600, extra: 500 });
  b.expenses.push({ id: 'key', day: 2, kind: 'food', note: '', amount: 12 });
  const result = costsOf(b, 4);
  expect(result).toMatchObject({ budget: 20000, planned: 13400, spent: 12, fixed: 2100 });
  expect(result.days.map((d) => d.planned)).toEqual([1300, 5400, 3300, 1300]);
  expect(result.days[1]?.spent).toBe(12);
  // A shorter plan must not drop money already spent, or charge a night on arrival.
  expect(costsOf(b, 1)).toMatchObject({ budget: 5000, planned: 3400, spent: 12, unassigned: 12 });
  b.plan.nights = [];
  expect(costsOf(b, 3).planned).toBe(10000);
});
