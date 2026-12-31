import { moveCosts } from './trip-budget.ts';
import { journeyFields, validJourney } from '../core/route/journey-record.ts';
import { stagesEndingAt } from '../core/route/day-stops.ts';
import { sampleGrid } from '../core/route/grid.ts';
import type { Trip } from '../core/types.ts';
import { markChanged, NewerDataError, noteCopy, RefusedError, tracked } from './changed.ts';
import { CURRENT, inTx, type Tx } from './db.ts';
import { goodDate, goodFlatKph, settingProblem } from './rules.ts';
import { readLocalSettings, SETTINGS_KEY, writeLocalSettings } from './settings-local.ts';
import { readTrip, sameLine, saveTrip } from './trip.ts';
import { stopsOf } from './trip-stops.ts';
import { inTurn } from './turn.ts';

// Like saved GPX files, comparisons survive a change of active route. Keep only the
// plan and its overnight choices, never the track, a position or a tour check.
const prefix = 'trip-variant:';
const range = () => IDBKeyRange.bound(prefix, prefix + '\uffff');
export const planOf = ({ route, flatKph, startTime, departureDate, pace, stops, journey }: Trip) => ({
  ...journeyFields({ journey }), routeName: route.name, hash: route.hash, lengthKm: route.lengthKm, ascentM: route.ascentM,
  stages: route.stages.map(({ endKm, startKm, ridingHours }) => ({ endKm, startKm, ridingHours })),
  flatKph, startTime, departureDate, pace, stops: stopsOf({ route, stops }) ?? undefined,
});
export type Plan = ReturnType<typeof planOf>;
export type Variant = Plan & { id: string; name: string; automatic?: boolean; autoNights?: boolean };

export function samePlan(a: Plan, b: Plan): boolean {
  return JSON.stringify(a.journey?.days) === JSON.stringify(b.journey?.days) && !!a.hash && a.hash === b.hash && a.flatKph === b.flatKph && a.lengthKm === b.lengthKm
    && a.stages.length === b.stages.length && a.stages.every((s, i) => {
      const t = b.stages[i]!;
      return s.startKm === t.startKm && s.endKm === t.endKm && s.ridingHours === t.ridingHours;
    });
}

export const sameStart = (a: Plan, b: Plan): boolean => a.startTime === b.startTime && a.departureDate === b.departureDate;

const sameDetails = (a: Plan, b: Plan) => samePlan(a, b) && sameStart(a, b) && a.pace === b.pace
  && JSON.stringify(a.journey?.starts) === JSON.stringify(b.journey?.starts)
  && a.journey?.id === b.journey?.id && JSON.stringify(a.stops) === JSON.stringify(b.stops);

// Older comparisons also have the exact stage boundaries. Rebuild the climbing
// and forecast grid from this track, retaining its GPX stops and preparation.
export function tripFor(trip: Trip, plan: Plan): Trip | null {
  const { route } = trip;
  const { hash, lengthKm, flatKph, startTime, departureDate } = plan;
  if (!validJourney(plan, plan.stages.length) || !hash || route.hash !== hash || route.lengthKm !== lengthKm || !plan.stages.length) return null;
  const calculated = stagesEndingAt(route, plan.stages.slice(0, -1).map((s) => s.endKm), flatKph);
  if (calculated.length !== plan.stages.length || calculated.some((s, i) => {
    const saved = plan.stages[i]!;
    return s.startKm !== saved.startKm || s.endKm !== saved.endKm || Math.abs(s.ridingHours - saved.ridingHours) > 1e-8;
  })) return null;
  const stages = calculated.map((s, i) => ({ ...s, ridingHours: plan.stages[i]!.ridingHours }));
  const stops = stopsOf({ route, stops: plan.stops });
  if (plan.stops && (!stops || stops.days.length !== stages.length - 1)) return null;
  const next = { ...trip, flatKph, startTime, departureDate, pace: plan.pace ?? trip.pace,
    route: { ...route, stages, sampleGrid: sampleGrid(route, route.climbs, stages) } };
  // A variant replaces the plan, never the active journey's identity.
  if (plan.journey || trip.journey) {
    const id = trip.journey?.id ?? plan.journey!.id;
    next.journey = { ...journeyFields(plan).journey, id };
  }
  if (stops) next.stops = stops;
  else delete next.stops;
  return next;
}

function valid(v: Variant): boolean {
  return !!v && typeof v.id === 'string' && !!v.id && typeof v.name === 'string' && !!v.name.trim()
    && typeof v.routeName === 'string' && typeof v.hash === 'string' && Number.isFinite(v.lengthKm)
    && (v.ascentM === null || Number.isFinite(v.ascentM)) && Array.isArray(v.stages)
    && validJourney(v, v.stages.length) && v.stages.length <= 31 && v.stages.every((s, i) => s && s.startKm === (i ? v.stages[i - 1]!.endKm : 0)
      && Number.isFinite(s.endKm) && s.endKm > s.startKm && Number.isFinite(s.ridingHours) && s.ridingHours >= 0)
    && (v.stops === undefined || (typeof v.stops?.routeId === 'string'
      && stopsOf({ route: { id: v.stops.routeId }, stops: v.stops })?.days.length === v.stages.length - 1
      && v.stops.basis.every((km, i, a) => km > (i ? a[i - 1]! : 0) && km < v.lengthKm)))
    && (v.pace === undefined || !settingProblem('pace', v.pace))
    && (v.autoNights === undefined || typeof v.autoNights === 'boolean')
    && goodFlatKph(v.flatKph) && !settingProblem('startTime', v.startTime)
    && (v.departureDate === null || goodDate(v.departureDate));
}

async function saved(tx: Tx): Promise<Variant[]> {
  return (await tx.objectStore('meta').getAll(range()) as Variant[]).filter(valid);
}

export const listVariants = () => inTx(['meta'], 'readonly', saved);
export { valid as validVariant, prefix as VARIANT };

const variant = (trip: Trip, name: string): Variant => ({ ...planOf(trip), id: crypto.randomUUID(), name: name.trim() });

export function saveVariant(trip: Trip, name: string): Promise<Variant> {
  if (!validJourney(trip, trip.route.stages.length)) return Promise.reject(new RefusedError());
  const v = variant(trip, name);
  return tracked(inTx(['meta', 'trip'], 'readwrite', async (tx) => {
    if (!valid(v)) throw new RefusedError();
    const active = await tx.objectStore('trip').get(CURRENT) as Trip | undefined;
    if (active?.route?.hash !== v.hash || !sameLine(active.route, trip.route)) throw new NewerDataError('trip');
    v.autoNights = samePlan(planOf(active), v) && readLocalSettings().settings.nights === null;
    await tx.objectStore('meta').add(v, prefix + v.id);
    return v;
  }, { existing: true }));
}

export const forgetVariant = (v: Variant) => tracked(inTx(['meta'], 'readwrite', async (tx) => {
  await tx.objectStore('meta').delete(prefix + v.id);
}, { existing: true }));

export const applyStart = (expected: Trip, choice: Variant) => activate(expected, choice);
export const applyPlan = (expected: Trip, choice: Variant, nights: number | null) => activate(expected, choice, nights);

// A confirmed replan is not a saved variant. It shares the same atomic
// previous-plan copy, stale-window guard and nights rollback as a switch.
export const applyReplan = (expected: Trip, proposed: Trip, nights: number | null) =>
  activate(expected, { ...planOf(proposed), id: null, autoNights: false }, nights);

// The start-only action must never change stages. For a full switch, the number
// of nights also lives in localStorage. Refuse a stale value and roll back our
// own write if the transaction keeping the old plan and the new trip aborts.
const activate = (expected: Trip, choice: Variant | (Plan & { id: null; autoNights: false }), nights?: number | null) => inTurn(async () => {
  const trip = await readTrip();
  if (!trip || !sameLine(trip.route, expected.route)) throw new NewerDataError('trip');
  const current = planOf(trip);
  if (choice.id === null && (trip.route.id !== expected.route.id || trip.stay !== expected.stay)) throw new NewerDataError('trip');
  if (!sameDetails(current, planOf(expected)) || (nights === undefined && !samePlan(current, choice))) throw new NewerDataError('trip');
  const next = nights === undefined ? { ...trip, departureDate: choice.departureDate, startTime: choice.startTime } : tripFor(trip, choice);
  if (!next) throw new NewerDataError('trip');
  let previous: Variant = { ...variant(trip, current.startTime), automatic: true };
  let before: string | null = null;
  let written: string | null = null;
  try {
    await saveTrip(next, {
      existing: true,
      async apply(tx) {
        const all = await saved(tx);
        if (choice.id !== null && !all.some((v) => v.id === choice.id && sameDetails(v, choice) && v.autoNights === choice.autoNights)) throw new NewerDataError('trip');
        const autoNights = readLocalSettings().settings.nights === null;
        const old = all.find((v) => sameDetails(v, current) && v.autoNights === autoNights);
        if (old) previous = old;
        else {
          previous.autoNights = autoNights;
          if (!valid(previous)) throw new RefusedError();
          await tx.objectStore('meta').add(previous, prefix + previous.id);
        }
        await moveCosts(tx, trip, next);
        if (nights === undefined) return;
        if (readLocalSettings().settings.nights !== nights) throw new NewerDataError('settings');
        const count = choice.autoNights ? null : choice.stages.length - 1;
        if (count === nights) return;
        before = localStorage.getItem(SETTINGS_KEY);
        written = writeLocalSettings({ nights: count });
        if (!written) throw new RefusedError();
      },
    });
  } catch (e) {
    if (written && readLocalSettings().stamp === written) {
      if (before === null) localStorage.removeItem(SETTINGS_KEY);
      else localStorage.setItem(SETTINGS_KEY, before);
    }
    throw e;
  }
  if (written) {
    noteCopy('settings', written);
    markChanged('settings');
  }
  return previous;
});
