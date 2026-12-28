import { addDaysIso } from '../answers/time.ts';
import type { SavedJourney } from './journey-record.ts';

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
  return { start, count, end: date(count - 1), index, date, current, stage: at(current), tomorrow: at(current + 1), next };
}

export function rideDates(plan: Plan) {
  const c = travel(plan);
  return plan.journey?.days && plan.route.stages.map((_, i) => c.date(c.index(i + 1)));
}
