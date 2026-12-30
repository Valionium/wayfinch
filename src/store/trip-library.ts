import { validJourney } from '../core/route/journey-record.ts';
import { travel } from '../core/route/travel.ts';
import { tripRecap, type TripRecap } from '../core/route/trip-recap.ts';
import type { Route, Trip } from '../core/types.ts';
import { markChanged, NewerDataError, RefusedError, tracked } from './changed.ts';
import { CURRENT, inExistingTx, inTx, type Tx } from './db.ts';
import { resetTrip } from './remove-trip.ts';
import { goodDate, settingProblem, tripProblem } from './rules.ts';
import { conflictsWithSavedRoute, sameDistances, savedRouteId, TRACK } from './saved-routes.ts';
import { readLocalSettings } from './settings-local.ts';
import { heightsLookedUp } from './trip-heights.ts';
import { tripOf } from './trip-record.ts';
import { inTurn } from './turn.ts';
import { exportPacking, importPacking, type PackingBackup } from './stage-packing.ts';
import type { Budget } from '../core/route/trip-budget.ts';
import type { FoodPlan } from '../core/route/meals.ts';
import { checkedFood, exportFood, importFood } from './trip-meals.ts';
import type { BatteryPlan } from '../core/route/ebike.ts';
import { checkedBattery, exportBattery, importBattery } from './trip-battery.ts';
import type { Group } from '../core/route/group.ts';
import { checkedGroup, exportGroup, importGroup } from './trip-group.ts';
import { checkedBudget, exportBudget, importBudget } from './trip-budget.ts';
import { exportJournal, forgetJournal, keepJournal, linkedTourId, restoreJournal, savedJournal } from './journal.ts';

// A saved GPX is a route line. A library entry is one journey on that line,
// with its own start, stages and stops. Reading the list never loads tracks.
export const ENTRY = 'tour-entry:';
export { TRACK };
export type Track = Pick<Route, 'points' | 'climbs'>;
export class SectionConflictError extends RefusedError {}
type Plan = Omit<Trip, 'route'> & { route: Omit<Route, keyof Track> };
export type Tour = {
  id: string; name: string; plan: Plan; nights: number | null; heights: boolean; saved: number;
  copiedAt?: string; packing?: PackingBackup; budget?: Budget; meals?: FoodPlan; battery?: BatteryPlan; group?: Group; proposalNote?: string;
};

export function tourPeriod({ plan }: Tour, today: string) {
  const { start, end } = travel(plan);
  if (!start) return 'undated';
  if (start > today) return 'upcoming';
  return end! < today ? 'past' : 'current';
}

function valid(t: Tour): boolean {
  const r = t?.plan?.route;
  return !!r && typeof t.id === 'string' && !!t.id && typeof t.name === 'string' && !!t.name.trim()
    && typeof r.name === 'string' && typeof r.hash === 'string' && !!r.hash && Number.isFinite(r.lengthKm)
    && Array.isArray(r.stages) && validJourney(t.plan, r.stages.length) && typeof t.plan.startTime === 'string' && Number.isFinite(t.saved)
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
export const saveProposedTour = (trip: Trip, note: string, group?: Group) => tracked(
  savedRouteId(trip.route.points).then((id) => saveProposal(trip, note, id, group)));

type Copy = import('./trip-copy.ts').TripCopy;
export const saveCopy = (copy: Copy) => inTurn(() => tracked(savedRouteId(copy.trip.route.points)
  .then(id => saveProposal(copy.trip, '', id, undefined, copy))));

const saveProposal = (trip: Trip, note: string, savedId: string, group?: Group, copy?: Copy) => inTx(['meta'], 'readwrite', async (tx) => {
  const plan = snapshot(trip);
  const tour: Tour = { id: crypto.randomUUID(), name: trip.route.name, plan, nights: plan.route.stages.length - 1,
    heights: false, saved: Date.now(), ...(note ? { proposalNote: note } : {}), ...(group ? { group: checkedGroup(group) } : {}) };
  if (copy) {
    tour.copiedAt = copy.at;
    tour.packing = { notes: [], rates: { food: null, water: null }, checklist: copy.checklist };
    if (copy.meals) tour.meals = copy.meals;
    if (copy.battery) tour.battery = copy.battery;
  }
  if (!valid(tour) || tripProblem(trip) || note.length > 500) throw new RefusedError();
  const existing = await compatibleTrack(tx, trip.route, savedId);
  if ((await entries(tx)).some((t) => copy ? t.plan.journey?.id === plan.journey?.id :
    equal(t.plan, plan) && (!group || equal(t.group, tour.group)))) throw new NewerDataError('trip');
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
  const meals = await exportFood(tx, trip.route.lengthKm);
  const battery = await exportBattery(tx, trip.route.lengthKm);
  const group = await exportGroup(tx);
  const tour: Tour = {
    id: crypto.randomUUID(), name, plan, nights, heights: heightsLookedUp(trip.route), saved: Date.now(),
    ...(meals ? { meals } : {}), ...(battery ? { battery } : {}), ...(packing ? { packing } : {}), ...(budget ? { budget } : {}), ...(group ? { group } : {}),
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
    if (!equal(old.packing, packing) || !equal(old.budget, budget) || !equal(old.group, group) || !equal(old.battery, battery) || !equal(old.meals, meals)) {
      if (meals) old.meals = meals;
      else delete old.meals;
      if (battery) old.battery = battery;
      else delete old.battery;
      if (group) old.group = group;
      else delete old.group;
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

async function activeRecap(tx: Tx, trip: Trip) {
  return tripRecap(trip, await exportJournal(tx), await exportBudget(tx, true));
}

// Inspecting a saved tour must not load it as the active trip or change its journal link.
export const readRecap = (source: Trip | Tour) => inTx(['meta', 'trip'], 'readonly', async tx => {
  if ('plan' in source) {
    const saved = await selected(tx, source);
    return tripRecap(saved.plan, await savedJournal(tx, saved.id), checkedBudget(saved.budget));
  }
  const active = await tx.objectStore('trip').get(CURRENT) as Trip | undefined;
  checkActive(active, source, null, null);
  return activeRecap(tx, active!);
}, { existing: true });

// Like switching journeys, but close the ride only after its full copy is safe.
// The digest is settled by resetTrip before opening the transaction.
export function finishTour(expected: Trip, nights: number | null, preview: TripRecap) {
  const id = tracked(savedRouteId(expected.route.points));
  return resetTrip(expected.route, {
    async load(tx, before, previousNights) {
      checkActive(before, expected, previousNights, nights);
      if (!equal(await activeRecap(tx, before!), preview)) throw new NewerDataError('trip');
      await keep(tx, before!, nights, await id);
      return null;
    },
  });
}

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
      const { packing, budget, group, battery, meals } = outgoing?.id === t.id ? outgoing : t;
      const copy = tripOf(trip);
      if (copy.journey && date !== t.plan.departureDate) {
        copy.journey.id = crypto.randomUUID();
        // Another journey on this track can reuse a place, never a reservation.
        for (const day of copy.journey.days ?? []) if (day.night?.status === 'booked') day.night.status = 'planned';
      }
      // Closure is for one specific night. Preparation will check the new date.
      if (date !== t.plan.departureDate) for (const stop of copy.stops?.days ?? []) delete stop.closed;
      if (date !== t.plan.departureDate && packing?.checklist) {
        packing.checklist.checked = [];
        delete packing.checklist.pieces;
        delete packing.checklist.manifest;
      }
      return { trip: copy, nights: t.nights, heights: t.heights,
        async restoreDetails() {
          await importPacking(tx, copy.route, packing);
          await importFood(tx, copy.route.lengthKm, meals, date !== t.plan.departureDate);
          await importBattery(tx, copy.route.lengthKm, date === t.plan.departureDate ? battery : undefined);
          await importGroup(tx, group, date !== t.plan.departureDate);
          await importBudget(tx, budget, date !== t.plan.departureDate);
          if (date === t.plan.departureDate) await restoreJournal(tx, t.id, copy);
        },
      };
    },
  });
}

async function activeDetails(tx: Tx, expected: Trip) {
  const t = await tx.objectStore('trip').get(CURRENT) as Trip | undefined;
  if (!t || t.route.hash !== expected.route.hash || t.route.id !== expected.route.id || t.departureDate !== expected.departureDate ||
    !equal(t.journey, expected.journey) || t.startTime !== expected.startTime || JSON.stringify(t.route.stages) !== JSON.stringify(expected.route.stages) ||
    !sameDistances(t.route.points, expected.route.points)) throw new NewerDataError('trip');
}

// Keep the active copy and only the explicitly linked saved trip in step.
function details<T>(read: (tx: Tx, km: number) => Promise<T | undefined>,
  write: (tx: Tx, km: number, value?: T) => Promise<unknown>,
  mirror: (saved: Tour, change: T | null) => void) {
  const current = async (tx: Tx, trip: Trip) => {
    await activeDetails(tx, trip);
    return await read(tx, trip.route.lengthKm) ?? null;
  };
  const load = (t: Trip) => inTx(['trip', 'meta'], 'readonly', tx => current(tx, t), { existing: true });
  const save = (t: Trip, before: T | null, change: T | null) => tracked(inExistingTx(['trip', 'meta'], async (tx) => {
    if (JSON.stringify(await current(tx, t)) !== JSON.stringify(before)) throw new NewerDataError('trip');
    await write(tx, t.route.lengthKm, change ?? undefined);
    // An open, explicitly linked journey follows edits. Other journeys on the same GPX are independent.
    const linked = await linkedTourId(tx);
    if (!linked) return;
    const meta = tx.objectStore('meta');
    const saved = await meta.get(ENTRY + linked) as Tour | undefined;
    if (saved && currentTour([saved], t, readLocalSettings().settings.nights)) {
      mirror(saved, change);
      await meta.put(saved, ENTRY + linked);
    }
  })).then(() => markChanged('trip'));
  return [load, save] as const;
}

export const [readGroup, saveGroup] = details<Group>(exportGroup, (tx, _, g) => importGroup(tx, g), (saved, change) => {
  if (change) saved.group = checkedGroup(change);
  else delete saved.group;
});

const [loadBattery, storeBattery] = details<BatteryPlan>(exportBattery, importBattery, (saved, change) => {
  if (change) saved.battery = checkedBattery(change, saved.plan.route.lengthKm);
  else delete saved.battery;
});
export const readBattery = loadBattery;
export const saveBattery = (t: Trip, before: BatteryPlan | null, change: BatteryPlan | null) =>
  storeBattery(t, before && checkedBattery(before, t.route.lengthKm), change);

const [loadFood, storeFood] = details<FoodPlan>(exportFood, importFood, (saved, change) => {
  if (change) saved.meals = checkedFood(change, saved.plan.route.lengthKm);
  else delete saved.meals;
});
export const readFood = loadFood;
export const saveFood = (t: Trip, before: FoodPlan | null, change: FoodPlan | null) =>
  storeFood(t, before && checkedFood(before, t.route.lengthKm), change);
