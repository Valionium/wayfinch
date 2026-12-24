import { addDaysIso } from '../core/answers/time.ts';
import type { Route, Trip } from '../core/types.ts';
import { NewerDataError, RefusedError, tracked } from './changed.ts';
import { CURRENT, inTx, type Tx } from './db.ts';
import { resetTrip } from './remove-trip.ts';
import { goodDate, settingProblem, tripProblem } from './rules.ts';
import { conflictsWithSavedRoute, sameDistances, savedRouteId, TRACK } from './saved-routes.ts';
import { readLocalSettings } from './settings-local.ts';
import { heightsLookedUp } from './trip-heights.ts';
import { tripOf } from './trip-record.ts';
import { inTurn } from './turn.ts';
import { exportPacking, importPacking, type PackingBackup } from './stage-packing.ts';
import type { Budget } from '../core/route/trip-budget.ts';
import { exportBudget, importBudget } from './trip-budget.ts';
import { forgetJournal, keepJournal, linkedTourId, restoreJournal } from './journal.ts';

// A saved GPX is a route line. A library entry is one journey on that line,
// with its own start, stages and stops. Reading the list never loads tracks.
export const ENTRY = 'tour-entry:';
export { TRACK };
export type Track = Pick<Route, 'points' | 'climbs'>;
export class SectionConflictError extends RefusedError {}
type Plan = Omit<Trip, 'route'> & { route: Omit<Route, keyof Track> };
export type Tour = {
  id: string; name: string; plan: Plan; nights: number | null; heights: boolean; saved: number;
  packing?: PackingBackup; budget?: Budget; proposalNote?: string;
};

export function tourPeriod({ plan }: Tour, today: string) {
  const date = plan.departureDate;
  if (!date) return 'undated';
  if (date > today) return 'upcoming';
  return addDaysIso(date, Math.max(0, plan.route.stages.length - 1)) < today ? 'past' : 'current';
}

function valid(t: Tour): boolean {
  const r = t?.plan?.route;
  return !!r && typeof t.id === 'string' && !!t.id && typeof t.name === 'string' && !!t.name.trim()
    && typeof r.name === 'string' && typeof r.hash === 'string' && !!r.hash && Number.isFinite(r.lengthKm)
    && Array.isArray(r.stages) && typeof t.plan.startTime === 'string' && Number.isFinite(t.saved)
    && (t.plan.departureDate === null || goodDate(t.plan.departureDate)) && !settingProblem('nights', t.nights);
}

async function entries(tx: Tx) {
  const range = IDBKeyRange.bound(ENTRY, ENTRY + '\uffff');
  return (await tx.objectStore('meta').getAll(range) as Tour[]).filter(valid);
}

export const listTours = () => inTx(['meta'], 'readonly', entries);
export const readLibrary = () => inTx(['meta'], 'readonly', async (tx) => ({
  tours: await entries(tx), linked: await linkedTourId(tx),
}));
export { valid as validTour, snapshot as tourPlan, entries as storedTours };

async function compatibleTrack(tx: Tx, route: Route, savedId: string) {
  const existing = await tx.objectStore('meta').get(TRACK + route.hash) as Track | undefined;
  if ((existing && !sameDistances(existing.points, route.points))
    || await conflictsWithSavedRoute(tx, savedId, route.hash, route.points)) throw new SectionConflictError();
  return existing;
}

// Receiving a proposal must never run keep(): that copies personal data from
// the active trip. Only this new entry and its verified track are written.
export const saveProposedTour = (trip: Trip, note: string) => tracked(
  savedRouteId(trip.route.points).then((id) => saveProposal(trip, note, id)));

const saveProposal = (trip: Trip, note: string, savedId: string) => inTx(['meta'], 'readwrite', async (tx) => {
  const plan = snapshot(trip);
  const tour: Tour = { id: crypto.randomUUID(), name: trip.route.name, plan, nights: plan.route.stages.length - 1,
    heights: false, saved: Date.now(), ...(note ? { proposalNote: note } : {}) };
  if (!valid(tour) || tripProblem(trip) || note.length > 500) throw new RefusedError();
  const existing = await compatibleTrack(tx, trip.route, savedId);
  if ((await entries(tx)).some((t) => equal(t.plan, plan))) throw new NewerDataError('trip');
  const meta = tx.objectStore('meta');
  const { points, climbs } = tripOf(trip).route;
  if (existing && !equal(existing.points, points)) throw new RefusedError();
  if (!existing) await meta.add({ points, climbs }, TRACK + trip.route.hash);
  await meta.add(tour, ENTRY + tour.id);
});

const equal = (a: unknown, b: unknown) => JSON.stringify(a) === JSON.stringify(b);
function snapshot(t: Trip): Plan {
  // Matching a saved plan only needs the track hash, not a clone of every GPX point.
  const { route: { points, climbs, ...route }, ...rest } = tripOf({ ...t, route: { ...t.route, points: [], climbs: [] } });
  void points;
  void climbs;
  return { ...rest, route };
}

export function currentTour(tours: Tour[], trip: Trip, nights: number | null) {
  const plan = snapshot(trip);
  return tours.find((t) => t.nights === nights && equal(t.plan, plan));
}

function checkActive(before: Trip | undefined, expected: Trip | null, nights: number | null, seen: number | null) {
  if (nights !== seen || (before ? !expected || !equal(snapshot(before), snapshot(expected))
    || !sameDistances(before.route.points, expected.route.points) : expected !== null)) {
    throw new NewerDataError('trip');
  }
}

async function keep(tx: Tx, trip: Trip, nights: number | null, savedId: string, title?: string) {
  const plan = snapshot(trip);
  // A plan can occur on two devices with different journals, packing and costs.
  // Only an explicit save or open links the active journey to an existing row.
  const linked = await linkedTourId(tx);
  const old = linked ? currentTour((await entries(tx)).filter((v) => v.id === linked), trip, nights) : undefined;
  const name = (title ?? trip.route.name).trim();
  const packing = await exportPacking(tx, trip.route);
  const budget = await exportBudget(tx);
  const tour: Tour = {
    id: crypto.randomUUID(), name, plan, nights, heights: heightsLookedUp(trip.route), saved: Date.now(),
    ...(packing ? { packing } : {}), ...(budget ? { budget } : {}),
  };
  if (!valid(tour) || tripProblem(trip)) throw new RefusedError();
  const existing = await compatibleTrack(tx, trip.route, savedId);
  await keepJournal(tx, old?.id ?? tour.id, trip);
  const meta = tx.objectStore('meta');
  if (!existing) {
    const { points, climbs } = tripOf(trip).route;
    await meta.put({ points, climbs }, TRACK + plan.route.hash);
  }
  if (old) {
    if (title !== undefined && name !== old.name) throw new NewerDataError('trip');
    if (!equal(old.packing, packing) || !equal(old.budget, budget)) {
      if (packing) old.packing = packing;
      else delete old.packing;
      if (budget) old.budget = budget;
      else delete old.budget;
      await meta.put(old, ENTRY + old.id);
    }
    return old;
  }
  await meta.add(tour, ENTRY + tour.id);
  return tour;
}

export const saveTour = (expected: Trip, name: string, nights: number | null) =>
  inTurn(() => tracked(saveActive(expected, name, nights)));

async function saveActive(expected: Trip, name: string, nights: number | null) {
  const id = await savedRouteId(expected.route.points);
  return inTx(['meta', 'trip'], 'readwrite', async (tx) => {
    const active = await tx.objectStore('trip').get(CURRENT) as Trip | undefined;
    checkActive(active, expected, readLocalSettings().settings.nights, nights);
    return keep(tx, active!, nights, id, name);
  }, { existing: true });
}

async function selected(tx: Tx, seen: Tour): Promise<Tour> {
  const t = await tx.objectStore('meta').get(ENTRY + seen.id) as Tour;
  if (!valid(t) || !equal(t, seen)) throw new NewerDataError('trip');
  return t;
}

export const renameTour = (seen: Tour, name: string) => tracked(inTx(['meta'], 'readwrite', async (tx) => {
  const t = await selected(tx, seen);
  if (!name.trim()) throw new RefusedError();
  await tx.objectStore('meta').put({ ...t, name: name.trim() }, ENTRY + t.id);
}, { existing: true }));

export const forgetTour = (seen: Tour) => tracked(inTx(['meta'], 'readwrite', async (tx) => {
  const t = await selected(tx, seen);
  const meta = tx.objectStore('meta');
  await meta.delete(ENTRY + t.id);
  await forgetJournal(tx, t.id);
  if (!(await entries(tx)).some((v) => v.plan.route.hash === t.plan.route.hash)) await meta.delete(TRACK + t.plan.route.hash);
}, { existing: true }));

// Reopen a copy. Changing the date for a repeat ride never edits the saved trip.
export function openTour(seen: Tour, expected: Trip | null, nights: number | null, date: string | null) {
  // Queue the switch immediately. resetTrip flushes tracked work before opening
  // the transaction, so the digest has already settled by the time load runs.
  const savedId = expected ? tracked(savedRouteId(expected.route.points)) : null;
  return resetTrip(expected?.route ?? null, {
    async load(tx, before, previousNights) {
      checkActive(before, expected, previousNights, nights);
      const t = await selected(tx, seen);
      const track = await tx.objectStore('meta').get(TRACK + t.plan.route.hash) as Track | undefined;
      if (!track) throw new RefusedError();
      if (track.points.at(-1)?.km !== t.plan.route.lengthKm) throw new SectionConflictError();
      const trip = { ...t.plan, departureDate: date, route: { ...t.plan.route, points: track.points, climbs: track.climbs } };
      if (tripProblem(trip)) throw new RefusedError();
      const outgoing = before ? await keep(tx, before, previousNights, await savedId!) : null;
      const { packing, budget } = outgoing?.id === t.id ? outgoing : t;
      const copy = tripOf(trip);
      // Closure is for one specific night. Preparation will check the new date.
      if (date !== t.plan.departureDate) for (const stop of copy.stops?.days ?? []) delete stop.closed;
      if (date !== t.plan.departureDate && packing?.checklist) packing.checklist.checked = [];
      return { trip: copy, nights: t.nights, heights: t.heights,
        async restoreDetails() {
          await importPacking(tx, copy.route, packing);
          await importBudget(tx, budget, date !== t.plan.departureDate);
          if (date === t.plan.departureDate) await restoreJournal(tx, t.id, copy);
        },
      };
    },
  });
}
