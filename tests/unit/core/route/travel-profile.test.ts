import { expect, test } from 'vitest';
import { habits, suggest, emptyTravel, decodeTravel, pastCosts, type PastPlan } from '../../../../src/core/route/travel-profile.ts';
import { emptyBudget } from '../../../../src/core/route/trip-budget.ts';
import { blankItem, type Library } from '../../../../src/core/gear/library.ts';
import { flatRoute, testTrip } from '../../../fixtures/build.ts';

const today = '2027-01-02';
const ride = (date: string, km: number, loaded = true, up = 500) => ({ date, km, up, loaded, minutes: 240 });
const rows = [ride('2026-12-01', 60), ride('2026-12-02', 70), ride('2026-12-03', 80)];
const saved = (day: number, limit = 4000): PastPlan => ({
  plan: testTrip({ route: flatRoute(90, { stageEnds: [45, 90] }), departureDate: '2026-11-' + day, stay: 'camping' }),
  limit, spent: 2300,
});
const route = { lengthKm: 160, ascentM: 1000 };

test('[TRIP-TRAVEL-PROFILE] use recent completed moving days with matching luggage, recompute and resist an outlier', () => {
  const history = [...rows, ride(today, 660), ride('2027-01-03', 100), ride('2026-12-31', 250, false)];
  const h = habits(history, [], null, true, today);
  expect(h).toMatchObject({ count: 3, km: 70, up: 500, speed: 17.5, effort: 90 });
  expect(habits(history, [], null, false, today)).toMatchObject({ count: 1, km: 250 });
  expect(habits([...rows, ride('2026-12-04', 250)], [], null, true, today).km).toBe(75);
  expect(habits(Array.from({ length: 15 }, (_, i) => ride('2026-11-' + (i + 10), i < 3 ? 5 : 60)), [], null, true, today))
    .toMatchObject({ count: 12, speed: 15 });
  expect(suggest(route, emptyTravel, h)).toEqual({});
  const consent = { ...emptyTravel, learn: true };
  expect(suggest(route, consent, h)).toMatchObject({ days: 3, minutes: 533 });
  expect(suggest({ ...route, ascentM: null }, consent, h)).toMatchObject({ days: 3 });
  expect(suggest({ ...route, ascentM: null }, consent, h).minutes).toBeUndefined();
  expect(suggest(route, consent, habits(rows.slice(1), [], null, true, today)).days).toBeUndefined();
});

test('[TRIP-TRAVEL-PROFILE] explicit targets win, including zero euros. Avoid unrealistic caps and impossible schedules', () => {
  const manual = { ...emptyTravel, km: 90, up: 600, stay: 'accommodation' as const, limit: 0 };
  expect(suggest(route, manual)).toEqual({ days: 2, stay: 'accommodation', limit: 0 });
  expect(suggest({ ...route, ascentM: 1700 }, manual).days).toBe(3);
  expect(suggest({ ...route, ascentM: null }, manual).days).toBe(2);
  expect(suggest({ ...route, lengthKm: 3000 }, manual)).toMatchObject({ tooLong: true });
  expect(suggest({ ...route, lengthKm: 3000 }, manual).days).toBeUndefined();
  expect(decodeTravel(JSON.stringify(manual))).toEqual(manual);
  for (const bad of ['{', 'null', '{}', ...[{ km: 0 }, { up: -1 }, { stay: 'other' }, { limit: .1 }, { learn: 1 }, { loaded: 'yes' }].map(p => JSON.stringify({ ...manual, ...p }))])
    expect(decodeTravel(bad)).toBeNull();
});

test('[TRIP-TRAVEL-PROFILE] past overnight plans only, no duplicate votes, copied trips, conflicts or private text', () => {
  const planned = [saved(10), saved(14, 5000), saved(17, 3000)];
  const excluded = [{ ...saved(20), copiedAt: '2026-11-18' }, { ...saved(21), proposalNote: 'secret' },
    { ...saved(22), plan: testTrip({ departureDate: today }) }, { ...saved(23), plan: testTrip({ departureDate: null }) }];
  const h = habits([], [...planned, ...excluded, planned[0]!], null, true, today);
  expect(h).toMatchObject({ plans: 3, stay: 'camping', limit: 4000, spent: 2300 });
  expect(JSON.stringify(h)).not.toContain('secret');
  expect(suggest(route, { ...emptyTravel, learn: true }, h)).toEqual({ stay: 'camping', limit: 4000 });
  expect(suggest(route, { ...emptyTravel, learn: true, limit: 0, stay: 'mixed' }, h)).toEqual({ stay: 'mixed', limit: 0 });
  expect(habits([], [saved(10), { ...saved(14), plan: { ...saved(14).plan, stay: 'accommodation' } }], null, true, today).stay).toBeUndefined();
});

test('[TRIP-TRAVEL-PROFILE] compare EUR days only, never infer a spending limit from a partial ledger', () => {
  const budget = emptyBudget();
  budget.plan.limit = 2000;
  budget.expenses.push({ id: 'a', day: 1, kind: 'food', amount: 800, note: 'private' });
  expect(pastCosts(budget, 2)).toEqual({ limit: 2000 });
  budget.expenses.push({ id: 'b', day: 2, kind: 'stay', amount: 6000, note: 'private' });
  expect(pastCosts(budget, 2)).toEqual({ limit: 2000, spent: 3400 });
  budget.plan.currency = 'GBP';
  expect(pastCosts(budget, 2)).toEqual({});
});

test('[TRIP-TRAVEL-PROFILE] name only repeatedly marked leave-behind items, suppress later use and private notes', () => {
  const item = { ...blankItem('coat'), name: 'Fleece', notes: 'never show this' };
  const gear: Library = { version: 1, items: [item], reviews: ['10', '14'].map(day => ({
    trip: 'secret', date: '2026-10-' + day, id: day, notes: 'private',
    rows: [{ gearId: 'coat', name: 'Fleece', outcome: 'leave', kg: null, litres: null }],
  })) };
  const h = () => habits([], [], gear, true, today);
  expect(h().leave).toEqual(['Fleece']);
  expect(JSON.stringify(h())).not.toMatch(/secret|never show|private/);
  gear.reviews![1]!.rows[0]!.outcome = 'unused';
  expect(h().leave).toEqual([]);
  gear.reviews![1]!.rows[0]!.outcome = 'leave';
  item.uses = [{ date: '2026-10-15', trip: 'secret' }];
  expect(h().leave).toEqual([]);
});
