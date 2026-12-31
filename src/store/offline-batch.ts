// The page and the one-shot module worker run exactly the same transactions.
// Keep this chunk free of UI imports. No connection or transaction crosses the worker boundary.
// All three operations require an existing trip, even if the device was wiped during worker startup.
import type { TileContent, TileId } from '../core/places/types.ts';
import type { PlaceHours } from '../core/types.ts';
import type { Matched } from './prepared.ts';
import { CURRENT, inExistingTx, writeRows } from './db.ts';
import { mergeRanges, ONLY_PLACES, PACK_RUN_META, RouteGoneError, SAVED_KM_META, STRETCHES_META, usableSavedKm } from './offline-fields.ts';

type Tiles = { kind: 'tiles'; routeId?: string; buildId: string; saved: (TileId & { key: string })[]; content: TileContent[] };
type Hours = { kind: 'hours'; routeId: string; batch: PlaceHours[] };
type Matches = { kind: 'matched'; routeId: string; data: Matched; onlyPlaces: boolean };
type Batch = Tiles | Hours | Matches;
type Result = Matched['savedKm'] | void;

function write(batch: Batch): Promise<Result> {
  const stores = batch.kind === 'hours' ? ['hours'] :
    ['places', 'roofs', 'rescuePoints', 'meta', ...(batch.kind === 'tiles' ? ['savedTiles'] : ['matches', 'hours'])];
  return inExistingTx([...stores, 'trip'], async tx => {
    const trip = await tx.objectStore('trip').get(CURRENT) as { route?: { id?: string } } | undefined;
    if (!trip || (batch.routeId !== undefined && trip.route?.id !== batch.routeId)) throw new RouteGoneError();
    if (batch.kind === 'hours') return writeRows(batch.batch, h => tx.objectStore('hours').put(h));
    if (batch.kind === 'tiles') {
      const { content, buildId, saved } = batch;
      const run = await tx.objectStore('meta').get(PACK_RUN_META) as { buildId?: string } | undefined;
      if (run?.buildId !== buildId) throw new RouteGoneError();
      for (const c of content) {
        await writeRows(c.places, p => tx.objectStore('places').put(p));
        await writeRows(c.roofs, r => tx.objectStore('roofs').add(r));
        await writeRows(c.rescuePoints, r => tx.objectStore('rescuePoints').add({ ...r, kms: [] }));
      }
      for (const { key, z, x, y } of saved) await tx.objectStore('savedTiles').put({ buildId, z, x, y }, key);
      return;
    }
    const { data: m, onlyPlaces } = batch;
    // Hours of a place no longer kept go with it, or their old window would keep the catch-up of hours running.
    const kept = new Set(m.places.map((p) => p.id));
    const hours = tx.objectStore('hours');
    for (const key of await hours.getAllKeys()) {
      const id = String(key).replace(/:kitchen$/, '');
      if (!kept.has(id)) await hours.delete(key);
    }
    for (const name of ['places', 'roofs', 'rescuePoints', 'matches']) await tx.objectStore(name).clear();
    await writeRows(m.places, p => tx.objectStore('places').put(p));
    await writeRows(m.roofs, r => tx.objectStore('roofs').add(r));
    await writeRows(m.rescuePoints, r => tx.objectStore('rescuePoints').add(r));
    await writeRows(m.matches, x => tx.objectStore('matches').add(x));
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

// Never replay a dispatched batch: a worker crash could follow a successful commit.
// If a browser cannot start a module worker, no write was sent and the page can do it.
async function dispatch(batch: Batch, count: number): Promise<Result> {
  // Avoid worker startup and structured cloning for small batches.
  if (count < 128 || typeof Worker === 'undefined' || !import.meta.url) return write(batch);
  let worker: Worker;
  try { worker = new Worker(import.meta.url, { type: 'module' }); }
  catch { return write(batch); }
  try {
    return await new Promise<Result>((resolve, reject) => {
      let started = false;
      worker.onerror = event => {
        event.preventDefault();
        if (!started) resolve(write(batch));
        else reject(new Error(event.message));
      };
      worker.onmessageerror = () => reject(new DOMException('Unreadable write result', 'DataCloneError'));
      worker.onmessage = ({ data }) => {
        if (!started) {
          started = true;
          try { worker.postMessage(batch); } catch (error) { reject(error); }
        } else if (data.error) {
          reject(data.error === 'RouteGoneError' ? new RouteGoneError() : new DOMException(data.message, data.error));
        } else resolve(data.result);
      };
    });
  } finally { worker.terminate(); }
}

export function saveBatch(batch: Tiles | Hours, count: number): Promise<void>;
export function saveBatch(batch: Matches, count: number): Promise<Matched['savedKm']>;
export function saveBatch(batch: Batch, count: number): Promise<Result> {
  return dispatch(batch, count);
}

if (typeof window === 'undefined' && typeof self !== 'undefined' && typeof self.postMessage === 'function') {
  self.onmessage = ({ data }: MessageEvent<Batch>) => {
    void write(data).then(result => self.postMessage({ result }),
      error => self.postMessage({ error: error?.name || 'Error', message: error?.message }));
  };
  self.postMessage('ready');
}
