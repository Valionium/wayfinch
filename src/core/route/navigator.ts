import { pointAtRouteKm } from '../geo/project.ts';
import type { RouteStop } from '../screen/route-stops.ts';
import type { TourCheck } from '../screen/tour-check.ts';
import type { GpxStop, Route, RoutePoint } from '../types.ts';
import { isSectionBreak } from './sections.ts';
import { stopsInOrder } from './stop-order.ts';

export type NavStop = GpxStop & { km: number; key: string; source: string; other?: number[] };

/** Repeated passes keep their own route km. An unmatched personal stop may accompany
 * the whole track, but is never assigned to a day or used for a detour. */
export function navigationStops(route: Route, stops: RouteStop[], check: TourCheck | null | undefined, day: number,
  say: (text: string) => string): NavStop[] {
  const stage = route.stages[day - 1];
  const here = (km: number) => !stage || (km >= stage.startKm && (km < stage.endKm || (day === route.stages.length && km <= stage.endKm)));
  const out = new Map<string, NavStop>();
  const add = (point: { lat: number; lon: number; name: string | null }, km: number, source: string, other?: number[]) => {
    const { lat, lon } = point;
    if (!here(km) || !Number.isFinite(lat) || Math.abs(lat) > 90 || !Number.isFinite(lon) || Math.abs(lon) > 180) return;
    const name = point.name || say(source === 'GPX' ? 'Unnamed stop' : source);
    const key = JSON.stringify([lat, lon, km, name]);
    out.set(key, { name, lat, lon, key, km, source: say(source), other });
  };
  for (const s of stops) if (s.spot) add(s.spot, s.km, s.kind === 'water' ? 'Water stop' : 'Food stop');
  if (route.gpxStops?.length) for (const { stop, passes } of stopsInOrder(route, 0)) {
    const matches = passes.map((p) => p.km).filter(here);
    add(stop, matches[0] ?? Infinity, 'GPX', matches.slice(1));
  }
  for (const s of check?.later?.stops ?? []) add(s, s.km, s.word);
  if (check?.at) add({ ...check.at, name: check.at.name || say(check.at.word) }, check.at.km, 'Tour check');
  return [...out.values()].sort((a, b) => a.km - b.km);
}

/** Slice the saved track, including a common boundary if a night falls between two points. */
export function routePart(route: Route, from: number, to: number): RoutePoint[] {
  const points: RoutePoint[] = [];
  for (const p of route.points) {
    if (p.km < from || p.km > to) continue;
    // At a gap, keep the recordings on this day's side, including repeated heights at the same spot.
    const previous = points.at(-1);
    if (previous && from < to && isSectionBreak(previous, p)) {
      if (p.km === to) break;
      if (p.km === from) points.length = 0;
    }
    points.push(p);
  }
  const edge = (km: number) => ({ ...pointAtRouteKm(route, km), km, ele: null });
  if (points[0]?.km !== from) points.unshift(edge(from));
  if (points.at(-1)?.km !== to) points.push(edge(to));
  if (points.length === 1) points.push(points[0]!);
  return points;
}

// GPX 1.1 uses xsd:decimal (no exponent) and the upper longitude bound is exclusive.
const decimal = (n: number) => String(n).includes('e') ? n.toFixed(12) : String(n);
const coords = (p: { lat: number; lon: number }) => `lat="${decimal(p.lat)}" lon="${decimal(p.lon === 180 ? -180 : p.lon)}"`;
const label = (name: string) => '<name>' + name.replace(/[^\t\n\r\u0020-\uD7FF\uE000-\uFFFD\u{10000}-\u{10FFFF}]/gu, '')
  .replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;') + '</name>';

/** Only the intended line and selected original locations, never an invented path to a waypoint. */
export function navigatorGpx(name: string, points: RoutePoint[], stops: (GpxStop & { km: number })[]): string {
  const out = ['<?xml version="1.0" encoding="UTF-8"?>',
    '<gpx version="1.1" creator="Wayfinch" xmlns="http://www.topografix.com/GPX/1/1">'];
  for (const s of [...stops].sort((a, b) => a.km - b.km)) out.push(`<wpt ${coords(s)}>${label(s.name)}</wpt>`);
  out.push('<trk>', label(name), '<trkseg>');
  for (const [i, p] of points.entries()) {
    if (i > 0 && isSectionBreak(points[i - 1]!, p)) out.push('</trkseg>', '<trkseg>');
    out.push(`<trkpt ${coords(p)}` + (p.ele === null ? '/>' : `><ele>${decimal(p.ele)}</ele></trkpt>`));
  }
  out.push('</trkseg></trk></gpx>');
  return out.join('\n');
}
