import type { Trip, TripStop, TripStops } from '../types.ts';
import { lineAt, MIN_DAY_KM } from './day-stops.ts';
import { effortProfile } from './stages.ts';

export type Replan = { day: number; distanceKm: number; extraDays: number };
export type ReplanProblem = 'day' | 'distance' | 'stop' | 'short' | 'route' | 'unchanged';

const empty = (km: number): TripStop => ({ km, placeId: null, by: 'auto', name: null, town: null });
const at = (s: TripStop | undefined, km: number) => s && Math.abs(s.km - km) <= 1e-6 ? s : empty(km);

/** Distance is from this day's start, not from the start of the track.
 * Keep earlier actual ends and future rider choices on their original night.
 * Split each intervening stretch by the same effort profile as the route planner. */
export function redistribute(trip: Trip, request: Replan): TripStops | ReplanProblem {
  const { day, distanceKm, extraDays } = request;
  const { route } = trip;
  const stage = route.stages[day - 1];
  const count = route.stages.length + extraDays;
  const held = trip.stops?.routeId === route.id ? trip.stops : undefined;
  if (!stage || !Number.isInteger(day) || day < (held?.fixedThrough ?? 1)
    || !Number.isInteger(extraDays) || extraDays < 0 || count > 31 || count <= day) return 'day';
  const end = stage.startKm + distanceKm;
  if (!Number.isFinite(end) || distanceKm < MIN_DAY_KM || end >= route.lengthKm) return 'distance';
  const { samples } = effortProfile(route);
  if (samples.length < 2) return 'route';
  const effort = (km: number) => lineAt(samples, 'kmExact', km).effortExact;
  const basis = route.stages.slice(0, day - 1).map(s => s.endKm);
  basis.push(end);
  const days = basis.map((km, i) => at(held?.days[i], km));
  let start = end;
  for (let n = day + 1; n <= count; n++) {
    const d = held?.days[n - 1];
    if (n !== count && (!d || d.by !== 'rider' || d.placeId === null)) continue;
    const target = n === count ? route.lengthKm : d!.km;
    const span = n - basis.length;
    const fixed = n !== count;
    if (!Number.isFinite(target) || target > route.lengthKm || target - start < MIN_DAY_KM * span)
      return fixed ? 'stop' : 'short';
    const from = effort(start);
    const step = (effort(target) - from) / span;
    for (let part = 1; part <= span; part++) {
      const km = part === span ? target : lineAt(samples, 'effortExact', from + step * part).kmExact;
      if (km - basis[basis.length - 1]! < MIN_DAY_KM - 1e-6) return fixed ? 'stop' : 'short';
      if (part === span && !fixed) break;
      const previous = held?.days[basis.length];
      basis.push(km);
      days.push(previous?.by === 'rider' ? { ...previous, km } : empty(km));
    }
    start = target;
  }
  return { routeId: route.id, basis, days, fixedThrough: day };
}
