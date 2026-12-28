// What the Trip screen reads and does, in one object, so the components hold no store or fetch of their own and a test can put
// a fake in its place. `browserTripServices()` is the real one: the store, Get ready offline and the browser.
//
// The store's rule for a window that writes: read what you are about to change first (`readTrip` before `saveTrip`, `readSettings`
// before `writeSettings`), and read the trip again after `writeSettings`, or the write is refused as older than another window's.
import { addDaysIso, formatLeaveBy, localIsoDate } from '../../core/answers/time.ts';
import { travel } from '../../core/route/travel.ts';
import { zoneLookupOf } from '../../core/engines/tripday.ts';
import { savedCovers } from '../../core/engines/covers.ts';
import type { XmlDocLike } from '../../core/route/gpx.ts';
import { buildScreen } from '../../core/screen/screen.ts';
import type { Route, Trip } from '../../core/types.ts';
import { shortIsoDay, W } from '../../core/wording/en.ts';
import { prepareTrip } from '../../data/prepare.ts';
import type { StepName, StepReport } from '../../data/prepare.ts';
import { fetchBaseline, fetchElevation, fetchForecast, fetchModelRuns } from '../../data/openmeteo.ts';
import { WEATHER_MODE } from '../../data/weather-mode.ts';
import type { WeatherMode } from '../../data/weather-mode.ts';
import { NewerDataError, RefusedError } from '../../store/changed.ts';
import { openExisting } from '../../store/db.ts';
import type { HandoffOutcome } from './handoff.ts';
import type { TourCheck } from '../../core/screen/tour-check.ts';
import type { RouteStop } from '../../core/screen/route-stops.ts';
import type { TripBeds } from './stops.ts';
import { readInputs, SAVED_KM_META } from '../../store/inputs.ts';
import { readPrepared, readStoredZones } from '../../store/prepared.ts';
import type { PreparedRecord } from '../../store/prepared.ts';
import { DEFAULT_SETTINGS, usableSavedKm, zonesOrDevice } from '../../store/rules.ts';
import type { Settings } from '../../store/rules.ts';
import { readSettings } from '../../store/settings.ts';
import { readTrip, RouteGoneError, sameLine } from '../../store/trip.ts';
import { heightsLookedUp } from '../../store/trip-heights.ts';
import { preparedStore } from '../../store/prepared.ts';
import { inTurn } from '../../store/turn.ts';
import type { PreparedStore } from '../../store/prepared.ts';
import { tripRuns } from './trip-info.ts';

/** The stops on the profile and the beds near each day's end: one chunk, one loader. */
const stopsRead = () => import('./stops.ts');

export type TripSnapshot = {
  kit?: import('../../core/types.ts').LoadSummaryFull | null;
  now: Date;
  /** False when the browser would not open the database: nothing can be read or kept. */
  available: boolean;
  trip: Trip | null;
  settings: Settings;
  /** What Get ready offline last recorded; null if it has never ended for this route. */
  prepared: PreparedRecord | null;
  places: number;
  /** What can be read now, independent of the last attempt to download it. */
  offline?: { coverage: 'whole' | 'partial' | 'none'; hasHours: boolean };
  forecastTo: Date | null;
  /** When the stored forecast was fetched: its own time, not the time Get ready ended. */
  forecastFetchedAt: Date | null;
  /** The time zone of the route's start. */
  zone: string;
  storageMb: number | null;
  /** The Daylight card's leave-by for day 1, only on the day before the departure date. */
  day1LeaveBy: string | null;
  heightsLookedUp: boolean;
  running: boolean;
  /** Nothing Get ready offline saves is here (no places, no saved stretch, no forecast): En route's own test (AH-BEFORE-READY). */
  nothingSaved?: boolean;
};

/** `dateNotSaved`: the route was replaced, but the write of its departure date was refused. */
export type AddOutcome = { kind: 'added' | 'replaced' | 'same' | 'stops'; name: string; dateNotSaved?: true };
export type RouteChoice = { route: Route; hadHeights: boolean; savedId?: string; skippedStops?: number };
export type SettingsOutcome = { ok: boolean; reasons: Partial<Record<keyof Settings, string>>; note: string | null };

export type TripEnv = {
  weatherMode: WeatherMode;
  userAgent: string;
  maxTouchPoints: number;
  platform: string;
  /** Running as the installed app; null when the page can't tell. */
  standalone: boolean | null;
};

export type TripServices = {
  now: () => Date;
  env: TripEnv;
  fetch: typeof fetch;
  parseXml: (text: string) => XmlDocLike;
  load: () => Promise<TripSnapshot>;
  /** Puts a route in: the first one, or in place of the old (the caller has asked the rider already, naming `expectedOldRouteId`). */
  /** `expectedOld`: the route the rider's question named (null: none). Compared by its line, so new heights are the same route. */
  addRoute: (found: RouteChoice, expectedOld: Route | null) => Promise<AddOutcome>;
  /** The store Get ready writes through: its stage writes take their turn and use the settings as they are then. */
  prepareStore: (base: PreparedStore) => PreparedStore;
  writeSettings: (partial: Partial<Record<keyof Settings, unknown>>) => Promise<SettingsOutcome>;
  setDeparture: (date: string | null) => Promise<string | null>;
  prepare: (onProgress: (step: StepName, done: number, total: number) => void, onNotice: (text: string) => void) => Promise<StepReport[]>;
  /** The stops on the height profile (TRIP-STOPS): Ahead's strip rule for each day, from what is stored; a chunk of its own. */
  stops: (report?: (check: TourCheck | null) => void, stage?: { day: number; trip: Trip }) => Promise<RouteStop[]>;
  /** A place to sleep near each day's end (TRIP-DAY-BEDS), from the same chunk. */
  dayBeds?: () => Promise<TripBeds | null>;
  /** Contract 2: the trip to the bag planner, which then opens. Absent where there is no bag planner to open. */
  handOff?: () => Promise<HandoffOutcome>;
  /** Starts loading Prepare's chunk, which a change of nights, pace or flat speed plans its days through (review of PR 175, m-1). */
};

export { HEIGHTS_FLAG, fingerprint } from '../../store/trip-heights.ts';

const weekdayOf = (date: string): number => new Date(`${date}T00:00:00Z`).getUTCDay();

async function counts(lengthKm: number): Promise<{ places: number; offline: TripSnapshot['offline']; forecastTo: Date | null; forecastFetchedAt: Date | null; lastPositionAt: Date | null; nothingSaved: boolean }> {
  // A read: it makes no database (after a delete in another window it finds none).
  const db = await openExisting();
  if (!db) return { places: 0, offline: undefined, forecastTo: null, forecastFetchedAt: null, lastPositionAt: null, nothingSaved: true };
  const [places, hours, stored] = await Promise.all([db.count('places'), db.count('hours'), db.get('meta', SAVED_KM_META)]);
  const savedKm = usableSavedKm(stored).filter((s) => s.fromKm <= s.toKm && s.toKm >= 0 && s.fromKm <= lengthKm);
  const forecast = (await db.get('forecast', 'current')) as { fetchedAt?: unknown; grid?: { hours?: { at: Date }[] }[] } | undefined;
  let forecastTo: Date | null = null;
  for (const g of forecast?.grid ?? []) {
    const at = g.hours?.[g.hours.length - 1]?.at;
    if (at instanceof Date && Number.isFinite(at.getTime()) && (forecastTo === null || at > forecastTo)) forecastTo = at;
  }
  let lastPositionAt: Date | null = null;
  for (const p of (await db.getAll('positions')) as { at?: unknown }[]) {
    if (p.at instanceof Date && Number.isFinite(p.at.getTime()) && (lastPositionAt === null || p.at > lastPositionAt)) lastPositionAt = p.at;
  }
  const fetched = forecast?.fetchedAt;
  const nothingSaved = places === 0 && forecast === undefined && savedKm.length === 0;
  const offline: TripSnapshot['offline'] = {
    coverage: savedCovers({ savedKm }, 0, lengthKm) ? 'whole' : places || savedKm.length ? 'partial' : 'none',
    hasHours: hours > 0,
  };
  return { places, offline, forecastTo, forecastFetchedAt: fetched instanceof Date && Number.isFinite(fetched.getTime()) ? fetched : null, lastPositionAt, nothingSaved };
}

async function storageMb(): Promise<number | null> {
  try {
    const usage = (await navigator.storage?.estimate?.())?.usage;
    return typeof usage === 'number' && Number.isFinite(usage) ? Math.round(usage / 100_000) / 10 : null;
  } catch {
    return null;
  }
}

/** Why the store refused or failed, in the rider's words. */
export const reasonOf = (e: unknown): string => (e instanceof NewerDataError ? W.appStoreChangedElsewhere : e instanceof RefusedError ? e.message : W.appStoreNotKept);

/** The forecast's last day in the route's zone: a weekday within a week of now, otherwise the date, so a bare weekday is never ambiguous. */
export function forecastDay(forecastTo: Date, now: Date, zone: string, show?: (date: string, near: boolean) => string): string {
  const date = localIsoDate(forecastTo, zone);
  const apart = Math.abs(Date.parse(`${date}T00:00:00Z`) - Date.parse(`${localIsoDate(now, zone)}T00:00:00Z`)) / 86_400_000;
  if (show) return show(date, apart <= 6);
  return apart <= 6 ? W.timeWeekday(weekdayOf(date)) : (shortIsoDay(date) ?? date);
}

/** Whether the page runs as the installed app; null when the browser can't say (section 9.4: then nothing is asked or blocked). */
function standaloneNow(): boolean | null {
  if (typeof navigator === 'undefined') return null;
  const ios = (navigator as { standalone?: unknown }).standalone;
  if (typeof ios === 'boolean') return ios;
  return typeof matchMedia === 'function' ? matchMedia('(display-mode: standalone)').matches : null;
}

export function browserTripServices(now: () => Date = () => new Date()): TripServices {
  const nav = typeof navigator === 'undefined' ? undefined : navigator;
  const nothing = (at: Date, settings: Settings, available: boolean): TripSnapshot => ({
    now: at, available, trip: null, settings, prepared: null, places: 0, forecastTo: null, forecastFetchedAt: null, zone: 'UTC', storageMb: null, day1LeaveBy: null, heightsLookedUp: false, running: false, nothingSaved: true,
  });

  const load = async (): Promise<TripSnapshot> => {
    const at = now();
    let settings: Settings;
    let trip: Trip | null;
    try {
      settings = await readSettings();
      trip = await readTrip();
    } catch {
      return nothing(at, DEFAULT_SETTINGS, false);
    }
    if (!trip) return { ...nothing(at, settings, true), storageMb: await storageMb() };
    try {
      const prepared = await readPrepared();
      const zone = zoneLookupOf(zonesOrDevice(await readStoredZones()))(0).timeZone;
      const { places, offline, forecastTo, forecastFetchedAt, lastPositionAt, nothingSaved } = await counts(trip.route.lengthKm);
      const today = localIsoDate(at, zone);
      const { start, count } = travel(trip);
      let day1LeaveBy: string | null = null;
      if (trip.departureDate !== null && addDaysIso(today, 1) === trip.departureDate) {
        const inputs = await readInputs(at);
        const lb = inputs ? buildScreen(inputs).parts.lb?.unrounded : null;
        if (lb && Number.isFinite(lb.getTime())) day1LeaveBy = formatLeaveBy(lb, zone);
      }
      return {
        now: at, available: true, trip, settings, prepared, places, offline, forecastTo, forecastFetchedAt, zone, storageMb: await storageMb(), day1LeaveBy,
        kit: await import('./handoff.ts').then(m => m.savedKit(trip), () => null),
        heightsLookedUp: heightsLookedUp(trip.route), nothingSaved,
        running: tripRuns({ prepared: prepared !== null, departureDate: start, days: count, today, lastPositionAt, now: at }),
      };
    } catch {
      return { ...nothing(at, settings, true), trip };
    }
  };

  const edits = () => import('./route-edits.ts');
  const services: TripServices = {
    now,
    env: {
      weatherMode: WEATHER_MODE, userAgent: nav?.userAgent ?? '', maxTouchPoints: nav?.maxTouchPoints ?? 0, platform: nav?.platform ?? '',
      standalone: standaloneNow(),
    },
    fetch: (input, init) => fetch(input, init),
    parseXml: (text) => new DOMParser().parseFromString(text, 'application/xml') as unknown as XmlDocLike,
    load,

    addRoute: (found, expected) => inTurn(async () => (await edits()).acceptRoute(found, expected, now)),
    prepareStore: (base) => ({
      ...base,
      saveTrip: (trip) => inTurn(async () => {
        const { planned } = await import('../../core/route/planned.ts');
        const settings = await readSettings();
        const current = await readTrip();
        if (!current || current.journey?.id !== trip.journey?.id || !sameLine(current.route, trip.route)) throw new RouteGoneError();
        // Planned again with the settings as they are now: the last word is the rider's current pace, speed and nights.
        const route = planned(trip.route, { keepEnds: current.journey?.days ? current.route.stages : undefined,
          flatKph: current.flatKph, pace: current.pace ?? settings.pace, nights: settings.nights });
        // The rider may have updated only the GPX stops since this preparation started.
        if (current.route.gpxStops) route.gpxStops = current.route.gpxStops;
        await base.saveTrip({ ...current, route });
      }),
    }),
    writeSettings: (partial) => inTurn(async () => (await edits()).changeSettings(now, partial)),
    setDeparture: (date) => inTurn(async () => (await edits()).changeDeparture(date)),

    handOff: () => inTurn(async () => {
      // Plan bags for this trip is a tap away: its code is a chunk of its own, so the first screen does not carry it. A chunk that
      // can't be loaded (a tab open across two releases) asks for a reload.
      const m = await import('./handoff.ts').catch(() => undefined);
      if (!m) return { ok: false as const, reason: W.appLazyFailed };
      const trip = await readTrip();
      if (!trip) return { ok: false as const, reason: W.appHandoffNoRoute };
      const settings = await readSettings();
      const deps = m.browserHandoff(now);
      await m.cleanupHandoff(deps);
      return m.handOffTrip(trip, settings, deps);
    }),

    stops: (report, stage) => stopsRead().then((m) => m.readStops(now(), report, stage)),
    dayBeds: () => stopsRead().then((m) => m.readDayBeds(now())),

    prepare(onProgress, onNotice) {
      return prepareTrip({
        fetch: (input, init) => fetch(input, init),
        fetchForecast, fetchBaseline, fetchElevation, fetchModelRuns,
        now, onNotice, with15: WEATHER_MODE === 'auto', store: services.prepareStore(preparedStore),
      }, onProgress);
    },
  };
  return services;
}
