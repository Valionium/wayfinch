import type { Km, ScreenInputs } from '../core/types.ts';
import { ROUTE_META_PREFIX } from './db.ts';

/** A write the store refused intentionally, distinct from a storage failure. */
export class RefusedError extends Error {}

/** The run the saved tiles belong to. Under the route's prefix, so it goes with the route. */
export const PACK_RUN_META = `${ROUTE_META_PREFIX}packRun`;

/** The route was replaced, here or in another window, while its data was on the way: that data is of no use any more. */
export class RouteGoneError extends RefusedError {
  constructor() {
    super('the route has been replaced');
    this.name = 'RouteGoneError';
  }
}

export const SAVED_KM_META = `${ROUTE_META_PREFIX}savedKm`;

export const STRETCHES_META = `${ROUTE_META_PREFIX}refreshedStretches`;

/** Ranges in order, with those that touch made one. */
export function mergeRanges(ranges: { fromKm: Km; toKm: Km }[]): { fromKm: Km; toKm: Km }[] {
  const sorted = [...ranges].sort((a, b) => a.fromKm - b.fromKm);
  const out: { fromKm: Km; toKm: Km }[] = [];
  for (const r of sorted) {
    const last = out[out.length - 1];
    if (last && r.fromKm <= last.toKm) last.toKm = Math.max(last.toKm, r.toKm);
    else out.push({ fromKm: r.fromKm, toKm: r.toKm });
  }
  return out;
}

export const ONLY_PLACES = `${ROUTE_META_PREFIX}onlyPlaces`;

export const usableSavedKm = (raw: unknown): ScreenInputs['savedKm'] => (Array.isArray(raw)
  ? raw.filter((s): s is ScreenInputs['savedKm'][number] => typeof s === 'object' && s !== null && !Array.isArray(s) && Number.isFinite(s.fromKm) && Number.isFinite(s.toKm))
  : []);
