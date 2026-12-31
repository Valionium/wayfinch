import type { RideDay } from '../engines/personal-pace.ts';
import { rideEffort } from '../engines/personal-pace.ts';
import type { Trip } from '../types.ts';
import { travel } from './travel.ts';
import type { Budget } from './trip-budget.ts';
import { journalStats } from './trip-recap.ts';

type Plan = Parameters<typeof travel>[0] & Pick<Trip, 'stay'>;
type Entry = { date: string; km: number | null; up: number | null; title: string; note: string; photos: string[] };

// One row per journal entry. Missing dates do not acquire a stage or expenses
// by position. A removed calendar day can still have a real payment date.
export function diaryDays(plan: Plan, entries: Entry[], budget: Budget | undefined, times: RideDay[]) {
  const c = travel(plan);
  const costs = new Map<string, number>();
  for (const e of budget?.expenses ?? []) {
    const date = e.outside || e.day <= c.count && c.date(e.day - 1);
    if (date) costs.set(date, (costs.get(date) ?? 0) + e.amount);
  }
  return entries.map(d => {
    const { date, km, up } = d;
    const i = travel(plan, date).current;
    const ride = times.filter(r => r.date === date && r.km === km && r.up === up);
    return { ...d, paid: costs.get(date) ?? null, currency: budget?.plan.currency,
      night: i >= 0 && i < c.count - 1 ? plan.journey?.days?.[i]?.night?.kind ?? plan.stay : undefined,
      speed: ride.length === 1 ? ride[0]!.km * 60 / ride[0]!.minutes : undefined,
      effort: km && up !== null ? rideEffort({ km, up }) : 0 };
  }).sort((a, b) => a.date.localeCompare(b.date));
}

type Day = ReturnType<typeof diaryDays>[number];
export function highlights(days: Day[]) {
  const total = journalStats(days);
  const spent: Record<string, number> = {};
  const nights: Record<string, number> = {};
  const dates = new Set<string>();
  let longest: Day | undefined, hardest: Day | undefined;
  for (const d of days) {
    if (d.km) dates.add(d.date);
    if ((d.km ?? 0) > (longest?.km ?? 0)) longest = d;
    if (d.effort > (hardest?.effort ?? 0)) hardest = d;
    if (d.paid !== null && d.currency) spent[d.currency] = (spent[d.currency] ?? 0) + d.paid;
    if (d.night) nights[d.night] = (nights[d.night] ?? 0) + 1;
  }
  return { rides: dates.size, longest, hardest, spent, nights,
    km: days.some(d => d.km !== null) ? total.km : null,
    up: days.some(d => d.up !== null) ? total.up : null };
}

type Dot = { lat: number; lon: number; km?: number; break?: boolean };
// A small route drawing, never a new track. Omit heights, keep both edges of
// each GPX gap and avoid connecting the far sides of a world map.
export function sketch(points: Dot[]) {
  const line: Dot[] = [];
  const step = Math.ceil(points.length / 400);
  const gap = (i: number) => i > 0 && i < points.length && (points[i]!.break ||
    points[i]!.km !== undefined && points[i]!.km === points[i - 1]!.km ||
    Math.abs(points[i]!.lon - points[i - 1]!.lon) > 180);
  for (let i = 0; i < points.length; i++) {
    const { lat, lon } = points[i]!;
    if (!(Math.abs(lat) <= 90 && Math.abs(lon) <= 180)) return [];
    if (i % step === 0 || i === points.length - 1 || gap(i) || gap(i + 1)) line.push({ lat, lon, break: gap(i) });
  }
  return line;
}
