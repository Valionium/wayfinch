// The trip and its route (spec section 4.4). One trip at a time. Replacing the route removes everything stored for the old
// one in a single transaction, so a failure keeps all of the old and nothing of the old ever mixes into the new.
import type { Route, Trip } from '../core/types.ts';
import { journeyFields } from '../core/route/journey-record.ts';
import { isSectionBreak } from '../core/route/sections.ts';
import { holdsCopy, markChanged, NewerDataError, nextStamp, noteCopy, RefusedError, tracked } from './changed.ts';
import { CURRENT, inTx, ROUTE_META_PREFIX, ROUTE_STORES } from './db.ts';
import type { Tx } from './db.ts';
import { routeProblem, tripProblem, usableTrip } from './rules.ts';
import type { SavedRouteWrite } from './saved-routes.ts';
import { readLocalSettings, writeLocalSettings } from './settings-local.ts';

/** The key in `meta` of a section's `updatedAt`. */
export const stampKey = (section: string): string => `updatedAt:${section}`;

export const PLAN_TOMORROW_KEY = 'copilot:plan-tomorrow';


/** A trip or route the store won't keep; `message` says why, in the rider's words. */
export class InvalidTripError extends RefusedError {
  constructor(reason: string) {
    super(reason);
    this.name = 'InvalidTripError';
  }
}

export const readStamp = async (tx: Tx, section: string): Promise<string | null> => {
  const stamp: unknown = await tx.objectStore('meta').get(stampKey(section));
  return typeof stamp === 'string' ? stamp : null;
};

/** After this window's own write of the whole trip it knows every field of it. */
const noteTrip = (stamp: string): void => {
  noteCopy('trip', stamp);
  noteCopy('trip-settings', stamp);
};

/** Removes everything stored for the route. Inside the caller's transaction, which needs ROUTE_TX. */
export async function clearRouteData(tx: Tx): Promise<void> {
  await Promise.all(ROUTE_STORES.map((name) => tx.objectStore(name).clear()));
  await tx.objectStore('meta').delete(IDBKeyRange.bound(ROUTE_META_PREFIX, `${ROUTE_META_PREFIX}￿`));
}

/** The stores a transaction that may replace the route has to hold. */
export const ROUTE_TX = [...ROUTE_STORES, 'trip', 'meta'];

/** Whether two routes follow the same line. Final heights change a route's hash and id, not its line. */
export function sameLine(a: Route | null | undefined, b: Route): boolean {
  if (!a || !Array.isArray(a.points) || a.points.length !== b.points.length) return false;
  return a.points.every((p, i) => p.lat === b.points[i]!.lat && p.lon === b.points[i]!.lon
    && (i === 0 || isSectionBreak(a.points[i - 1]!, p) === isSectionBreak(b.points[i - 1]!, b.points[i]!)));
}

/** A choice made for the old route's day: it goes with the old route. Called once the transaction has succeeded. */
export function forgetPlanTomorrow(): void {
  try { localStorage.removeItem(PLAN_TOMORROW_KEY); } catch { /* storage blocked: nothing was kept */ }
}

/** What was chosen for the old route alone. This write doesn't count as having seen a settings change from another window. */
export function forgetRouteChoices(): void {
  forgetPlanTomorrow();
  const { settings, stamp } = readLocalSettings();
  if (settings.nights === null) return;
  const held = holdsCopy('settings', stamp);
  const written = writeLocalSettings({ nights: null });
  if (written === null) return;
  if (held) noteCopy('settings', written);
  markChanged('settings');
}

export async function readTrip(): Promise<Trip | null> {
  return inTx(['trip', 'meta'], 'readonly', readTripIn);
}

/** Also used when the route and its offline records must come from the same snapshot. */
export async function readTripIn(tx: Tx): Promise<Trip | null> {
  const raw: unknown = await tx.objectStore('trip').get(CURRENT);
  noteCopy('trip', await readStamp(tx, 'trip'));
  return usableTrip(raw, readLocalSettings().settings);
}

/** Saves the trip. Refused with an error when it's unusable, or when another window changed it since this one read it. */
export function saveTrip(trip: Trip, savedRoutes?: SavedRouteWrite): Promise<void> {
  return tracked(saving(trip, savedRoutes));
}

async function saving(trip: Trip, savedRoutes?: SavedRouteWrite): Promise<void> {
  const problem = tripProblem(trip);
  if (problem) throw new InvalidTripError(problem);
  let replaced = false;
  let first = false;
  await writeTrip(savedRoutes, async (tx, before) => {
    // With no trip above it, whatever is stored belongs to no route the new one could use.
    if (!before || !sameLine(before.route, trip.route)) {
      await clearRouteData(tx);
      replaced = Boolean(before);
      first = !before;
    }
    if (!replaced && before?.journey && before.journey.id !== trip.journey?.id) throw new NewerDataError('trip');
    return trip.journey ? { ...trip, ...journeyFields(trip) } : trip;
  });
  if (replaced) forgetRouteChoices();
  // A plan for tomorrow kept while there was no trip (a late tap in a window that had not heard of a removal) is no plan for this one.
  else if (first) forgetPlanTomorrow();
  markChanged('trip');
}

async function writeTrip(savedRoutes: SavedRouteWrite | undefined, change: (tx: Tx, before: Trip | undefined) => Promise<Trip>): Promise<void> {
  const stamp = await inTx(ROUTE_TX, 'readwrite', async (tx) => {
    const stored = await readStamp(tx, 'trip');
    if (!holdsCopy('trip', stored)) throw new NewerDataError('trip');
    const trip = tx.objectStore('trip');
    const next = await change(tx, await trip.get(CURRENT) as Trip | undefined);
    await savedRoutes?.apply(tx);
    const stamp = nextStamp(stored);
    await trip.put(next, CURRENT);
    await tx.objectStore('meta').put(stamp, stampKey('trip'));
    return stamp;
  }, { existing: savedRoutes?.existing });
  noteTrip(stamp);
}

/**
 * Puts a new route in the old one's place. The rider's way of riding stays. The departure date and the nights belonged to
 * the old route: kept, a past date would read as being on some day of a trip not begun, so the new route starts without
 * them and the screen says a date is missing.
 */
export function replaceRoute(route: Route, savedRoutes?: SavedRouteWrite, journeyId?: string): Promise<void> {
  return tracked(replacing(route, savedRoutes, journeyId));
}

// ---- The pack tiles of the route (spec sections 5 and 5a) ---------------------------------------------------------------

/** The run the saved tiles belong to. Under the route's prefix, so it goes with the route. */
export const PACK_RUN_META = `${ROUTE_META_PREFIX}packRun`;

/** The route was replaced, here or in another window, while its data was on the way: that data is of no use any more. */
export class RouteGoneError extends RefusedError {
  constructor() {
    super('the route has been replaced');
    this.name = 'RouteGoneError';
  }
}

async function replacing(route: Route, savedRoutes?: SavedRouteWrite, journeyId?: string): Promise<void> {
  const problem = routeProblem(route);
  if (problem) throw new InvalidTripError(problem);
  const local = readLocalSettings().settings;
  await writeTrip(savedRoutes, async (tx, raw) => {
    const before = usableTrip(raw, local);
    await clearRouteData(tx);
    // Day stops are part of the trip record itself. They belong to the old route too.
    if (before) {
      delete before.stops;
      delete before.journey;
    }
    return {
      ...(before ?? { startTime: local.startTime, flatKph: local.flatKph, stay: local.stay, campWaterL: local.campWaterL, pace: local.pace }),
      route, departureDate: null, ...(journeyId ? { journey: { id: journeyId } } : {}),
    };
  });
  forgetRouteChoices();
  markChanged('trip');
}
