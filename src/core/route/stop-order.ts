import { buildSegmentIndex } from '../geo/index.ts';
import { nearbyPasses } from './matches.ts';
import type { GpxStop, Route } from '../types.ts';

// For display only. Do not mix a GPX label with verified place kinds, opening hours or water data.
const NEAR_KM = 1;
type Pass = { km: number; offKm: number };
type Visit = { stop: GpxStop; passes: Pass[]; pass: Pass | undefined; behind: boolean };

export function stopsInOrder(route: Route, fromKm: number): Visit[] {
  const index = buildSegmentIndex(route, true);
  const visits = (route.gpxStops ?? []).map((stop) => {
    const passes = nearbyPasses(index, route, stop, NEAR_KM, true);
    const pass = passes.find((p) => p.km >= fromKm) ?? passes.at(-1);
    return { stop, passes, pass, behind: !!pass && pass.km < fromKm };
  });
  const rank = (v: Visit) => !v.pass ? 2 : v.behind ? 1 : 0;
  return visits.sort((a, b) => rank(a) - rank(b) || (a.pass?.km ?? 0) - (b.pass?.km ?? 0));
}
