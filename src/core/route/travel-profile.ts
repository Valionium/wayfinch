import { recentRides, rideEffort, type RideDay } from '../engines/personal-pace.ts';
import { addDaysIso } from '../answers/time.ts';
import type { Library } from '../gear/library.ts';
import type { Route, Stay, Trip } from '../types.ts';
import { travel } from './travel.ts';
import type { Budget } from './trip-budget.ts';
import { MAX_RIDING_DAYS } from './stages.ts';

export type TravelProfile = {
  learn: boolean; loaded: boolean; km: number | null; up: number | null; stay: Stay | null; limit: number | null;
};
export const emptyTravel: TravelProfile = { learn: false, loaded: true, km: null, up: null, stay: null, limit: null };
export type Distance = Pick<Route, 'lengthKm' | 'ascentM'>;
export type PastPlan = {
  plan: Pick<Trip, 'stay' | 'departureDate' | 'journey'> & { route: Pick<Route, 'stages' | 'hash'> };
  limit?: number; spent?: number; proposalNote?: string; copiedAt?: string;
};

// Project known preferences only. A damaged flag must never opt someone in.
export function decodeTravel(raw: string): TravelProfile | null {
  try {
    const { learn, loaded, km, up, stay, limit } = JSON.parse(raw) as TravelProfile;
    const within = (n: number | null, min: number, max: number) => n === null || (Number.isInteger(n) && n >= min && n <= max);
    if (typeof learn !== 'boolean' || typeof loaded !== 'boolean' || !within(km, 1, 1500) ||
      !within(up, 1, 30000) || !within(limit, 0, 9999999999) ||
      !(stay === null || stay === 'camping' || stay === 'accommodation' || stay === 'mixed')) return null;
    return { learn, loaded, km, up, stay, limit };
  } catch { return null; }
}

function median(values: number[]) {
  values.sort((a, b) => a - b);
  return values.length ? (values[Math.floor(values.length / 2)]! + values[Math.floor((values.length - 1) / 2)]!) / 2 : undefined;
}

export function pastCosts(budget: Budget | undefined, count: number) {
  if (!budget || budget.plan.currency !== 'EUR') return {};
  const { expenses, plan } = budget;
  const result: Pick<PastPlan, 'spent' | 'limit'> = {};
  if (plan.limit !== null) result.limit = plan.limit;
  if (count > 0 && expenses.every(e => !e.outside && e.day <= count) && new Set(expenses.map(e => e.day)).size === count)
    result.spent = expenses.reduce((a, e) => a + e.amount, 0) / count;
  return result;
}

// A planned night is evidence of a preference, never evidence of a completed
// ride. Do not count several versions of a departure as separate trips.
export function habits(times: RideDay[], saved: PastPlan[], gear: Library | null, loaded: boolean, today: string) {
  const rides = recentRides(times, loaded, addDaysIso(today, -1));
  const sum = (field: 'km' | 'minutes') => rides.reduce((a, r) => a + r[field], 0);
  const byDate = new Map<string, PastPlan | null>();
  for (const row of saved) {
    if (row.copiedAt !== undefined || row.proposalNote !== undefined) continue;
    const { start, end, count } = travel(row.plan);
    if (!start || !end || end >= today || count < 2) continue;
    const prev = byDate.get(start);
    if (prev === undefined) byDate.set(start, row);
    else if (prev && (prev.plan.route.hash !== row.plan.route.hash || prev.plan.stay !== row.plan.stay ||
      prev.limit !== row.limit || prev.spent !== row.spent)) byDate.set(start, null);
  }
  const plans = [...byDate.entries()].sort(([a], [b]) => b.localeCompare(a)).flatMap(([, v]) => v ? [v] : []).slice(0, 12);
  const limits = plans.flatMap(p => p.limit === undefined ? [] : [p.limit]);
  const majority = plans.length >= 2 && plans.find(p => plans.filter(v => v.plan.stay === p.plan.stay).length > plans.length / 2);
  const reviews = (gear?.reviews ?? []).filter(r => r.date < today);
  const leave = (gear?.items ?? []).flatMap(item => {
    // Newer positive uses and missing-item reports supersede older leave votes.
    let last = '';
    const dates = new Set<string>();
    for (const use of item.uses) if (use.date < today && use.date > last) last = use.date;
    for (const review of reviews) {
      const row = review.rows.find(r => r.gearId === item.id);
      if (row?.outcome === 'leave') dates.add(review.date);
      else if ((row?.outcome === 'used' || row?.outcome === 'missing') && review.date > last) last = review.date;
    }
    return [...dates].filter(day => day > last).length >= 2 ? [item.name] : [];
  });
  return {
    loaded, count: rides.length, km: median(rides.map(r => r.km)), up: median(rides.map(r => r.up)),
    effort: median(rides.map(rideEffort)), rate: median(rides.map(r => r.minutes / rideEffort(r))),
    speed: rides.length ? sum('km') * 60 / sum('minutes') : undefined,
    plans: plans.length, stay: majority ? majority.plan.stay : undefined,
    limit: limits.length >= 2 ? Math.round(median(limits)!) : undefined,
    spent: median(plans.flatMap(p => p.spent === undefined ? [] : [p.spent])), leave,
  };
}
export type Habits = ReturnType<typeof habits>;
export type Suggestion = { days?: number; stay?: Stay; limit?: number; minutes?: number; tooLong?: boolean };

// An explicit distance replaces learned effort. An explicit climbing target
// can add days. Both are daily averages, not guarantees about individual stages.
export function suggest(route: Distance, prefs: TravelProfile, learned?: Habits): Suggestion {
  const h = prefs.learn && prefs.loaded === learned?.loaded ? learned : undefined;
  const result: Suggestion = {};
  const stay = prefs.stay ?? h?.stay;
  const limit = prefs.limit ?? h?.limit;
  if (stay) result.stay = stay;
  if (limit !== undefined) result.limit = limit;
  const up = route.ascentM;
  const effort = rideEffort({ km: route.lengthKm, up: up ?? 0 });
  let ratio = 0;
  if (h && h.count >= 3) {
    ratio = up === null ? route.lengthKm / h.km! : effort / h.effort!;
    if (up !== null) result.minutes = Math.round(effort * h.rate!);
  }
  if (prefs.km) ratio = route.lengthKm / prefs.km;
  if (prefs.up && up !== null) ratio = Math.max(ratio, up / prefs.up);
  if (ratio > MAX_RIDING_DAYS) result.tooLong = true;
  else if (ratio > 0) result.days = Math.ceil(ratio);
  return result;
}
