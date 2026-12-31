// Places matched to the route (spec sections 4.5 and 6.0): one route kilometre per pass within the place's category
// radius; passes closer than twice the radius are one pass.
import { buildSegmentIndex, segmentsNear, type SegmentIndex } from '../geo/index.ts';
import type { LatLng } from '../geo/haversine.ts';
import { passesOf, projectOnSegment, type Projection } from '../geo/project.ts';
import type { PackRescuePoint, TileContent } from '../places/types.ts';
import type { Place, PlaceKind, RescuePoint, Roof, Route, RouteMatch } from '../types.ts';

/**
 * Section 6.0's radii in kilometres. Shelters take Sleep's 3 km (lean-tos and basic huts) and Emergency's 3 km
 * (weather shelters); rain plans and the Shelter chip read only those within 300 m from `offRouteM`.
 */
const RADIUS_KM: Record<PlaceKind, number> = {
  water: 1, shop: 1, cafe: 1, fuel_shop: 1, ice_cream: 1, toilets: 1,
  restaurant: 0.6, drink: 0.6,
  campsite: 3, shelter: 3, hut: 3, lodging: 3,
  bike_shop: 5, pharmacy: 5, settlement: 5,
  repair_station: 2, air: 2,
  station: 10, hospital: 20,
};

export const radiusKmFor = (place: Place): number => RADIUS_KM[place.kind];

/** Merges passes closer than `mergeKm` of route into the closest of them. `passes` must be in route order. */
function merged(passes: Projection[], mergeKm: number): Projection[] {
  const out: Projection[] = [];
  let previousKm = -Infinity;
  for (const q of passes) {
    const last = out[out.length - 1];
    if (last && q.km - previousKm < mergeKm) {
      if (q.offKm < last.offKm) out[out.length - 1] = q;
    } else out.push(q);
    previousKm = q.km;
  }
  return out;
}

/** Keep the nearest point of each pass, merging nearby approaches (section 4.5). */
export function nearbyPasses(idx: SegmentIndex, route: Route, point: LatLng, radius: number, skipBreaks = false): Projection[] {
  const candidates = segmentsNear(idx, point, radius);
  // segmentsNear can fall back to all segments, including breaks omitted from the index.
  const segments = skipBreaks ? candidates.filter((i) => route.points[i]!.km < route.points[i + 1]!.km) : candidates;
  const within = segments.map((i) => projectOnSegment(point, route, i)).filter((q) => q.offKm <= radius);
  return merged(passesOf(within, point, route, radius), 2 * radius);
}

const ROOF_SEARCH_KM = 0.31; // a little over the 300 m of section 6.0: coverAt holds the limit, on the rounded distance
const roofIndexes = new WeakMap<Route, SegmentIndex>();
const roofMatches = new WeakMap<Roof[], { route: Route; list: RoofMatch[] }>();
// The app reads its inputs afresh for each screen, so the same roofs and route come as new objects every time. Their geometry is
// matched once for what they are (the route's id and each roof's place), and only who is who is redone (PERF-SCREEN).
type RoofPass = { at: number; km: number; offRouteM: number };
const roofPassesByContent = new Map<string, RoofPass[]>();
const ROOF_CONTENT_MAX = 4;

function roofsKey(roofs: Roof[], route: Route): string | null {
  if (typeof route.id !== 'string' || route.id === '') return null;
  let h = 0x811c9dc5;
  const mix = (x: string): void => { for (let i = 0; i < x.length; i++) h = Math.imul(h ^ x.charCodeAt(i), 0x01000193) >>> 0; };
  for (const r of roofs) mix(`${r.lat},${r.lon};`);
  return `${route.id}|${route.points.length}|${route.lengthKm}|${roofs.length}|${h}`;
}

export type RoofMatch = { roof: Roof; km: number; offRouteM: number };

/** Roofs have no id and come as a layer: one route kilometre per pass, kept for each list of roofs and route. */
export function matchRoofs(roofs: Roof[], route: Route): RoofMatch[] {
  const kept = roofMatches.get(roofs);
  if (kept?.route === route) return kept.list;
  const key = roofsKey(roofs, route);
  const known = key === null ? undefined : roofPassesByContent.get(key);
  if (known) {
    const list = known.map((q) => ({ roof: roofs[q.at]!, km: q.km, offRouteM: q.offRouteM }));
    roofMatches.set(roofs, { route, list });
    return list;
  }
  let idx = roofIndexes.get(route);
  if (!idx) {
    idx = buildSegmentIndex(route);
    roofIndexes.set(route, idx);
  }
  const list: RoofMatch[] = [];
  const passes: RoofPass[] = [];
  roofs.forEach((roof, at) => {
    if (!(Math.abs(roof.lat) <= 90 && Math.abs(roof.lon) <= 180)) return; // written so that NaN fails
    for (const q of nearbyPasses(idx, route, roof, ROOF_SEARCH_KM)) {
      const offRouteM = Math.round(q.offKm * 1e6) / 1e3;
      list.push({ roof, km: q.km, offRouteM });
      passes.push({ at, km: q.km, offRouteM });
    }
  });
  roofMatches.set(roofs, { route, list });
  if (key !== null) {
    if (roofPassesByContent.size >= ROOF_CONTENT_MAX) roofPassesByContent.clear();
    roofPassesByContent.set(key, passes);
  }
  return list;
}

export function matchPlaces(places: Place[], route: Route, idx: SegmentIndex): RouteMatch[] {
  const out: RouteMatch[] = [];
  for (const place of places) {
    for (const q of nearbyPasses(idx, route, place, radiusKmFor(place))) {
      out.push({ placeId: place.id, km: q.km, offRouteM: Math.round(q.offKm * 1e6) / 1e3 });
    }
  }
  return out;
}

const RESCUE_ROUTE_KM = 0.3;

/**
 * Adds a rescue point's route kilometres: one per pass within 300 m (section 6.9), for preparation. Points stored further
 * off (up to 3 km) stay in the list with no kilometre.
 */
export function matchRescuePoints(points: PackRescuePoint[], route: Route): RescuePoint[] {
  const idx = buildSegmentIndex(route);
  return points.map((p) => {
    if (!(Math.abs(p.lat) <= 90 && Math.abs(p.lon) <= 180)) return { ...p, kms: [] }; // written so that NaN fails
    return { ...p, kms: nearbyPasses(idx, route, p, RESCUE_ROUTE_KM).map((q) => q.km) };
  });
}

/** How far off the route a rescue point is still kept (section 6.9). */
const RESCUE_KEEP_KM = 3;

function within(idx: SegmentIndex, route: Route, p: LatLng, km: number): boolean {
  return segmentsNear(idx, p, km).some(s => projectOnSegment(p, route, s).offKm <= km);
}

// A rider away from the track can still ask for the closest town or shelter.
export const keepOffRoute = (p: Place) => p.kind === 'settlement' || p.kind === 'shelter';

/** Reject distant rows before IndexedDB sees them. Use the same radii as the full
 * pass matcher, but stop at the first qualifying segment. Always use the entire
 * route, even when only some stages have been downloaded. */
export function routeTile(route: Route, idx: SegmentIndex, tile: TileContent): TileContent {
  return {
    places: tile.places.filter(p => keepOffRoute(p) || within(idx, route, p, radiusKmFor(p))),
    roofs: tile.roofs.filter(r => within(idx, route, r, ROOF_SEARCH_KM)),
    rescuePoints: tile.rescuePoints.filter(p => within(idx, route, p, RESCUE_KEEP_KM)),
  };
}

/** The rescue points worth storing for a route: those within 3 km of it, with their route kilometres. */
export function rescuePointsNear(points: PackRescuePoint[], route: Route): RescuePoint[] {
  const idx = buildSegmentIndex(route);
  const near = points.filter((p) => within(idx, route, p, RESCUE_KEEP_KM));
  return matchRescuePoints(near, route);
}
