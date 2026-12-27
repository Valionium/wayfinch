import type { TripStop, TripStops } from '../core/types.ts';

/**
 * The day ends with the trip (review of PR 101, I3): the rider's own picks travel too. Only those of this very route, each field as
 * the type says; anything else is left out, and the next settle chooses afresh.
 */
export function stopsOf(t: { route: { id: string }; stops?: TripStops }): TripStops | null {
  const s = t.stops as unknown as Record<string, unknown> | undefined;
  if (!s || typeof s !== 'object' || s['routeId'] !== t.route.id || !Array.isArray(s['basis']) || !Array.isArray(s['days'])) return null;
  const basis = (s['basis'] as unknown[]).filter((k): k is number => typeof k === 'number' && Number.isFinite(k));
  const text = (x: unknown): string | null => (typeof x === 'string' ? x.slice(0, 160) : null);
  const days = (s['days'] as unknown[]).map((d): TripStop | null => {
    if (!d || typeof d !== 'object') return null;
    const r = d as Record<string, unknown>;
    if (typeof r['km'] !== 'number' || !Number.isFinite(r['km']) || (r['by'] !== 'auto' && r['by'] !== 'rider') || (r['placeId'] !== null && typeof r['placeId'] !== 'string')) return null;
    return {
      placeId: r['placeId'] as string | null, km: r['km'], name: text(r['name']), town: text(r['town']), by: r['by'],
      ...(r['closed'] === true ? { closed: true as const } : {}), ...(typeof r['was'] === 'string' ? { was: r['was'].slice(0, 160) } : {}),
    };
  });
  const fixedThrough = s['fixedThrough'];
  if (fixedThrough !== undefined && (typeof fixedThrough !== 'number' || !Number.isInteger(fixedThrough)
    || fixedThrough < 1 || fixedThrough > basis.length || !basis.every((km, i) => km > (basis[i - 1] ?? 0)))) return null;
  return basis.length === s['basis'].length && days.length === basis.length && days.every((d) => d !== null)
    ? { routeId: t.route.id, basis, days: days as TripStop[], ...(fixedThrough ? { fixedThrough } : {}) } : null;
}
