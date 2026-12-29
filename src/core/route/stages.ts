// Daily stages, ported from Load Check's planRoute, stageEffortIndex and nightStops (spec section 7.1, same constants):
// loaded speed = flat speed x 0.82; effort km = distance + 4 km per 100 m of climbing; riding hours per day steady 4,
// sporting 6, hard 8; stage ends at equal effort.
import type { Km, Route, Stage } from '../types.ts';
import { daysFor, effortProfile, LOAD_PENALTY, type Pace, type StageFallback } from './effort.ts';
export { nightsFor, ridingDaysFor, PACE_HOURS, type Pace, effortProfile, LOAD_PENALTY, CLIMB_COST_KM, shownAscentM, type Sample, type StageFallback } from './effort.ts';

export type StagePlan = Stage[] & {
  basis: 'effort' | 'distance';
  fallback: StageFallback | null;
  /** Loaded speed, km/h: the flat speed x 0.82. */
  loadedKph: number;
  /** Distance plus 4 km per 100 m of climbing. */
  effectiveKm: number;
  /** The nights this pace suggests for this route (riding days minus one). */
  suggestedNights: number;
};

export const MAX_RIDING_DAYS = 31;

type Point = { kmExact: number; upExact: number | null; effortExact: number };

/** The stage model's line at a kilometre (`kmExact`) or at an effort (`effortExact`), each figure worked out between its samples. */
export function lineAt(samples: Point[], key: 'kmExact' | 'effortExact', v: number): Point {
  const last = samples[samples.length - 1]!;
  if (v <= samples[0]![key]) return samples[0]!;
  if (v >= last[key]) return last;
  let lo = 0;
  let hi = samples.length - 1;
  while (lo + 1 < hi) {
    const mid = (lo + hi) >> 1;
    if (samples[mid]![key] < v) lo = mid; else hi = mid;
  }
  const a = samples[lo]!;
  const b = samples[hi]!;
  const span = b[key] - a[key];
  const f = span > 0 ? (v - a[key]) / span : 0;
  const along = (k: 'kmExact' | 'effortExact'): number => (k === key ? v : a[k] + (b[k] - a[k]) * f);
  return { kmExact: along('kmExact'), upExact: a.upExact !== null && b.upExact !== null ? a.upExact + (b.upExact - a.upExact) * f : null, effortExact: along('effortExact') };
}

function stageBetween(day: number, previous: Point, here: Point, loadedKph: number): Stage {
  return {
    day, startKm: previous.kmExact, endKm: here.kmExact,
    ridingHours: Math.max(0, here.effortExact - previous.effortExact) / loadedKph,
    ascentM: here.upExact === null ? null : previous.upExact === null ? 0 : Math.max(0, here.upExact - previous.upExact),
  };
}

/** The stages ending at `ends` (one per intermediate riding stop, in order), worked out as planStages works out its own. */
export function stagesEndingAt(route: Route, ends: Km[], flatKph: number): Stage[] {
  const loadedKph = flatKph * LOAD_PENALTY;
  const { samples } = effortProfile(route);
  if (samples.length === 0) return [];
  const at = (km: Km): Point => lineAt(samples, 'kmExact', km);
  const points = [samples[0]!, ...ends.map(at), samples[samples.length - 1]!];
  return points.slice(1).map((here, i) => stageBetween(i + 1, points[i]!, here, loadedKph));
}

export type RidingPace = { flatKph: number; pace: Pace };

/** Compatibility for the existing nights setting, including its original clipping behaviour. */
export function planStages(route: Route, o: RidingPace & { nights: number }): StagePlan {
  const ridingDays = Math.max(1, Math.min(MAX_RIDING_DAYS, Math.trunc(Number.isFinite(o.nights) ? o.nights : 0) + 1));
  return planRidingStages(route, { flatKph: o.flatKph, pace: o.pace, ridingDays });
}

/** Only days on the bike split the effort. Never silently drop a day from an explicit plan. */
export function planRidingStages(route: Route, o: RidingPace & { ridingDays: number }): StagePlan {
  const { ridingDays } = o;
  if (!Number.isInteger(ridingDays) || ridingDays < 1 || ridingDays > MAX_RIDING_DAYS) throw new RangeError('ridingDays');
  const loadedKph = o.flatKph * LOAD_PENALTY;
  const { samples, effective, fallback, localClimbing, ascent } = effortProfile(route);
  const suggestedDays = daysFor(effective, loadedKph, o.pace);
  const stages: Stage[] = [];
  if (samples.length === 0) {
    for (let n = 1; n <= ridingDays; n++) stages.push({ day: n, startKm: 0, endKm: 0, ridingHours: 0, ascentM: null });
  } else {
    let previous: Point = samples[0]!;
    for (let n = 1; n <= ridingDays; n++) {
      const here = n === ridingDays ? samples[samples.length - 1]! : lineAt(samples, 'effortExact', (effective * n) / ridingDays);
      stages.push(stageBetween(n, previous, here, loadedKph));
      previous = here;
    }
  }
  return Object.assign(stages, {
    basis: localClimbing && (ascent ?? 0) > 0 ? ('effort' as const) : ('distance' as const),
    fallback, loadedKph, effectiveKm: effective, suggestedNights: suggestedDays - 1,
  });
}

