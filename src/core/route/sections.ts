import type { RoutePoint } from '../types.ts';

/** A change of location without distance identifies a gap. Coincident ends need the explicit marker. */
export function isSectionBreak(a: RoutePoint, b: RoutePoint): boolean {
  return a.km === b.km && (b.break === true || a.lat !== b.lat || a.lon !== b.lon);
}

/** Keep trip kilometres on both sides of each gap. Most routes need no copy. */
export function trackParts<T extends RoutePoint>({ points }: { points: T[] }): T[][] {
  if (!points.length) return [];
  const parts: T[][] = [];
  let start = 0;
  for (let i = 1; i < points.length; i++) {
    if (!isSectionBreak(points[i - 1]!, points[i]!)) continue;
    parts.push(points.slice(start, i));
    start = i;
  }
  parts.push(start ? points.slice(start) : points);
  return parts;
}
