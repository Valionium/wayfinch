import type { PlannedDay, Review } from '../core/screen/plan-changes.ts';
import type { Trip } from '../core/types.ts';
import { markChanged } from './changed.ts';
import { CURRENT, inExistingTx, inTx, ROUTE_META_PREFIX } from './db.ts';

// One local reference, removed by the existing route cleanup and excluded from backups.
const key = ROUTE_META_PREFIX + 'plan-review-v1';

export function samePlan(a: Trip | null, b: Trip) {
  return a?.route.id === b.route.id && a.route.hash === b.route.hash && a.startTime === b.startTime
    && a.departureDate === b.departureDate && a.flatKph === b.flatKph
    && a.stay === b.stay && a.pace === b.pace && a.campWaterL === b.campWaterL
    && JSON.stringify([a.journey, a.stops, a.route.stages]) === JSON.stringify([b.journey, b.stops, b.route.stages]);
}

export async function reference(plan: Review): Promise<PlannedDay[]> {
  const prior: PlannedDay[] | undefined = await inTx(['meta'], 'readonly', tx => tx.objectStore('meta').get(key));
  if (Array.isArray(prior) && prior.length && prior.every(d => d && Number.isFinite(d.arrival) && Number.isFinite(d.end)
    && Number.isInteger(d.day) && typeof d.date === 'string' && Number.isInteger(d.wet))) return prior;
  await remember(plan, prior);
  return plan.days;
}

export async function remember({ inputs, days }: Review, expected?: PlannedDay[]) {
  // A stale tab may not acknowledge a different plan, or overwrite another tab's review.
  await inExistingTx(['meta', 'trip', 'forecast'], async tx => {
    const meta = tx.objectStore('meta');
    const trip = await tx.objectStore('trip').get(CURRENT);
    const forecast = await tx.objectStore('forecast').get(CURRENT);
    if (!samePlan(trip, inputs.trip) || forecast?.fetchedAt?.getTime() !== inputs.forecast?.fetchedAt.getTime()
      || JSON.stringify(await meta.get(key)) !== JSON.stringify(expected)) throw Error('Plan changed');
    await meta.put(days, key);
  });
  if (expected) markChanged('trip');
}
