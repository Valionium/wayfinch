import { zoneLookupOf } from '../core/engines/tripday.ts';
import type { Position } from '../core/types.ts';
import { CHECKLIST_KEY, CURRENT, inTx } from './db.ts';
import { SAVED_KM_META, ZONES_META } from './inputs.ts';
import { tileKey } from '../core/places/tiles.ts';
import { checkOffline } from './offline-check.ts';
import { usableRun } from './packs.ts';
import { ONLY_PLACES, readPreparedIn } from './prepared.ts';
import { goodInstant, usableZones, zonesOrDevice } from './rules.ts';
import { PACK_RUN_META, readTripIn } from './trip.ts';

/** Picking the first tab needs only the trip and its dates. Only Trip reads and checks the larger records. */
export async function readOffline(now: Date, preview: boolean) {
  const snapshot = await inTx(['trip', 'places', 'matches', 'hours', 'meta', 'forecast', 'positions', 'savedTiles'], 'readonly', async tx => {
    const trip = await readTripIn(tx);
    if (!trip) return null;
    const meta = tx.objectStore('meta');
    const [prepared, zones, positions] = await Promise.all([readPreparedIn(tx), meta.get(ZONES_META), tx.objectStore('positions').getAll()]);
    const zone = zoneLookupOf(zonesOrDevice(usableZones(zones)))(0).timeZone;
    let lastPositionAt: Date | null = null;
    for (const p of positions as Position[]) {
      if (goodInstant(p?.at) && (!lastPositionAt || p.at > lastPositionAt)) lastPositionAt = p.at;
    }
    const base = { trip, prepared, zone, lastPositionAt };
    if (preview) return { base };
    const [ranges, list, forecast, places, matches, hours, run, keys, onlyPlaces] = await Promise.all([
      meta.get(SAVED_KM_META), meta.get(CHECKLIST_KEY), tx.objectStore('forecast').get(CURRENT),
      tx.objectStore('places').getAll(), tx.objectStore('matches').getAll(), tx.objectStore('hours').getAll(),
      meta.get(PACK_RUN_META), tx.objectStore('savedTiles').getAllKeys(), meta.get(ONLY_PLACES),
    ]);
    return { base, run, keys, onlyPlaces, records: { places, matches, hours, forecast, ranges, list } };
  });
  if (!snapshot) return null;
  const { base, records } = snapshot;
  // The check itself must work even when an app file has gone missing.
  // Count each active pack once, never staged copies or overlapping stages.
  const packs = records && usableRun(snapshot.run)?.manifest;
  const have = new Set(snapshot.keys);
  const packBytes = packs?.tiles.reduce((n, t) => n + (have.has(tileKey(t)) ? t.bytes : 0), 0);
  const info = records ? checkOffline(base.trip, now, base.zone, records)
    : { places: 0, forecastTo: null, forecastFetchedAt: null, nothingSaved: false };
  return { ...base, ...info, packBytes: packBytes ?? null, onlyPlaces: snapshot.onlyPlaces === true, packBuilt: packs?.builtAt.slice(0, 10) ?? null };
}
