// What Get ready offline writes (spec sections 4.4 and 5). Every write says which route it's for, and is refused when that
// isn't the stored one any more, so a route replaced during preparation gets nothing of the old. Route-bound records in `meta`
// carry the route's prefix, so replacing the route removes them.
import type { Baseline, Place, PlaceHours, RescuePoint, Roof, RouteMatch, StoredForecast, ZoneSpan } from '../core/types.ts';
import { markChanged, tracked } from './changed.ts';
import { CURRENT, inExistingTx, inTx, ROUTE_META_PREFIX } from './db.ts';
import type { Tx } from './db.ts';
import { HOLIDAYS_META, SAVED_KM_META, ZONES_META } from './inputs.ts';
import { usableHolidays, usableZones } from './rules.ts';
import { readTrip, RouteGoneError, saveTrip } from './trip.ts';
import { bumpStage, dropStage, readPackRun, readStage, saveTiles, savedTileKeys, stagedTileKeys, stageTiles, startPackRun, startStage, swapIn } from './packs.ts';
import { mergeRanges, STRETCHES_META } from './stretch.ts';
import { usableSavedKm } from './rules.ts';
import { PREPARED_META, reserveWeatherFetch, saveForecast as keepForecast } from './weather.ts';

/** The steps' record. That the trip is prepared at all is weather.ts's mark (PREPARED_META), set in the same transaction. */
export const ONLY_PLACES = `${ROUTE_META_PREFIX}onlyPlaces`;
export const PREPARED_STEPS_META = `${ROUTE_META_PREFIX}preparedSteps`;
/**
 * Heights the elevation service has answered for a route still missing some, by the coordinates sent (3 decimals): Try again asks
 * only for the others (9 Nov 2026). Route-bound, so a replaced route keeps none.
 */
export const KEPT_HEIGHTS_META = `${ROUTE_META_PREFIX}keptHeights`;
/** The browser's answer to the request for persistent storage: of this device, so it stays when the route goes. */
export const PERSIST_META = 'storagePersist';

export type PreparedStep = { step: string; ok: boolean; note: string | null };
/** That the steps have ended, also partly, and the dates of what they saved (section 5, step 5). */
export type PreparedRecord = {
  at: Date; steps: PreparedStep[];
  build: { id: string; builtAt: string; countries: Record<string, string | null> } | null;
  forecastFetchedAt: Date | null; baselineYears: string | null;
};

async function guarded<T>(routeId: string, stores: string[], work: (tx: Tx) => Promise<T>): Promise<T> {
  return tracked(inExistingTx([...stores, 'trip'], async (tx) => {
    const trip = (await tx.objectStore('trip').get(CURRENT)) as { route?: { id?: unknown } } | undefined;
    if (trip?.route?.id !== routeId) throw new RouteGoneError();
    return work(tx);
  }));
}

export type TileData = { places: Place[]; roofs: Roof[]; rescuePoints: RescuePoint[] };

/** Everything the saved tiles hold, for matching to the route. */
export function readTileData(): Promise<TileData> {
  return inTx(['places', 'roofs', 'rescuePoints'], 'readonly', async (tx) => ({
    places: (await tx.objectStore('places').getAll()) as Place[],
    roofs: (await tx.objectStore('roofs').getAll()) as Roof[],
    rescuePoints: (await tx.objectStore('rescuePoints').getAll()) as RescuePoint[],
  }));
}

export type Matched = TileData & { matches: RouteMatch[]; savedKm: { fromKm: number; toKm: number }[] };

/**
 * The route's matches and what stays of the tiles, in one transaction: a place never reads as matched without its record.
 * A refreshed stretch's kilometres stay saved. Resolves to the saved kilometres as stored.
 */
export function saveMatched(routeId: string, m: Matched, onlyPlaces = false): Promise<Matched['savedKm']> {
  return guarded(routeId, ['places', 'roofs', 'rescuePoints', 'matches', 'hours', 'meta'], async (tx) => {
    // Hours of a place no longer kept go with it, or their old window would keep the catch-up of hours running.
    const kept = new Set(m.places.map((p) => p.id));
    const hours = tx.objectStore('hours');
    for (const key of await hours.getAllKeys()) {
      const id = String(key).replace(/:kitchen$/, '');
      if (!kept.has(id)) await hours.delete(key);
    }
    for (const name of ['places', 'roofs', 'rescuePoints', 'matches']) await tx.objectStore(name).clear();
    for (const p of m.places) await tx.objectStore('places').put(p);
    for (const r of m.roofs) await tx.objectStore('roofs').add(r);
    for (const r of m.rescuePoints) await tx.objectStore('rescuePoints').add(r);
    for (const x of m.matches) await tx.objectStore('matches').add(x);
    const stretches = usableSavedKm(await tx.objectStore('meta').get(STRETCHES_META));
    const savedKm = mergeRanges([...m.savedKm, ...stretches]);
    await tx.objectStore('meta').put(savedKm, SAVED_KM_META);
    // Prevent automatic overnight searches from moving stage ends after a
    // partial repair, even across a reload. A full update resumes them.
    if (onlyPlaces) await tx.objectStore('meta').put(true, ONLY_PLACES);
    else await tx.objectStore('meta').delete(ONLY_PLACES);
    return savedKm;
  });
}

export async function saveZones(routeId: string, zones: ZoneSpan[]): Promise<void> {
  await guarded(routeId, ['meta'], async (tx) => { await tx.objectStore('meta').put(zones, ZONES_META); });
  markChanged('day');
}

export const saveHolidays = (routeId: string, holidays: Record<string, string[]>): Promise<void> =>
  guarded(routeId, ['meta'], async (tx) => { await tx.objectStore('meta').put(holidays, HOLIDAYS_META); });

/** One batch of hour records, whole. */
export const saveHours = (routeId: string, batch: PlaceHours[]): Promise<void> =>
  guarded(routeId, ['hours'], async (tx) => { for (const h of batch) await tx.objectStore('hours').put(h); });

/** Through Update weather's own write: never over a newer forecast, never over another route. */
export async function saveForecast(routeId: string, forecast: StoredForecast, now: Date): Promise<void> {
  if ((await keepForecast(routeId, forecast, now)) === 'gone') throw new RouteGoneError();
}

/** The turn to ask the weather service, shared with Update weather. */
export const reserveWeather = (routeId: string, now: Date, gapMs: number): Promise<boolean> => reserveWeatherFetch(routeId, now, gapMs);

export const saveBaseline = (routeId: string, baseline: Baseline): Promise<void> =>
  guarded(routeId, ['baseline'], async (tx) => { await tx.objectStore('baseline').put(baseline, CURRENT); });

/** The heights kept for this route, by "lat,lon" at 3 decimals; none for any other route, and none that is not a number. */
export async function readKeptHeights(routeId: string): Promise<Map<string, number>> {
  const raw = (await inTx(['meta'], 'readonly', (tx) => tx.objectStore('meta').get(KEPT_HEIGHTS_META))) as unknown;
  const kept = new Map<string, number>();
  if (typeof raw !== 'object' || raw === null || (raw as { routeId?: unknown }).routeId !== routeId) return kept;
  const list = (raw as { heights?: unknown }).heights;
  if (!Array.isArray(list)) return kept;
  for (const entry of list) {
    if (Array.isArray(entry) && typeof entry[0] === 'string' && typeof entry[1] === 'number' && Number.isFinite(entry[1])) kept.set(entry[0], entry[1]);
  }
  return kept;
}

/** Once every height is in, none need keeping (review of PR 98, M5). The route's id has changed by then: no route check. */
export const dropKeptHeights = (): Promise<void> => tracked(inTx(['meta'], 'readwrite', async (tx) => { await tx.objectStore('meta').delete(KEPT_HEIGHTS_META); }));

export const keepHeights = (routeId: string, heights: Map<string, number>): Promise<void> =>
  guarded(routeId, ['meta'], async (tx) => { await tx.objectStore('meta').put({ routeId, heights: [...heights] }, KEPT_HEIGHTS_META); });

export async function savePrepared(routeId: string, record: PreparedRecord): Promise<void> {
  await guarded(routeId, ['meta'], async (tx) => {
    await tx.objectStore('meta').put(record, PREPARED_STEPS_META);
    // As weather.ts's markPrepared: from now on Update weather may send.
    await tx.objectStore('meta').put(routeId, PREPARED_META);
  });
  markChanged('day');
}

export async function readPrepared(): Promise<PreparedRecord | null> {
  return inTx(['meta'], 'readonly', readPreparedIn);
}

export async function readPreparedIn(tx: Tx): Promise<PreparedRecord | null> {
  const raw = await tx.objectStore('meta').get(PREPARED_STEPS_META) as PreparedRecord | undefined;
  return raw && Array.isArray(raw.steps) && raw.steps.every(s => typeof s?.step === 'string' && typeof s.ok === 'boolean') ? raw : null;
}

export const savePersist = (granted: boolean, at: Date): Promise<void> =>
  tracked(inTx(['meta'], 'readwrite', async (tx) => { await tx.objectStore('meta').put({ granted, at }, PERSIST_META); }));

export async function readMatchedIds(): Promise<string[]> {
  const matches = (await inTx(['matches'], 'readonly', (tx) => tx.objectStore('matches').getAll())) as RouteMatch[];
  return matches.map((m) => m.placeId);
}

export const readStoredZones = async (): Promise<ZoneSpan[]> => usableZones(await inTx(['meta'], 'readonly', (tx) => tx.objectStore('meta').get(ZONES_META)));

export const readHeldHolidays = async (): Promise<Record<string, string[]>> => usableHolidays(await inTx(['meta'], 'readonly', (tx) => tx.objectStore('meta').get(HOLIDAYS_META)));

export async function readForecastDate(): Promise<Date | null> {
  const f = (await inTx(['forecast'], 'readonly', (tx) => tx.objectStore('forecast').get(CURRENT))) as StoredForecast | undefined;
  return f?.fetchedAt ?? null;
}

export async function readBaselineYears(): Promise<string | null> {
  const b = (await inTx(['baseline'], 'readonly', (tx) => tx.objectStore('baseline').get(CURRENT))) as Baseline | undefined;
  return b?.years ?? null;
}

export const readHours = (): Promise<PlaceHours[]> =>
  inTx(['hours'], 'readonly', async (tx) => (await tx.objectStore('hours').getAll()) as PlaceHours[]);

/** The store as preparation sees it. Tests put a full disk in its place. */
export const preparedStore = {
  readTrip, saveTrip, readRun: readPackRun, startRun: startPackRun, savedTileKeys, saveTiles, readStage, startStage, stagedTileKeys, stageTiles, swapIn, dropStage, bumpStage, readTileData, saveMatched,
  saveZones, saveHolidays, saveHours, saveForecast, reserveWeather, saveBaseline, savePrepared, savePersist, readKeptHeights, keepHeights, dropKeptHeights,
};
export type PreparedStore = typeof preparedStore;
