import type { Trip } from '../../core/types.ts';
import { trySmaller } from '../../core/finch/packing.ts';

export async function tryBags(trip: Trip, now: Date) {
  const { makePreview } = await import('../trip/kit-request.ts');
  const { loadPacking, replay } = await import('../trip/packing-preview.ts');
  const preview = await makePreview(trip, now);
  const engine = await loadPacking();
  return trySmaller(preview, trial => replay(engine, trial));
}
