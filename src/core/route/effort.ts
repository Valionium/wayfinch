// The on-road screen needs effort and climbing even when no trip editor is loaded.
import type { Route } from '../types.ts';
import { trackParts } from './sections.ts';
import { distanceSamples, smoothedHeights } from './smooth.ts';
import { simplifyProfile } from './simplify.ts';
import { ASCENT_THRESHOLD_M } from './ascent.ts';

/**
 * Why stages are split by distance: the route has no climbing figure ('missing-climbing'), its height profile is
 * incomplete ('missing-profile'), or it has a climbing total that the profile cannot place ('unlocated-climbing').
 */
export type StageFallback = 'missing-climbing' | 'missing-profile' | 'unlocated-climbing';

export const LOAD_PENALTY = 0.82;
export const CLIMB_COST_KM = 4;

/** The climbing of a stage as shown: to 10 m. */
export const shownAscentM = (m: number): number => Math.round(m / 10) * 10;

export type Sample = { kmExact: number; elev: number | null; upExact: number | null; effortExact: number };

type Totals = Pick<Route, 'lengthKm' | 'ascentM'>;

function effortTotals(route: Totals) {
  const distance = Math.max(0, route.lengthKm);
  const ascent = route.ascentM !== null && Number.isFinite(route.ascentM) ? Math.max(0, route.ascentM) : null;
  const equivalent = ((ascent ?? 0) * CLIMB_COST_KM) / 100;
  return { distance, ascent, equivalent, effective: distance + equivalent };
}

/**
 * The route's effort profile: distance plus climbing, by kilometre. Stages split it evenly, and the pace function
 * (engines/pace.ts) reads riding time from it, so a stage's hours and the time to ride it are one figure.
 */
export function effortProfile(route: Route): { samples: Sample[]; effective: number; fallback: StageFallback | null; localClimbing: boolean; ascent: number | null } {
  const { distance, ascent, equivalent, effective } = effortTotals(route);

  // The profile is the route thinned to 2,000 points, as in Load Check, whose profile holds its heights in whole metres
  // (gpxProfileFrom rounds them once the climbing total is known): so both apps end the days at the same place (DF-01).
  const profile = simplifyProfile(route.points.map((p) => ({ ...p, ele: p.ele === null ? null : Math.round(p.ele) })));
  const base = distanceSamples(profile, distance);
  let fallback: StageFallback | null = null;
  const gains: number[] = [];
  let up = 0;
  const complete = base.length >= 2 && base.every((p) => p.ele !== null && Number.isFinite(p.ele));
  if (ascent === null) fallback = 'missing-climbing';
  else if (!complete) fallback = 'missing-profile';
  else if (ascent > 0) {
    // Reset the smoothing window and reference height at gaps, but keep the running total.
    for (const section of trackParts({ points: base })) {
      const heights = smoothedHeights(section.map((p) => ({ kmExact: p.kmExact, elev: p.ele as number })));
      let reference = heights[0]!;
      for (const h of heights) {
        if (h > reference + ASCENT_THRESHOLD_M) {
          up += h - reference;
          reference = h;
        } else if (h < reference) reference = h;
        gains.push(up);
      }
    }
    if (!up) fallback = 'unlocated-climbing';
  }
  const localClimbing = ascent !== null && fallback === null;

  const samples: Sample[] = base.map((p, i) => {
    const upExact = localClimbing ? (up > 0 ? (gains[i]! / up) * ascent : 0) : null;
    const climbKm = localClimbing ? (upExact! * CLIMB_COST_KM) / 100
      : distance > 0 ? (p.kmExact / distance) * equivalent
      : base.length > 1 ? (i / (base.length - 1)) * equivalent : 0;
    return { kmExact: p.kmExact, elev: p.ele, upExact, effortExact: p.kmExact + climbKm };
  });
  return { samples, effective, fallback, localClimbing, ascent };
}

export type Pace = 'steady' | 'sporting' | 'hard';
export const PACE_HOURS: Record<Pace, number> = { steady: 4, sporting: 6, hard: 8 };

export const daysFor = (effective: number, loadedKph: number, pace: Pace) =>
  Math.max(1, Math.ceil(effective / (PACE_HOURS[pace] * loadedKph)));

/** Choosing the day count needs the totals only. Build the detailed profile once, when splitting the days. */
export const ridingDaysFor = (route: Totals, flatKph: number, pace: Pace): number =>
  daysFor(effortTotals(route).effective, flatKph * LOAD_PENALTY, pace);

/** Legacy trips have a riding stage on every day. */
export const nightsFor = (route: Totals, flatKph: number, pace: Pace): number =>
  ridingDaysFor(route, flatKph, pace) - 1;
