import type { GpxStop } from '../types.ts';

// Bound user-provided labels and the amount of waypoint data cloned on each local trip read.
export const MAX_STOPS = 1_000;
export const MAX_STOP_NAME = 180;

export function validStops(value: unknown): value is GpxStop[] {
  return Array.isArray(value) && value.length <= MAX_STOPS && value.every((s: GpxStop) =>
    s !== null && typeof s === 'object' && typeof s.name === 'string' && s.name.length <= MAX_STOP_NAME
    && Number.isFinite(s.lat) && Math.abs(s.lat) <= 90 && Number.isFinite(s.lon) && Math.abs(s.lon) <= 180);
}

export function sameStops(a: GpxStop[] = [], b: GpxStop[] = []): boolean {
  return a.length === b.length && a.every((s, i) => s.lat === b[i]!.lat && s.lon === b[i]!.lon && s.name === b[i]!.name);
}
