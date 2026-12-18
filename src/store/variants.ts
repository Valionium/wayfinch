import type { Trip } from '../core/types.ts';
import { NewerDataError, RefusedError, tracked } from './changed.ts';
import { CURRENT, inTx, type Tx } from './db.ts';
import { goodDate, goodFlatKph, settingProblem } from './rules.ts';
import { readTrip, saveTrip } from './trip.ts';
import { inTurn } from './turn.ts';

// Like saved GPX files, comparisons survive a change of active route. Keep only the
// figures being compared, never the track, a position, or stale opening hours.
const prefix = 'trip-variant:';
const range = () => IDBKeyRange.bound(prefix, prefix + '\uffff');
export const planOf = ({ route, flatKph, startTime, departureDate }: Trip) => ({
  routeName: route.name, hash: route.hash, lengthKm: route.lengthKm, ascentM: route.ascentM,
  stages: route.stages.map(({ endKm, startKm, ridingHours }) => ({ endKm, startKm, ridingHours })),
  flatKph, startTime, departureDate,
});
export type Plan = ReturnType<typeof planOf>;
export type Variant = Plan & { id: string; name: string; automatic?: boolean };

export function samePlan(a: Plan, b: Plan): boolean {
  return !!a.hash && a.hash === b.hash && a.flatKph === b.flatKph && a.lengthKm === b.lengthKm
    && a.stages.length === b.stages.length && a.stages.every((s, i) => {
      const t = b.stages[i]!;
      return s.startKm === t.startKm && s.endKm === t.endKm && s.ridingHours === t.ridingHours;
    });
}

export const sameStart = (a: Plan, b: Plan): boolean => a.startTime === b.startTime && a.departureDate === b.departureDate;

function valid(v: Variant): boolean {
  return !!v && typeof v.id === 'string' && !!v.id && typeof v.name === 'string' && !!v.name.trim()
    && typeof v.routeName === 'string' && typeof v.hash === 'string' && Number.isFinite(v.lengthKm)
    && (v.ascentM === null || Number.isFinite(v.ascentM)) && Array.isArray(v.stages)
    && v.stages.every((s) => s && Number.isFinite(s.startKm) && Number.isFinite(s.endKm) && Number.isFinite(s.ridingHours))
    && goodFlatKph(v.flatKph) && !settingProblem('startTime', v.startTime)
    && (v.departureDate === null || goodDate(v.departureDate));
}

async function saved(tx: Tx): Promise<Variant[]> {
  return (await tx.objectStore('meta').getAll(range()) as Variant[]).filter(valid);
}

export const listVariants = () => inTx(['meta'], 'readonly', saved);

const variant = (trip: Trip, name: string): Variant => ({ ...planOf(trip), id: crypto.randomUUID(), name: name.trim() });

export function saveVariant(trip: Trip, name: string): Promise<Variant> {
  const v = variant(trip, name);
  return tracked(inTx(['meta', 'trip'], 'readwrite', async (tx) => {
    if (!valid(v)) throw new RefusedError();
    const active = await tx.objectStore('trip').get(CURRENT) as Trip | undefined;
    if (active?.route?.hash !== v.hash) throw new NewerDataError('trip');
    await tx.objectStore('meta').add(v, prefix + v.id);
    return v;
  }, { existing: true }));
}

export const forgetVariant = (v: Variant) => tracked(inTx(['meta'], 'readwrite', async (tx) => {
  await tx.objectStore('meta').delete(prefix + v.id);
}, { existing: true }));

// Only the date and clock change. Preserve the previous start in the very same
// transaction. A removed choice or a full store must leave the trip intact.
export const applyStart = (expected: Trip, choice: Variant) => inTurn(async () => {
  const trip = await readTrip();
  if (!trip) throw new NewerDataError('trip');
  const current = planOf(trip);
  const seen = planOf(expected);
  if (!samePlan(current, seen) || !sameStart(current, seen) || !samePlan(current, choice)) throw new NewerDataError('trip');
  let previous: Variant = { ...variant(trip, current.startTime), automatic: true };
  await saveTrip({ ...trip, departureDate: choice.departureDate, startTime: choice.startTime }, {
    existing: true,
    async apply(tx) {
      const all = await saved(tx);
      if (!all.some((v) => v.id === choice.id && samePlan(v, choice) && sameStart(v, choice))) throw new NewerDataError('trip');
      const old = all.find((v) => samePlan(v, current) && sameStart(v, current));
      if (old) previous = old;
      else await tx.objectStore('meta').add(previous, prefix + previous.id);
    },
  });
  return previous;
});
