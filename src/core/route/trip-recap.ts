import type { Route, Trip } from '../types.ts';
import { travel } from './travel.ts';
import type { Budget } from './trip-budget.ts';

type Plan = Pick<Trip, 'departureDate' | 'journey'> & { route: Pick<Route, 'stages'> };
type Entry = { date: string; km: number | null; up: number | null; title: string };
type Row = Entry & { planned: number | null };

// Journal distances are stored to one decimal. Add tenths before rounding the average.
export function journalStats(days: readonly Pick<Entry, 'km' | 'up'>[]) {
  let total = 0, up = 0, longest = 0;
  for (const d of days) {
    total += Math.round((d.km ?? 0) * 10);
    up += d.up ?? 0;
    longest = Math.max(longest, d.km ?? 0);
  }
  return { km: total / 10, up, days: days.length, longest };
}

/** Only a dated riding stage can be compared with the same day's journal entry.
 * Extra rides still count towards totals. No notes or photos are needed for this view. */
export function tripRecap(plan: Plan, days: readonly Entry[], budget?: Budget) {
  const calendar = travel(plan);
  const byDate = new Map<string, Row>();
  plan.route.stages.forEach((stage, i) => {
    const date = calendar.date(calendar.index(i + 1));
    if (date) byDate.set(date, { date, planned: Math.round((stage.endKm - stage.startKm) * 10) / 10, km: null, up: null, title: '' });
  });
  for (const { date, title, km, up } of days)
    byDate.set(date, { date, title, km, up, planned: byDate.get(date)?.planned ?? null });
  const rows = [...byDate.values()].sort((a, b) => a.date.localeCompare(b.date));
  const stats = journalStats(days);
  let matched = 0, delta = 0, rides = 0;
  let longest: Row | null = null;
  for (const row of rows) {
    if (row.km === null) continue;
    if (row.km > 0) {
      rides++;
      if (!longest || row.km > longest.km!) longest = row;
    }
    if (row.planned !== null) {
      matched++;
      delta += Math.round(row.km * 10) - Math.round(row.planned * 10);
    }
  }
  return {
    rows, rides, longest, matched, difference: matched ? delta / 10 : null,
    km: days.some(d => d.km !== null) ? stats.km : null,
    up: days.some(d => d.up !== null) ? stats.up : null,
    average: rides ? Math.round(Math.round(stats.km * 10) / rides) / 10 : null,
    spent: budget?.expenses.length ? budget.expenses.reduce((sum, e) => sum + e.amount, 0) : null,
    currency: budget?.plan.currency,
  };
}
export type TripRecap = ReturnType<typeof tripRecap>;
