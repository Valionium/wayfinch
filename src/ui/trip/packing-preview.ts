import type { PackingEngine } from '../../core/packing/engine.js';
import { packForTrip, type TripPacking } from '../../core/packing/for-trip.ts';
import { frameKept, normaliseBike, resolveBikeSpec } from '../../core/bike/planner.ts';

// One precached script for both entry points. The caller imports this module
// on demand. A module import also coalesces simultaneous preview requests.
export async function previewPacking(request: TripPacking) {
  const script = '/tools/bags/packing.js';
  await import(/* @vite-ignore */ script);
  const engine = (globalThis as typeof globalThis & { WayfinchPacking?: PackingEngine }).WayfinchPacking;
  if (!engine) throw new Error('Packing engine unavailable');
  return packForTrip(request, engine, { frameKept, normaliseBike, resolveBikeSpec });
}
