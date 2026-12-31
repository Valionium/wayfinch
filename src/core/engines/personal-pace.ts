import { CLIMB_COST_KM } from '../route/effort.ts';
import type { Route } from '../types.ts';
import { BREAKS, effortBetween } from './pace.ts';

export type RideDay = { date: string; km: number; up: number; minutes: number; loaded: boolean };

export const rideEffort = (r: Pick<RideDay, 'km' | 'up'>) => r.km + r.up * CLIMB_COST_KM / 100;

export function recentRides(history: RideDay[], loaded: boolean, through: string) {
  return history.filter(r => r.loaded === loaded && r.date <= through)
    .sort((a, b) => b.date.localeCompare(a.date)).slice(0, 12);
}

// A rider's minutes already include the effect of luggage. Applying the planner's
// standard load penalty here would count it twice. Give each day one vote.
export function forecast(route: Route, history: RideDay[], loaded: boolean, today: string) {
  const rates = recentRides(history, loaded, today)
    .map(r => r.minutes / rideEffort(r)).sort((a, b) => a - b);
  const count = rates.length;
  if (!count) return null;
  const mid = Math.floor(count / 2);
  const rate = (rates[mid]! + rates[Math.floor((count - 1) / 2)]!) / 2;
  const effort = route.stages.map(s => effortBetween(route, s.startKm, s.endKm));
  const total = effort.reduce((a, b) => a + b, 0);
  const minutes = total * rate;
  // Trim one quarter at each end. This describes the observed spread, not
  // a confidence interval. Show it only once there are at least four days.
  const trim = Math.floor(count / 4);
  const range = trim ? [total * rates[trim]!, total * rates[count - 1 - trim]!] as const : null;
  return { count, minutes, withBreaks: minutes * BREAKS, range, days: effort.map(n => n * rate) };
}
