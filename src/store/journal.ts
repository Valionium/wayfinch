import type { Trip } from '../core/types.ts';
import { markChanged, NewerDataError, RefusedError, tracked } from './changed.ts';
import { CURRENT, inExistingTx, inTx, ROUTE_META_PREFIX, type Tx } from './db.ts';
import { goodDate } from './rules.ts';
import { RouteGoneError, sameLine } from './trip.ts';

export type JournalDay = { date: string; title: string; note: string; km: number | null; up: number | null; photos: string[] };
export const PHOTO_SIZE = 200000;
export const PHOTO_COUNT = 3;
const KEY = ROUTE_META_PREFIX + 'journal';
const LINK = KEY + ':tour';
const saved = (id: string) => 'tour-journal:' + id;

export function journalStats(days: JournalDay[]) {
  let total = 0, up = 0, longest = 0;
  for (const d of days) {
    total += Math.round((d.km ?? 0) * 10);
    up += d.up ?? 0;
    longest = Math.max(longest, d.km ?? 0);
  }
  return { km: total / 10, up, days: days.length, longest };
}

// Only small JPEG data URLs from the local photo editor. A backup cannot point
// to an outside host or inject markup. Project every field on import.
function photo(value: unknown): value is string {
  return typeof value === 'string' && value.length <= PHOTO_SIZE && value.startsWith('data:image/jpeg;base64,/9j/') &&
    /^data:image\/jpeg;base64,[a-zA-Z0-9+/]+={0,2}$/.test(value);
}
export function journal(raw: unknown): JournalDay[] | null {
  if (!Array.isArray(raw) || raw.length > 366) return null;
  const dates = new Set<string>();
  const entries: JournalDay[] = [];
  for (const d of raw as JournalDay[]) {
    if (!d || !goodDate(d.date) || dates.has(d.date) || typeof d.title !== 'string' || d.title.length > 100 ||
      typeof d.note !== 'string' || d.note.length > 4000 ||
      (d.km !== null && !(Number.isFinite(d.km) && d.km >= 0 && d.km <= 9999 && Number.isInteger(d.km * 10))) ||
      (d.up !== null && !(Number.isInteger(d.up) && d.up >= 0 && d.up <= 99999)) ||
      !Array.isArray(d.photos) || d.photos.length > PHOTO_COUNT || !d.photos.every(photo) ||
      !(d.title.trim() || d.note.trim() || d.photos.length || d.up !== null || d.km !== null)) return null;
    dates.add(d.date);
    entries.push({ date: d.date, title: d.title.trim(), note: d.note.trim(), km: d.km, up: d.up, photos: [...d.photos] });
  }
  return entries.sort((a, b) => b.date.localeCompare(a.date));
}

async function entries(tx: Tx, key: string) {
  const raw: unknown = await tx.objectStore('meta').get(key);
  if (raw === undefined) return [];
  const parsed = journal(raw);
  if (!parsed) throw new RefusedError();
  return parsed;
}

export const exportJournal = (tx: Tx) => entries(tx, KEY);
export const savedJournal = (tx: Tx, id: string) => entries(tx, saved(id));
export const addSavedJournal = (tx: Tx, id: string, days: JournalDay[]) => tx.objectStore('meta').add(days, saved(id));
type Link = { id: string; journeyId?: string; hash: string; date: string | null };
export const linkedTourId = async (tx: Tx) => (await tx.objectStore('meta').get(LINK) as Link | undefined)?.id ?? null;
export const unlinkJournal = (tx: Tx) => tx.objectStore('meta').delete(LINK);
async function store(tx: Tx, key: string, days: JournalDay[]) {
  const meta = tx.objectStore('meta');
  if (days.length) await meta.put(days, key);
  else await meta.delete(key);
}

// Keep photos out of library listings. A saved trip and the active copy
// share edits until a different journey is started on that route.
export async function keepJournal(tx: Tx, id: string, trip: Trip) {
  await store(tx, saved(id), await exportJournal(tx));
  await tx.objectStore('meta').put({ id, journeyId: trip.journey?.id, hash: trip.route.hash, date: trip.departureDate }, LINK);
}
export async function restoreJournal(tx: Tx, id: string, trip: Trip) {
  await store(tx, KEY, await entries(tx, saved(id)));
  await tx.objectStore('meta').put({ id, journeyId: trip.journey?.id, hash: trip.route.hash, date: trip.departureDate }, LINK);
}
export async function forgetJournal(tx: Tx, id: string) {
  const meta = tx.objectStore('meta');
  if ((await meta.get(LINK) as Link | undefined)?.id === id) await meta.delete(LINK);
  await meta.delete(saved(id));
}
export async function importJournal(tx: Tx, trip: Trip, raw: unknown) {
  const days = journal(raw);
  if (!days) throw new RefusedError();
  await store(tx, KEY, days);
  const link = await tx.objectStore('meta').get(LINK) as Link | undefined;
  if (link?.hash === trip.route.hash && link.journeyId === trip.journey?.id && link.date === trip.departureDate) await store(tx, saved(link.id), days);
  return days;
}

async function current(tx: Tx, expected: Trip) {
  const active = await tx.objectStore('trip').get(CURRENT) as Trip | undefined;
  if (!active || active.journey?.id !== expected.journey?.id || active.route.id !== expected.route.id || active.route.hash !== expected.route.hash ||
      active.departureDate !== expected.departureDate || !sameLine(active.route, expected.route)) throw new RouteGoneError();
  return exportJournal(tx);
}
export const readJournal = (trip: Trip) => inTx(['trip', 'meta'], 'readonly', (tx) => current(tx, trip));

export const writeDay = (trip: Trip, before: JournalDay | null, after: JournalDay | null) =>
  tracked(inExistingTx(['trip', 'meta'], async (tx) => {
    const days = await current(tx, trip);
    if (before) {
      const index = days.findIndex((v) => v.date === before.date);
      if (index < 0 || JSON.stringify(days[index]) !== JSON.stringify(before)) throw new NewerDataError('trip');
      days.splice(index, 1);
    }
    if (after) {
      if (days.some((v) => v.date === after.date)) throw new NewerDataError('trip');
      days.push(after);
    }
    return importJournal(tx, trip, days);
  })).then((days) => { markChanged('trip'); return days; });
