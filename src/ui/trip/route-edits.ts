// Loaded with route entry. All writes still run in the shell's single transaction queue.
import { localIsoDate } from '../../core/answers/time.ts';
import { sameStops } from '../../core/route/personal-stops.ts';
import type { Route } from '../../core/types.ts';
import { W } from '../../core/wording/en.ts';
import { RefusedError } from '../../store/changed.ts';
import { stopsCode } from '../../data/trip-stops-code.ts';
import { deviceZone, goodDate } from '../../store/rules.ts';
import { prepareSavedRoutes } from '../../store/saved-routes.ts';
import { readSettings, writeSettings } from '../../store/settings.ts';
import { checkedBudget, importBudget } from '../../store/trip-budget.ts';
import { readTrip, replaceRoute, sameLine, saveTrip } from '../../store/trip.ts';
import { planned } from '../../core/route/planned.ts';
import type { Settings } from '../../store/rules.ts';
import type { AddOutcome, RouteChoice, SettingsOutcome } from './services.ts';
import { fingerprint, HEIGHTS_FLAG, reasonOf } from './services.ts';

/** A route that came without heights is marked, so the credit for looked-up heights is told only of those. */
function noteHeights(route: Route, hadHeights: boolean): void {
  try {
    if (hadHeights) localStorage.removeItem(HEIGHTS_FLAG);
    else localStorage.setItem(HEIGHTS_FLAG, JSON.stringify(fingerprint(route)));
  } catch {
    // Storage blocked: the credit is simply not shown.
  }
}

export async function acceptRoute(
  { route, hadHeights, savedId, ride, draft }: RouteChoice, expected: Route | null,
  now: () => Date,
): Promise<AddOutcome> {
  const settings = await readSettings();
  const before = await readTrip();
  // The question the rider answered named a route; if another window has put in a different one since, nothing is replaced.
  // By the line, not the id: Get ready's heights step gives the same line a new id in this very window.
  const asExpected = before === null ? expected === null : expected !== null && sameLine(before.route, expected)
    && sameStops(before.route.gpxStops, expected.gpxStops);
  if (!asExpected) throw new RefusedError(W.appStoreChangedElsewhere);
  // The same line is the same route, whatever heights it has now.
  if (before && sameLine(before.route, route)) {
    if (!route.gpxStops?.length || sameStops(before.route.gpxStops, route.gpxStops)) {
      return { kind: 'same', name: before.route.name };
    }
    // A confirmed change to the stops does not replace the geometry, date, progress or offline data.
    const updated: Route = { ...before.route, gpxStops: route.gpxStops };
    const archive = await prepareSavedRoutes(undefined, { ...updated, source: 'gpx' }, savedId, now());
    await saveTrip({ ...before, route: updated }, archive);
    return { kind: 'stops', name: updated.name };
  }
  const flatKph = before?.flatKph ?? settings.flatKph;
  const pace = before?.pace ?? settings.pace;
  // A replaced route starts with the stage model's nights; the first one takes what was set for the next trip.
  const withDays = planned(route, { flatKph, pace, nights: before ? null : settings.nights });
  if (ride?.date && !goodDate(ride.date)) throw new RefusedError(W.appStoreDepartureDate);
  const today = ride?.date ?? localIsoDate(now(), deviceZone());
  const savedRoutes = route.source === 'gpx' || before?.route.source === 'gpx'
    ? await prepareSavedRoutes(before?.route, route, savedId, now())
    : undefined;
  if (draft) {
    const { trip, budget } = draft;
    if (!ride?.plan || !sameLine(trip.route, route) || trip.departureDate !== ride.date ||
        trip.flatKph !== flatKph || trip.pace !== pace || !checkedBudget(budget)) throw new RefusedError(W.appStoreChangedElsewhere);
    // Archive, trip, suggested nights and budget share the same transaction.
    await saveTrip({ ...trip, journey: { ...trip.journey, id: crypto.randomUUID() } }, {
      existing: savedRoutes?.existing,
      async apply(tx) {
        await savedRoutes?.apply(tx);
        await importBudget(tx, budget);
      },
    });
    noteHeights(route, hadHeights);
    return { kind: before ? 'replaced' : 'added', name: route.name };
  }
  if (before) {
    await replaceRoute(withDays, savedRoutes, crypto.randomUUID());
    // The route is replaced from here on. If only the date is refused, that is said as it is.
    try {
      const stored = await readTrip();
      if (stored) await saveTrip({ ...stored, departureDate: today });
    } catch {
      noteHeights(withDays, hadHeights);
      return { kind: 'replaced', name: route.name, dateNotSaved: true };
    }
  } else {
    await saveTrip({ journey: { id: crypto.randomUUID() }, route: withDays, departureDate: today, startTime: settings.startTime, flatKph, stay: settings.stay, campWaterL: settings.campWaterL, pace }, savedRoutes);
  }
  noteHeights(withDays, hadHeights);
  return { kind: before ? 'replaced' : 'added', name: route.name };
}

export const changeSettings = async (now: () => Date, partial: Partial<Record<keyof Settings, unknown>>): Promise<SettingsOutcome> => {
  try {
    await readSettings();
    const result = await writeSettings(partial);
    const replans = ['flatKph', 'pace', 'nights'].some((k) => k in partial && !(k in result.reasons));
    let note = result.newerReason;
    if (result.newer.length === 0 && replans) {
      try {
        // After pace, speed or nights change, the days (and the forecast grid made with them) are made again, so Trip and Ahead
        // agree: by the day stops' own settle, in this turn, so they are written once, already planned around the rider's stops and
        // ending at the places (review of PR 101, M5). With no places saved that is the stage model's own plan.
        if (await readTrip()) await (await stopsCode()).settleInTurn(now(), undefined, { announce: false });
      } catch {
        // The setting is kept; only the days are behind. Said on its own, not as a refusal of the setting.
        note = W.appTripReplanFailed;
      }
    }
    return { ok: result.ok, reasons: result.reasons, note };
  } catch (e) {
    return { ok: false, reasons: {}, note: reasonOf(e) };
  }
};

export const changeDeparture = async (date: string | null): Promise<string | null> => {
  if (date !== null && !goodDate(date)) return W.appStoreDepartureDate;
  try {
    const trip = await readTrip();
    if (!trip) return W.appStoreNotKept;
    await saveTrip({ ...trip, departureDate: date });
    return null;
  } catch (e) {
    return reasonOf(e);
  }
};
