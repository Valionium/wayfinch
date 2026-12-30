import type { Trip } from '../types.ts';
import { addDaysIso } from '../answers/time.ts';
import type { SavedJourney } from './journey-record.ts';

export function startOn(trip: Pick<Trip, 'journey' | 'startTime'>, date: string) {
  return trip.journey?.starts?.[date] ?? trip.startTime;
}

type Plan = { departureDate: string | null; journey?: SavedJourney; route: { stages: readonly unknown[] } };

/** Calendar indices are zero-based, stage numbers start at one. Without dates the order still applies. */
export function travel(plan: Plan, today?: string) {
  const days = plan.journey?.days;
  const count = days?.length ?? Math.max(1, plan.route.stages.length);
  const rides = days?.flatMap((d, i) => d.ride ? [i] : []);
  const index = (stage: number) => rides?.[stage - 1] ?? stage - 1;
  const start = plan.departureDate && addDaysIso(plan.departureDate, -index(1));
  const date = (i: number) => start && addDaysIso(start, i);
  const current = start && today ? Math.round((Date.parse(today) - Date.parse(start)) / 86400000) : -1;
  const at = (i: number) => rides ? rides.indexOf(i) + 1 : i >= 0 && i < count ? i + 1 : 0;
  const next = rides ? rides.findIndex(i => i > current) + 1 : at(current + 1);
  return { start, count, end: date(count - 1), index, number: (stage: number) => index(stage) + 1, at, date, current, stage: at(current), tomorrow: at(current + 1), next };
}

export function rideDates(plan: Plan) {
  const c = travel(plan);
  return plan.journey?.days && plan.route.stages.map((_, i) => c.date(c.index(i + 1)));
}

/** Water for consecutive nights at the same stop. Other cards need tonight only. */
export function campNights(trip: Trip, date: string, offset = 0, all = false) {
  const days = trip.journey?.days;
  if (!days || !trip.departureDate) return Number(trip.stay !== 'accommodation');
  let i = travel(trip, date).current + offset, n = 0;
  while (i >= 0 && i < days.length - 1) {
    const kind = days[i]!.night?.kind ?? trip.stay;
    if (kind === 'mixed' || kind === 'camping') n++;
    if (!all || days[++i]!.ride) break;
  }
  return n;
}

export const legacyPacking = (trip: Trip) =>
  !trip.journey?.days?.some(d => !d.ride || (d.night?.kind && d.night.kind !== trip.stay));
