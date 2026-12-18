import type { Route } from '../core/types.ts';

export const HEIGHTS_FLAG = 'copilot:heights-lookup';
type Fingerprint = { n: number; a: [number, number]; b: [number, number] };

export const fingerprint = (route: Route): Fingerprint => {
  const first = route.points[0]!;
  const last = route.points[route.points.length - 1]!;
  return { n: route.points.length, a: [first.lat, first.lon], b: [last.lat, last.lon] };
};

export function heightsLookedUp(route: Route): boolean {
  try {
    const raw = JSON.parse(localStorage.getItem(HEIGHTS_FLAG) ?? 'null') as Fingerprint | null;
    if (!raw || route.points.some((p) => p.ele === null)) return false;
    const now = fingerprint(route);
    return raw.n === now.n && raw.a[0] === now.a[0] && raw.a[1] === now.a[1] && raw.b[0] === now.b[0] && raw.b[1] === now.b[1];
  } catch {
    return false;
  }
}
