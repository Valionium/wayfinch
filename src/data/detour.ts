import { haversineKm, type LatLng } from '../core/geo/haversine.ts';

export type Detour = { outM: number; backM: number; minutes: number };
type Leg = { distance: number; duration: number };
type Reply = { code: string; waypoints: { location: [number, number] }[]; routes: { legs: Leg[] }[] };

// Keep repeated taps in this tab within the public router's one-request-per-second limit.
let nextRequest = 0;
export async function checkDetour(from: LatLng, stop: LatLng) {
  const wait = nextRequest - Date.now();
  if (wait > 0) return null;
  nextRequest = Date.now() + 1000;
  return detour(from, stop, fetch);
}

/** A single rider-initiated bicycle route via the stop. Ask for the return as well:
 * doubling the outbound distance would ignore one-way paths. No geometry or GPS fix. */
export async function detour(from: LatLng, stop: LatLng, fetchIt: typeof fetch): Promise<Detour | null> {
  const points = [from, stop, from];
  const path = points.map((p) => `${+p.lon.toFixed(6)},${+p.lat.toFixed(6)}`).join(';');
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 15000);
  try {
    const response = await fetchIt('https://routing.openstreetmap.de/routed-bike/route/v1/driving/' + path
      + '?overview=false&continue_straight=false&radiuses=25;25;25', {
      credentials: 'omit', referrerPolicy: 'no-referrer', redirect: 'error', signal: controller.signal,
    });
    if (!response.ok) return null;
    const r = await response.json() as Reply;
    if (r.code !== 'Ok' || r.waypoints.length !== 3) return null;
    for (const [i, p] of points.entries()) {
      const [lon, lat] = r.waypoints[i]!.location;
      if (!Number.isFinite(lat) || !Number.isFinite(lon) || Math.abs(lat) > 90 || Math.abs(lon) > 180
        || !(haversineKm(p, { lat, lon }) <= 0.025)) return null;
    }
    const legs = r.routes[0]!.legs;
    if (legs.length !== 2 || !legs.every((l) => Number.isFinite(l.distance) && l.distance > 0
      && Number.isFinite(l.duration) && l.duration > 0)) return null;
    return { outM: legs[0]!.distance, backM: legs[1]!.distance, minutes: Math.ceil((legs[0]!.duration + legs[1]!.duration) / 60) };
  } catch {
    return null;
  } finally { clearTimeout(timeout); }
}
