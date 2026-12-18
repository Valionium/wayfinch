import { savedCovers } from '../engines/covers.ts';
import { isFoodPlace } from '../engines/leaveby.ts';
import type { LatLng } from '../geo/haversine.ts';
import { projectOnSegment } from '../geo/project.ts';
import type { Route, RoutePoint, ScreenInputs, Trip } from '../types.ts';
import { dayStopOf } from './day-stops.ts';
import { stopsInOrder } from './stop-order.ts';

export type Supplies = 'food' | 'water';
export type MapStop = LatLng & {
  km: number; kind: Supplies | 'gpx' | 'night' | 'alternative'; name: string | null; offM: number; closed?: true;
};
export type Town = LatLng & { name: string };
export type SavedMap = Pick<ScreenInputs, 'matches' | 'places' | 'savedKm'>;

// Keep one tap target for nearby points. Recompute in screen space on zoom,
// never merge the underlying visits or remove them from the stop selector.
export function markerGroups(points: { x: number; y: number }[], width: number, height: number): number[][] {
  const groups: number[][] = [];
  points.forEach(({ x, y }, i) => {
    if (x < -12 || y < -12 || x > width + 12 || y > height + 12) return;
    const near = groups.find(([first]) => {
      const p = points[first!]!;
      return (x - p.x) ** 2 + (y - p.y) ** 2 < 46 ** 2;
    });
    if (near) near.push(i);
    else groups.push([i]);
  });
  return groups;
}

// Scrubbing the profile calls this on every movement, even on a long track.
export function atKm(route: Route, km: number): RoutePoint {
  const pts = route.points;
  let lo = 0;
  let hi = pts.length - 1;
  while (hi > lo + 1) {
    const mid = (lo + hi) >> 1;
    if (pts[mid]!.km < km) lo = mid;
    else hi = mid;
  }
  const a = pts[lo]!;
  const b = pts[hi]!;
  if (km <= a.km) return a;
  if (km >= b.km) return b;
  const t = (km - a.km) / (b.km - a.km);
  return {
    km, lat: a.lat + (b.lat - a.lat) * t, lon: a.lon + (b.lon - a.lon) * t,
    ele: a.ele === null || b.ele === null ? null : a.ele + (b.ele - a.ele) * t,
  };
}

// A view only. Profile distances start at zero, while stop labels always use trip kilometres.
export function mapSection(route: Route, from: number, to: number): Route {
  if (from === 0 && to === route.lengthKm) return route;
  const points = [atKm(route, from)];
  for (const p of route.points) {
    if (p.km === from) points[0] = p;
    else if (p.km > from && p.km < to) points.push(p);
  }
  points.push(atKm(route, to));
  return { ...route, points: points.map((p) => ({ ...p, km: p.km - from })), lengthKm: to - from };
}

// A change of coordinates without any distance is a GPX section boundary.
function isBreak(a: RoutePoint, b: RoutePoint) {
  return a.km === b.km && (a.lat !== b.lat || a.lon !== b.lon);
}

export function trackParts(route: Route): RoutePoint[][] {
  const parts: RoutePoint[][] = [];
  route.points.forEach((point, i, points) => {
    if (!i || isBreak(points[i - 1]!, point)) parts.push([]);
    parts.at(-1)!.push(point);
  });
  return parts;
}

export function nearestKm(route: Route, point: LatLng): number {
  let best = Infinity;
  let km = 0;
  for (let i = 0; i + 1 < route.points.length; i++) {
    if (route.points[i]!.km === route.points[i + 1]!.km) continue;
    const pass = projectOnSegment(point, route, i);
    if (pass.offKm < best) { best = pass.offKm; km = pass.km; }
  }
  return km;
}

export function sectionStops(trip: Pick<Trip, 'route' | 'stops'>, from: number, to: number, saved?: SavedMap) {
  const { route } = trip;
  const stops: MapStop[] = [];
  const towns = new Map<string, Town>();
  const inRange = (km: number) => km >= from && km <= to;
  if (route.gpxStops?.length) {
    for (const { stop, passes } of stopsInOrder(route, from)) {
      for (const { km, offKm } of passes) {
        if (inRange(km)) stops.push({ ...stop, kind: 'gpx', km, offM: offKm * 1000 });
      }
    }
  }
  const places = new Map(saved?.places.map((p) => [p.id, p]));
  for (const { placeId, km, offRouteM } of saved?.matches ?? []) {
    const p = places.get(placeId);
    if (!p || !inRange(km) || ['private', 'no'].includes(p.tags['access'] ?? '')) continue;
    if (p.kind === 'settlement' && p.name) towns.set(placeId, { name: p.name, lat: p.lat, lon: p.lon });
    const kind = p.kind === 'water' && p.waterClass === 'A' ? 'water' : isFoodPlace(p) ? 'food' : null;
    if (kind) stops.push({ kind, km, offM: offRouteM, lat: p.lat, lon: p.lon, name: p.name });
  }
  route.stages.forEach((stage, i) => {
    const bed = dayStopOf(trip, i);
    if (!bed?.placeId || !inRange(stage.endKm)) return;
    const p = places.get(bed.placeId);
    const match = saved?.matches.find((m) => m.placeId === bed.placeId && Math.abs(m.km - bed.km) < 0.001);
    const { lat, lon } = p && match ? p : atKm(route, stage.endKm);
    stops.push({ kind: 'night', km: stage.endKm, offM: match?.offRouteM ?? 0, lat, lon, name: bed.name ?? bed.town, closed: bed.closed });
  });
  stops.sort((a, b) => a.km - b.km);
  return { stops, ...supplyGaps(route, stops, from, to, saved), towns: [...towns.values()] };
}

/** Reuse the same sorted visits for a whole-trip map and each day's packing estimates. */
export function supplyGaps(route: Route, stops: MapStop[], from: number, to: number, saved?: SavedMap) {
  const longest = (kind: Supplies) => {
    let gap = { from, to: from };
    let last = from;
    for (const stop of stops) {
      if (stop.km > to) break;
      if (stop.km < from || stop.kind !== kind) continue;
      if (stop.km - last > gap.to - gap.from) gap = { from: last, to: stop.km };
      last = stop.km;
    }
    return to - last > gap.to - gap.from ? { from: last, to } : gap;
  };
  const split = route.points.some((p, i, pts) => i > 0 && p.km > from && p.km < to && isBreak(pts[i - 1]!, p));
  const gaps = !split && saved && savedCovers(saved, from, to) ? { water: longest('water'), food: longest('food') } : null;
  return { gaps, split };
}
