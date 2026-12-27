import { rideEffort, type RideDay } from '../core/engines/personal-pace.ts';
import { markChanged, NewerDataError, RefusedError, tracked } from './changed.ts';
import { inTx, type Tx } from './db.ts';
import { goodDate } from './rules.ts';

// Private across trips. The day and load identify a daily total, including
// when a backup returns to this device.
const KEY = 'personal-ride-times';
const key = (r: RideDay) => r.date + '/' + r.loaded;
export function times(raw: unknown): RideDay[] | null {
  if (!Array.isArray(raw) || raw.length > 10000) return null;
  const seen = new Set<string>();
  const result: RideDay[] = [];
  for (const r of raw as RideDay[]) {
    if (!r || !goodDate(r.date) || typeof r.loaded !== 'boolean' || seen.has(key(r)) ||
      !(Number.isFinite(r.km) && r.km > 0 && r.km <= 1500 && Number.isInteger(r.km * 10)) ||
      !(Number.isInteger(r.up) && r.up >= 0 && r.up <= 30000) ||
      !(Number.isInteger(r.minutes) && r.minutes > 0 && r.minutes <= 1440)) return null;
    const kph = rideEffort(r) * 60 / r.minutes;
    if (kph < 2 || kph > 80) return null;
    seen.add(key(r));
    const { date, loaded, km, up, minutes } = r;
    result.push({ date, loaded, km, up, minutes });
  }
  return result.sort((a, b) => key(b).localeCompare(key(a)));
}

export async function exportTimes(tx: Tx) {
  const raw: unknown = await tx.objectStore('meta').get(KEY);
  if (raw === undefined) return [];
  const all = times(raw);
  if (!all) throw new RefusedError();
  return all;
}

async function store(tx: Tx, rows: RideDay[]) {
  const all = times(rows);
  if (!all) throw new RefusedError();
  if (all.length) await tx.objectStore('meta').put(all, KEY);
  else await tx.objectStore('meta').delete(KEY);
  return all;
}
export async function importTimes(tx: Tx, incoming: RideDay[]) {
  const keys = new Set(incoming.map(key));
  const local = await exportTimes(tx);
  await store(tx, [...local.filter(r => !keys.has(key(r))), ...incoming]);
}

export const readTimes = () => inTx(['meta'], 'readonly', exportTimes);
export const saveTime = (before: RideDay | null, after: RideDay | null) =>
  tracked(inTx(['meta'], 'readwrite', async (tx) => {
    const all = await exportTimes(tx);
    if (before) {
      const i = all.findIndex(r => key(r) === key(before));
      const stored = all[i];
      if (!stored || stored.km !== before.km || stored.up !== before.up || stored.minutes !== before.minutes)
        throw new NewerDataError('profile');
      all.splice(i, 1);
    }
    if (after) {
      if (all.some(r => key(r) === key(after))) throw new NewerDataError('profile');
      all.push(after);
    }
    return store(tx, all);
  })).then(rows => { markChanged('profile'); return rows; });
