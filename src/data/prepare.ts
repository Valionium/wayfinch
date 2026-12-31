// Get ready offline (spec section 5): heights, places, hours, weather, baseline, save. Each step is reported on its own, and a
// failed step never discards the others. Weather's requests come in as arguments; the grid, days and points are openmeteo.ts's
// own, so a forecast asked for here is the very request Update weather sends.
import { addDaysIso, localIsoDate } from '../core/answers/time.ts';
import { modelsForRoute } from '../core/engines/weather-classes.ts';
import { zoneLookupOf } from '../core/engines/tripday.ts';
import { tripHours as windowDates } from '../core/hours/window.ts';
import { haversineKm } from '../core/geo/haversine.ts';
import type { LatLng } from '../core/geo/haversine.ts';
import { buildSegmentIndex, type SegmentIndex } from '../core/geo/index.ts';
import { kitchenHoursId } from '../core/hours/check.ts';
import { ruleClassOf } from '../core/hours/rules.ts';
import { CORRIDOR_KM, placeGaps, savedKmRanges, tileHolds, tileKey } from '../core/places/tiles.ts';
import type { ManifestTile } from '../core/places/types.ts';
import { keepOffRoute, matchPlaces, matchRoofs, rescuePointsNear, routeTile } from '../core/route/matches.ts';
import type { Baseline, Km, ModelRun, Place, PlaceHours, Roof, Route, StoredForecast, Trip, ZoneSpan } from '../core/types.ts';
import { showKm, W } from '../core/wording/en.ts';
import { readPackRun } from '../store/packs.ts';
import { markChanged } from '../store/changed.ts';
import { preparedStore, readBaselineYears, readForecastDate, readHeldHolidays, readHours, readMatchedIds, readPrepared, readStoredZones, readTileData } from '../store/prepared.ts';
import type { PreparedRecord, PreparedStore } from '../store/prepared.ts';
import { readLocalSettings } from '../store/settings-local.ts';
import { RouteGoneError, readTrip } from '../store/trip.ts';
import { checkConnectivity } from './connectivity.ts';
import { downloadTiles, isStorageFull, STORAGE_FULL } from './packs/download.ts';
import type { TileReport, TileStore } from './packs/download.ts';
import { baselinePoints, tripForecastDays, gridPoints } from './openmeteo.ts';
import type { FetchLike, GridPoint, Retry } from './openmeteo.ts';
import { withoutUnknownHolidays } from './overpass.ts';
import { WEATHER_MODE } from './weather-mode.ts';

/** Prepare's own chunk (heights.ts), one loader for each step that needs it. */
const heightsCode = () => import('./heights.ts');
const loadHours = () => import('./hours-code.ts').then((m) => m.hoursCode());

export type StepName = 'heights' | 'places' | 'hours' | 'weather' | 'baseline' | 'save';
export type StepReport = { step: StepName; ok: boolean; note: string | null };


type WakeLockLike = { request(type: 'screen'): Promise<{ release(): Promise<void> }> };
/** The parts of `navigator` used here; each may be missing on a phone. */
export type PrepareNavigator = { wakeLock?: WakeLockLike; storage?: { persist?: () => Promise<boolean> } };

type Fetch = typeof globalThis.fetch;

/** As openmeteo.ts's own functions take them. */
export type Stretch = { routeId: string; fromKm: Km; toKm: Km };
export type PrepareDeps = {
  stretch?: Stretch;
  fetch: Fetch;
  fetchForecast: (grid: GridPoint[], o: { days: number; with15: boolean; fetch: FetchLike; now?: () => Date; runs?: ModelRun[]; retry?: Retry }) => Promise<StoredForecast>;
  fetchBaseline: (points: GridPoint[], months: number[], fetch: FetchLike) => Promise<Baseline>;
  fetchElevation: (points: LatLng[], fetch: FetchLike, retry?: Retry) => Promise<(number | null)[]>;
  /** The model-run check before the forecast (section 5, step 3). Its failure stops nothing. */
  fetchModelRuns?: (fetch: FetchLike) => Promise<ModelRun[]>;
  now: () => Date;
  /** Said before any heights are sent. */
  onNotice?: (text: string) => void;
  /** 15-minute rain: only in the automatic weather mode (Decision 3), as Update weather asks. */
  with15?: boolean;
  nav?: PrepareNavigator;
  store?: PreparedStore;
  origin?: string; sleep?: (ms: number) => Promise<void>; timeoutMs?: number;
};

const DAY_MS = 86_400_000;
const HOURS_BATCH = 200;
/** As Update weather's tap (refresh.ts): no second request within 30 minutes, whatever asks. */
const WEATHER_GAP_MS = 30 * 60_000;
const STATION_NEAR_KM = 0.1;

/** Ends the whole run: the route it was for isn't the stored one any more. */
const routeGone = (e: unknown): boolean => e instanceof RouteGoneError;

const noteFor = (e: unknown, otherwise: string): string => (isStorageFull(e) ? W.appPrepStorageFullStep : otherwise);

// ---- heights -----------------------------------------------------------------------------------------------------------

async function heightsStep(deps: PrepareDeps, store: PreparedStore, online: boolean, trip: Trip): Promise<{ report: StepReport; trip: Trip }> {
  const missing = trip.route.points.some((p) => p.ele === null);
  let route = trip.route;
  let report: StepReport = { step: 'heights', ok: true, note: null };
  if (missing) {
    if (!online) report = { step: 'heights', ok: false, note: W.appPrepNoConnection };
    else {
      deps.onNotice?.(W.appPrepHeightsNotice);
      let looked: Route | null = null;
      try {
        // Only a route without heights needs this: a chunk of its own, so the first screen does not carry it.
        looked = await (await heightsCode()).routeWithHeights(route, deps, store);
      } catch {
        looked = null;
      }
      if (looked) route = looked;
      else report = { step: 'heights', ok: false, note: W.appPrepHeightsFailed };
    }
  }
  // Stages and the grid are fixed only now, with the heights final.
  if (route === trip.route && route.stages.length > 0 && route.sampleGrid.length > 0) return { report, trip };
  const planner = await import('../core/route/planned.ts').catch(() => null);
  if (!planner) return { report: { step: 'heights', ok: false, note: W.appLazyFailed }, trip };
  const local = readLocalSettings().settings;
  const current = await store.readTrip();
  if (!current || current.journey?.id !== trip.journey?.id || current.route.id !== trip.route.id) throw new RouteGoneError();
  const planned = planner.planned(route, { keepEnds: current.journey?.days ? current.route.stages : undefined,
    flatKph: current.flatKph, pace: current.pace ?? local.pace, nights: local.nights });
  try {
    await store.saveTrip({ ...current, route: planned });
  } catch (e) {
    // Another window changed the trip, or there's no room: the next steps go on with the route that is stored.
    return { report: { step: 'heights', ok: false, note: noteFor(e, W.appPrepSaveFailed) }, trip: current };
  }
  return { report, trip: { ...current, route: planned } };
}

// ---- places ------------------------------------------------------------------------------------------------------------

/** The route's zones from the bundled file; null when it can't be read. Also Trip's route summary's (TRIP-LOCAL-ZONE). */
export async function zonesOfRoute(deps: Pick<PrepareDeps, 'fetch'>, route: Route): Promise<ZoneSpan[] | null> {
  try {
    // The map index and decoder are only needed once there is a route.
    const { routeZones, loadBoundaries, loadCoverage } = await import('./boundaries.ts');
    const base = loadBoundaries(deps.fetch);
    const spans = routeZones(route, await base);
    return spans.some(s => s.country === 'XX') ? routeZones(route, await loadCoverage(deps.fetch, base)) : spans;
  } catch {
    return null;
  }
}

const dedupe = <T>(list: T[], keyOf: (x: T) => string): T[] => [...new Map(list.map((x) => [keyOf(x), x])).values()];

/** A kilometre with data: inside the countries the manifest holds, with every listed tile near it saved (section 9.10). */
function coveredBy(report: TileReport, zones: ZoneSpan[] | null, corridor: ManifestTile[]): (km: Km, p: LatLng) => boolean {
  if (zones === null) return (_km, p) => corridor.some((t) => tileHolds(t, p, CORRIDOR_KM));
  const held = new Set(Object.entries(report.manifest.countries).filter(([, c]) => c.status !== 'missing').map(([code]) => code));
  return (km) => {
    const span = zones.find((z) => km >= z.fromKm && km <= z.toKm);
    return span !== undefined && held.has(span.country);
  };
}

/** Matches the route to all that's saved. Run again after more tiles, it gives the same as if they had all come at once. */
async function matchAll(store: PreparedStore, route: Route, idx: SegmentIndex, report: TileReport, zones: ZoneSpan[] | null, onlyPlaces: boolean): Promise<{ fromKm: Km; toKm: Km }[]> {
  const data = await store.readTileData();
  const matches = matchPlaces(data.places, route, idx);
  const matched = new Set(matches.map((m) => m.placeId));
  // Only what an answer can read stays: a corridor holds many times as much, and every open of the app reads it all.
  const places = data.places.filter((p) => matched.has(p.id) || keepOffRoute(p));
  const roofs: Roof[] = dedupe(data.roofs, (r) => `${r.kind}|${r.lat}|${r.lon}`);
  const nearRoofs = [...new Set(matchRoofs(roofs, route).map((m) => m.roof))];
  const rescuePoints = rescuePointsNear(dedupe(data.rescuePoints, (r) => `${r.ref}|${r.lat}|${r.lon}`), route);
  const saved = new Set(report.saved.map(tileKey));
  const savedKm = savedKmRanges(route, report.manifest.tiles, saved, coveredBy(report, zones, report.manifest.tiles));
  return store.saveMatched(route.id, { places, roofs: nearRoofs, rescuePoints, matches, savedKm }, onlyPlaces);
}

/** The kilometres of the route that have no place data, as "a–b, c–d"; null when there are none. Edges within 50 m are none. */
function withoutData(route: Route, savedKm: { fromKm: Km; toKm: Km }[], stretch?: Stretch): string | null {
  const gaps = placeGaps(savedKm, stretch?.fromKm ?? 0, stretch?.toKm ?? route.lengthKm)
    .filter(([a, b]) => stretch || b - a > 0.05);
  return gaps.length === 0 ? null : gaps.map(([a, b]) => `${showKm(a)}–${showKm(b)}`).join(', ');
}

async function placesStep(deps: PrepareDeps, store: PreparedStore, online: boolean, trip: Trip, onProgress: (done: number, total: number) => void): Promise<{ report: StepReport; tiles: TileReport | null }> {
  const { route } = trip;
  const zones = await zonesOfRoute(deps, route);
  if (zones) await store.saveZones(route.id, zones);

  let idx: SegmentIndex | undefined;
  const index = () => idx ??= buildSegmentIndex(route);
  const tileStore: TileStore = {
    readRun: store.readRun, savedTileKeys: store.savedTileKeys, readStage: store.readStage, stagedTileKeys: store.stagedTileKeys,
    startRun: (run) => store.startRun(run, route.id),
    saveTiles: (content, report) => store.saveTiles(content.map(tile => routeTile(route, index(), tile)), report, route.id),
    startStage: (run) => store.startStage(run, route.id), dropStage: store.dropStage, bumpStage: store.bumpStage,
    stageTiles: (list, buildId) => store.stageTiles(list, buildId, route.id),
    swapIn: (buildId) => store.swapIn(buildId, route.id),
  };
  let tiles: TileReport | null = null;
  let note: string | null = null;
  if (online) {
    try {
      const { stretch } = deps;
      tiles = await downloadTiles(route, {
        fetch: deps.fetch, store: tileStore, onProgress,
        ...(stretch && { stretch: (await import('../core/route/trip-map.ts')).mapSection(route, stretch.fromKm, stretch.toKm).points }),
        ...(deps.origin === undefined ? {} : { origin: deps.origin }),
        ...(deps.sleep === undefined ? {} : { sleep: deps.sleep }),
        ...(deps.timeoutMs === undefined ? {} : { timeoutMs: deps.timeoutMs }),
      });
    } catch (e) {
      if (routeGone(e)) throw e;
      note = isStorageFull(e) ? W.appPrepStorageFullStep : W.appPrepPacksNoAnswer;
    }
  } else {
    const run = await store.readRun();
    if (run) {
      const had = await store.savedTileKeys();
      const notSaved = run.manifest.tiles.filter((t) => !had.has(tileKey(t)));
      tiles = {
        buildId: run.buildId, manifest: run.manifest, saved: run.manifest.tiles.filter((t) => had.has(tileKey(t))),
        failed: notSaved.map((tile) => ({ tile, reason: 'no-connection' })),
      };
    }
    if (!tiles || tiles.failed.length > 0) note = W.appPrepNoConnection;
  }

  if (!tiles) return { report: { step: 'places', ok: false, note: note ?? (zones ? W.appPrepPacksNoAnswer : W.appPrepZonesMissing) }, tiles: null };

  if (tiles.saved.length > 0) {
    // A wish to the browser, which may say no. Its absence is no error.
    try {
      const granted = await deps.nav?.storage?.persist?.();
      if (granted !== undefined && online) await store.savePersist(granted, deps.now());
    } catch {
      /* nothing depends on it */
    }
  }

  const full = tiles.failed.some((f) => f.reason === STORAGE_FULL) || tiles.pending?.full === true;
  let savedKm: { fromKm: Km; toKm: Km }[];
  try {
    savedKm = await matchAll(store, route, index(), tiles, zones, !!deps.stretch);
  } catch (e) {
    if (routeGone(e)) throw e;
    if (!isStorageFull(e)) return { report: { step: 'places', ok: false, note: W.appPrepPlacesNotMatched }, tiles };
    return { report: { step: 'places', ok: false, note: W.appPrepStorageFull(tiles.saved.length, tiles.manifest.tiles.length) }, tiles };
  }
  const gaps = withoutData(route, savedKm, deps.stretch);
  if (tiles.pending?.dropped === 'room') note = W.appPrepNewDataNoRoom;
  else if (tiles.pending?.dropped === 'tries') note = W.appPrepNewDataDropped;
  else if (full) note = tiles.pending ? W.appPrepStorageFullStep : W.appPrepStorageFull(tiles.saved.length, tiles.manifest.tiles.length);
  else if (note === null && tiles.pending) note = W.appPrepNewDataUnfinished;
  else if (deps.stretch && tiles.failed.some(f => f.reason === 'build-gone')) note = W.appPrepNewDataUnfinished;
  else if (note === null && tiles.failed.length > 0) note = W.appPrepTilesFailed(tiles.failed.length);
  else if (note === null && zones === null) note = W.appPrepZonesMissing;
  // Said plainly whatever else is said: a stretch with no place data, outside the covered countries or not saved.
  else if (note === null && gaps !== null) note = [...(tiles.restartedFrom ? [W.appPrepPacksRestarted] : []), W.appPrepNoPlaceData(gaps)].join(' ');
  if (note !== null) return { report: { step: 'places', ok: false, note }, tiles };
  return { report: { step: 'places', ok: true, note: tiles.restartedFrom ? W.appPrepPacksRestarted : null }, tiles };
}

// ---- hours -------------------------------------------------------------------------------------------------------------

const startZoneOf = (zones: ZoneSpan[]): string => zones[0]?.timeZone ?? 'UTC';


function nearStations(places: Place[]): (p: Place) => boolean {
  const stations = places.filter((p) => p.kind === 'station');
  return (p) => stations.some((s) => haversineKm(s, p) <= STATION_NEAR_KM);
}

/** Hour spans for the matched places, batch by batch, through the lazy chunk that alone reaches the library. */
/** Resolves to how many places were worked out. */
async function workOutHours(store: Pick<PreparedStore, 'saveHours'>, routeId: string, places: Place[], matched: ReadonlySet<string>, from: string, toExclusive: string, onProgress: (done: number, total: number) => void = () => undefined): Promise<number> {
  const { placeSpans, wallToInstant } = await loadHours();
  const cache = new Map<string, PlaceHours['spans']>();
  const near = nearStations(places);
  const midnight = (iso: string, zone: string): Date => {
    const [y, m, d] = iso.split('-').map(Number) as [number, number, number];
    return wallToInstant(y, m, d, 0, 0, zone);
  };
  let batch: PlaceHours[] = [];
  const flush = async (): Promise<void> => {
    if (batch.length === 0) return;
    await store.saveHours(routeId, batch);
    batch = [];
  };
  const worked = places.filter((p) => matched.has(p.id) && p.kind !== 'settlement');
  for (const [n, place] of worked.entries()) {
    if (n % HOURS_BATCH === 0) onProgress(n, worked.length);
    const windowStart = midnight(from, place.timeZone);
    const windowEnd = midnight(toExclusive, place.timeZone);
    const rule = ruleClassOf(place, near(place));
    // Outside the first countries no holidays are known: their PH rules go, as for a refreshed stretch.
    const tag = (raw: string | null): string | null => withoutUnknownHolidays(raw, place.country);
    batch.push({ placeId: place.id, windowStart, windowEnd, spans: placeSpans(tag(place.openingHours), place, rule, windowStart, windowEnd, {}, cache) });
    // "Mapped but not prepared never counts for a meal": the kitchen's hours are a record of their own.
    const kitchen = place.stop?.kitchenHours;
    if (kitchen) {
      batch.push({ placeId: kitchenHoursId(place.id), windowStart, windowEnd, spans: placeSpans(tag(kitchen), place, { kind: 'other', nearStation: false }, windowStart, windowEnd, {}, cache) });
    }
    if (batch.length >= HOURS_BATCH) await flush();
  }
  await flush();
  return worked.length;
}

/** Every holiday zone the route or a place on it lies in. */
function zonesNamed(zones: ZoneSpan[], places: Place[]): string[] {
  const named = new Set<string>();
  for (const z of zones) if (z.holidayZone !== null) named.add(z.holidayZone);
  for (const p of places) if (p.holidayZone !== null) named.add(p.holidayZone);
  return [...named];
}

async function hoursStep(store: PreparedStore, trip: Trip, zones: ZoneSpan[], now: Date, onProgress: (done: number, total: number) => void): Promise<StepReport> {
  try {
    const { places } = await store.readTileData();
    const matched = new Set(await readMatchedIds());
    const today = localIsoDate(now, startZoneOf(zones));
    const { from, toExclusive } = windowDates(trip, today);
    const worked = await workOutHours(store, trip.route.id, places, matched, from, toExclusive, onProgress);
    const { holidaysFor } = await loadHours();
    await store.saveHolidays(trip.route.id, holidaysFor(zonesNamed(zones, places), from, addDaysIso(toExclusive, -1)));
    return worked === 0 ? { step: 'hours', ok: false, note: W.appPrepNoHours } : { step: 'hours', ok: true, note: null };
  } catch (e) {
    if (routeGone(e)) throw e;
    return { step: 'hours', ok: false, note: noteFor(e, W.appPrepHoursFailed) };
  }
}

// ---- weather -----------------------------------------------------------------------------------------------------------

/** The model-run check, of the models that matter for this route; one read for only some of them counts as none. */
async function runsFor(deps: PrepareDeps, route: Route, zones: ZoneSpan[]): Promise<ModelRun[]> {
  try {
    const zone = zoneLookupOf(zones);
    const models = modelsForRoute(route.points, (p) => zone((p as Route['points'][number]).km).country);
    const read = (await deps.fetchModelRuns?.(deps.fetch)) ?? [];
    const mattering = read.filter((r) => models.includes(r.model));
    return models.length > 0 && models.every((m) => mattering.some((r) => r.model === m)) ? mattering : [];
  } catch {
    return [];
  }
}

async function weatherStep(deps: PrepareDeps, store: PreparedStore, online: boolean, trip: Trip, zones: ZoneSpan[], now: Date): Promise<StepReport> {
  if (!online) return { step: 'weather', ok: false, note: W.appPrepNoConnection };
  const { route } = trip;
  try {
    const grid = gridPoints(route);
    if (grid.length === 0) return { step: 'weather', ok: false, note: W.appPrepWeatherFailed };
    // The turn to ask, held with Update weather's: a forecast fetched minutes ago stays, and no second request is sent.
    if (!(await store.reserveWeather(route.id, now, WEATHER_GAP_MS))) {
      if (await readForecastDate()) return { step: 'weather', ok: true, note: W.appPrepWeatherRecent };
      // Asked minutes ago (a reload during its wait, say) and nothing saved: nothing is asked now, and it says when it can be.
      return { step: 'weather', ok: false, note: await (await heightsCode()).spacedNote(startZoneOf(zones), WEATHER_GAP_MS) };
    }
    const runs = await runsFor(deps, route, zones);
    const today = localIsoDate(now, startZoneOf(zones));
    const forecast = await deps.fetchForecast(grid, {
      days: tripForecastDays(trip, today), with15: deps.with15 ?? WEATHER_MODE === 'auto', fetch: deps.fetch, now: () => now, runs,
      // Inside the turn reserved above: a minute's limit is waited out and the same request sent once more (9 Nov 2026).
      retry: (await heightsCode()).toldRetry(deps, startZoneOf(zones), ''),
    });
    await store.saveForecast(route.id, runs.length > 0 && forecast.runs.length === 0 ? { ...forecast, runs } : forecast, now);
    return { step: 'weather', ok: true, note: null };
  } catch (e) {
    if (routeGone(e)) throw e;
    return { step: 'weather', ok: false, note: noteFor(e, W.appPrepWeatherFailed) };
  }
}

async function baselineStep(deps: PrepareDeps, store: PreparedStore, online: boolean, trip: Trip, zones: ZoneSpan[], now: Date): Promise<StepReport> {
  if (!online) return { step: 'baseline', ok: false, note: W.appPrepNoConnection };
  try {
    // The window's own end: for a rider behind the plan it reaches past the planned end, so the current month is in.
    const { from, toExclusive } = windowDates(trip, localIsoDate(now, startZoneOf(zones)));
    const last = addDaysIso(toExclusive, -4);
    const months = new Set<number>();
    for (let d = from; d <= last; d = addDaysIso(d, 1)) months.add(Number(d.slice(5, 7)));
    await store.saveBaseline(trip.route.id, await deps.fetchBaseline(baselinePoints(trip.route), [...months], deps.fetch));
    return { step: 'baseline', ok: true, note: null };
  } catch (e) {
    if (routeGone(e)) throw e;
    return { step: 'baseline', ok: false, note: noteFor(e, W.appPrepBaselineFailed) };
  }
}

// ---- the whole ----------------------------------------------------------------------------------------------------------

function browserNavigator(): PrepareNavigator {
  return typeof navigator === 'undefined' ? {} : (navigator as unknown as PrepareNavigator);
}

async function keepAwake(nav: PrepareNavigator): Promise<() => Promise<void>> {
  try {
    const lock = await nav.wakeLock?.request('screen');
    return async () => {
      try {
        await lock?.release();
      } catch {
        /* the phone took it back already */
      }
    };
  } catch {
    return async () => undefined;
  }
}

/** Runs the steps in order. Never throws for a failed step; a trip is marked prepared when they end, also partly (Decision 2). */
export async function prepareTrip(deps: PrepareDeps, onProgress: (step: StepName, done: number, total: number) => void): Promise<StepReport[]> {
  const store = deps.store ?? preparedStore;
  const first = await store.readTrip();
  if (!first) return [];
  const { stretch } = deps;
  if (stretch && (stretch.routeId !== first.route.id ||
    !(0 <= stretch.fromKm && stretch.fromKm < stretch.toKm && stretch.toKm <= first.route.lengthKm))) {
    return [{ step: 'places', ok: false, note: W.appPrepRouteReplaced }];
  }
  const release = await keepAwake(deps.nav ?? browserNavigator());
  const reports: StepReport[] = [];
  let step: StepName = stretch ? 'places' : 'heights';
  const begin = (name: StepName): void => {
    step = name;
    onProgress(name, 0, 1);
  };
  /** A step that blows up in a way of its own is that step's failure; the next ones still run. */
  const failed = (name: StepName, e: unknown): StepReport => {
    if (routeGone(e)) throw e;
    return { step: name, ok: false, note: noteFor(e, W.appPrepSaveFailed) };
  };
  try {
    const { online } = await checkConnectivity(deps.fetch);
    if (stretch && !online) return [{ step: 'places', ok: false, note: W.appPrepNoConnection }];
    let trip = first;
    if (!stretch) {
      begin('heights');
      try {
        const heights = await heightsStep(deps, store, online, first);
        reports.push(heights.report);
        trip = heights.trip;
      } catch (e) {
        reports.push(failed('heights', e));
      }
    }

    begin('places');
    let tiles: TileReport | null = null;
    try {
      const places = await placesStep(deps, store, online, trip, (done, total) => onProgress('places', done, total));
      reports.push(places.report);
      tiles = places.tiles;
    } catch (e) {
      reports.push(failed('places', e));
    }
    const zones = await readStoredZones();
    // The rider may have changed the date, speed, pace or nights while places downloaded: the later steps go by the trip as it is
    // stored now (the same route; a replaced one stops the run).
    const current = await store.readTrip();
    if (!current || current.route.id !== trip.route.id) throw new RouteGoneError();
    trip = current;

    begin('hours');
    reports.push(await hoursStep(store, trip, zones, deps.now(), (done, total) => onProgress('hours', done, total)));
    // A repair must not change the itinerary, advance the last full download
    // date or ask for elevations or weather in the background.
    if (stretch) return reports;
    // With places and their hours saved, each day ends at a place to sleep near its planned end (owner, 9 Nov 2026), judged for its
    // night with those hours (review of PR 101, I1), before the forecast and the archive are asked for its grid (heights.ts).
    trip = await (await heightsCode()).settleDayStops(deps.now(), store, trip);
    begin('weather');
    reports.push(await weatherStep(deps, store, online, trip, zones, deps.now()));
    begin('baseline');
    reports.push(await baselineStep(deps, store, online, trip, zones, deps.now()));

    begin('save');
    const held = await readPrepared();
    const run = tiles ? null : await readPackRun();
    const record: PreparedRecord = {
      at: deps.now(), steps: [...reports],
      build: tiles ? {
        id: tiles.buildId, builtAt: tiles.manifest.builtAt,
        countries: Object.fromEntries(Object.entries(tiles.manifest.countries).map(([code, c]) => [code, c.sourceDate])),
      } : run ? {
        // The places step broke midway: the record names the build the stored data is of.
        id: run.buildId, builtAt: run.manifest.builtAt,
        countries: Object.fromEntries(Object.entries(run.manifest.countries).map(([code, c]) => [code, c.sourceDate])),
      } : held?.build ?? null,
      forecastFetchedAt: await readForecastDate(), baselineYears: await readBaselineYears(),
    };
    try {
      await store.savePrepared(trip.route.id, record);
      reports.push({ step: 'save', ok: true, note: null });
    } catch (e) {
      if (routeGone(e)) throw e;
      reports.push({ step: 'save', ok: false, note: noteFor(e, W.appPrepSaveFailed) });
    }
    return reports;
  } catch (e) {
    if (routeGone(e)) return [...reports, { step, ok: false, note: W.appPrepRouteReplaced }];
    return [...reports, { step, ok: false, note: noteFor(e, W.appPrepSaveFailed) }];
  } finally {
    await release();
  }
}

// ---- a trip past its window (section 4.5) --------------------------------------------------------------------------------

type IdleRequest = (run: () => void) => void;

function browserIdle(run: () => void): void {
  const idle = (globalThis as { requestIdleCallback?: (cb: () => void) => unknown }).requestIdleCallback;
  if (idle) idle(run);
  else setTimeout(run, 0);
}

/**
 * When the trip runs past the worked-out window, works out the hours again on the phone, offline too, in idle time, after the
 * answers on screen are shown. The UI calls this once a screen is up. Resolves to whether it did anything.
 */
export async function catchUpHours(now: Date, o: { requestIdle?: IdleRequest; store?: Pick<PreparedStore, 'saveHours'> } = {}): Promise<boolean> {
  const hours = await readHours();
  const trip = await readTrip();
  if (!trip || hours.length === 0 || !Number.isFinite(now.getTime())) return false;
  const ends = Math.min(...hours.map((h) => h.windowEnd.getTime()));
  // Tomorrow's answers read the window too.
  if (now.getTime() + DAY_MS < ends) return false;
  await new Promise<void>((resolve) => (o.requestIdle ?? browserIdle)(resolve));

  const zones = await readStoredZones();
  const today = localIsoDate(now, startZoneOf(zones));
  const { from, toExclusive } = windowDates(trip, today);
  const { places } = await readTileData();
  const matched = new Set(await readMatchedIds());
  const store = o.store ?? preparedStore;
  await workOutHours(store, trip.route.id, places, matched, from, toExclusive);
  const { holidaysFor } = await loadHours();
  const named = zonesNamed(zones, places);
  const held = await readHeldHolidays();
  const fresh = holidaysFor(named, from, addDaysIso(toExclusive, -1));
  await preparedStore.saveHolidays(trip.route.id, Object.fromEntries(named.map((z) => [z, [...new Set([...(held[z] ?? []), ...(fresh[z] ?? [])])].sort()])));
  markChanged('day');
  return true;
}
