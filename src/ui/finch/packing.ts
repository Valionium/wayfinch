import type { Trip } from '../../core/types.ts';
import { trySmaller } from '../../core/finch/packing.ts';
import { makePreview } from '../trip/kit-request.ts';
import { loadPacking, replay } from '../trip/packing-preview.ts';

export async function tryBags(trip: Trip, now: Date) {
  const preview = await makePreview(trip, now);
  const engine = await loadPacking();
  return trySmaller(preview, trial => replay(engine, trial));
}
