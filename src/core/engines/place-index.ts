import type { Place, PlaceHours, RouteMatch, ScreenInputs } from '../types.ts';

/** One pass of a place along the route, with readable figures. */
export type Pass = { place: Place; match: RouteMatch };

// Every engine of one screen asks for the same passes and hours (PERF-SCREEN): worked out once per pair of lists, frozen, so no
// caller can change what the next one reads.
const PASSES = new WeakMap<readonly unknown[], WeakMap<readonly unknown[], readonly Pass[]>>();

export function passesOf(f: Pick<ScreenInputs, 'places' | 'matches'>): readonly Pass[] {
  const kept = PASSES.get(f.places)?.get(f.matches);
  if (kept) return kept;
  const byId = new Map(f.places.map((p) => [p.id, p]));
  const out: Pass[] = [];
  for (const match of f.matches) {
    const place = byId.get(match.placeId);
    if (place && Number.isFinite(match.km) && match.offRouteM >= 0 && match.offRouteM < Infinity) out.push({ place, match });
  }
  const frozen = Object.freeze(out);
  let inner = PASSES.get(f.places);
  if (!inner) PASSES.set(f.places, (inner = new WeakMap()));
  inner.set(f.matches, frozen);
  return frozen;
}

const HOURS = new WeakMap<readonly unknown[], (id: string) => PlaceHours | undefined>();

export const hoursIndex = (f: Pick<ScreenInputs, 'hours'>): ((id: string) => PlaceHours | undefined) => {
  const kept = HOURS.get(f.hours);
  if (kept) return kept;
  const map = new Map(f.hours.map((h) => [h.placeId, h]));
  const look = (id: string): PlaceHours | undefined => map.get(id);
  HOURS.set(f.hours, look);
  return look;
};
