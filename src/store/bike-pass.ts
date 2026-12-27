import type { BikeRecord } from '../core/bike/normalise.ts';
import { markChanged, NewerDataError, RefusedError, tracked } from './changed.ts';
import { inTx, type Tx } from './db.ts';
import { goodDate } from './rules.ts';
import type { Log, Reminder } from './service-log.ts';

const PREFIX = 'bike-pass:v1:';
export const PASS_PHOTO_LIMIT = 500000;
export const RECEIPT_LIMIT = 1600000;
export type Component = { name: string; spare: string; fitted: number | null; interval: number | null };
export type Work = { name: string; date: string; km: number | null; cost: number | null };
// Keep money in euro cents. A missing amount is different from a free repair.
export type Passport = {
  bike: string; name: string; model: string; serial: string; features: string;
  bought: string; shop: string; price: number | null; since: number | null; until: string;
  photos: string[]; receipt: string; parts: Component[]; history: Work[];
};

const event = ({ name, date, km }: Reminder): Work => ({ name, date, km, cost: null });
export function newPass(bike: Pick<BikeRecord, 'id' | 'name'> & Partial<Pick<BikeRecord, 'geometry'>>, log: Log | null): Passport {
  const g = bike.geometry;
  return { bike: bike.id, name: bike.name, model: g ? [g.maker, g.model, g.year, g.size].filter(Boolean).join(' ').slice(0, 180) : '',
    serial: '', features: '', bought: '', shop: '', price: null, since: null, until: '',
    photos: [], receipt: '', parts: [], history: log?.tasks.map(event) ?? [] };
}

export function costs(p: Passport, km: number | null) {
  const paid = [p.price, ...p.history.map((h) => h.cost)].filter((v) => v !== null);
  const total = paid.length ? paid.reduce((sum, value) => sum + value, 0) : null;
  const distance = km !== null && p.since !== null && km > p.since ? km - p.since : null;
  return { total, distance, perKm: total === null || !distance ? null : total / distance };
}

export function remaining(part: Component, km: number | null) {
  if (km === null || part.fitted === null || !part.interval || km < part.fitted) return null;
  return Math.max(0, part.fitted + part.interval - km);
}

export const warranty = (until: string, today: string) => until ? (Date.parse(until) - Date.parse(today)) / 86400000 : null;
const text = (s: unknown, length: number) => typeof s === 'string' && s.length <= length;
const amount = (v: number | null, min = 0, max = 9999999) => v === null || (Number.isInteger(v) && v >= min && v <= max);
const day = (s: string) => goodDate(s) && s >= '1900-01-01' && s <= '9999-12-31';
const jpeg = (s: string, limit: number) => text(s, limit) && /^data:image\/jpeg;base64,\/9j\/[a-zA-Z0-9+/]+={0,2}$/.test(s);

// Project each field. No URLs, filenames, original image metadata or arbitrary markup in imported attachment fields.
function clean(p: Passport): Passport | null {
  if (!p || typeof p.bike !== 'string' || !/^[a-zA-Z0-9_-]{1,100}$/.test(p.bike) ||
    !text(p.name, 100) || !p.name.trim() || !text(p.model, 180) || !text(p.serial, 100) || !text(p.features, 600) ||
    !text(p.shop, 160) || !amount(p.price, 0, 99999999) || !amount(p.since) ||
    (p.bought !== '' && !day(p.bought)) || (p.until !== '' && (!day(p.until) || p.until < p.bought)) ||
    !Array.isArray(p.photos) || p.photos.length > 3 || !p.photos.every((s) => jpeg(s, PASS_PHOTO_LIMIT)) ||
    (p.receipt !== '' && !jpeg(p.receipt, RECEIPT_LIMIT)) ||
    !Array.isArray(p.parts) || p.parts.length > 150 || !Array.isArray(p.history) || p.history.length > 5000) return null;
  const parts: Component[] = [], history: Work[] = [];
  for (const t of p.parts) {
    if (!t || !text(t.name, 120) || !t.name.trim() || !text(t.spare, 240) || !amount(t.fitted) ||
      !amount(t.interval, 1) || (t.interval !== null && t.fitted === null)) return null;
    parts.push({ name: t.name.trim(), spare: t.spare.trim(), fitted: t.fitted, interval: t.interval });
  }
  for (const h of p.history) {
    if (!h || !text(h.name, 160) || !h.name.trim() || !day(h.date) || !amount(h.km) || !amount(h.cost, 0, 99999999)) return null;
    history.push({ name: h.name.trim(), date: h.date, km: h.km, cost: h.cost });
  }
  return { bike: p.bike, name: p.name.trim(), model: p.model.trim(), serial: p.serial.trim(), features: p.features.trim(),
    bought: p.bought, shop: p.shop.trim(), price: p.price, since: p.since, until: p.until,
    photos: [...p.photos], receipt: p.receipt, parts, history };
}

export function passports(raw: unknown): Passport[] | null {
  if (!Array.isArray(raw)) return null;
  const out: Passport[] = [], seen = new Set<string>();
  for (const value of raw) {
    const p = clean(value);
    if (!p || seen.has(p.bike)) return null;
    seen.add(p.bike);
    out.push(p);
  }
  return out;
}

export async function exportPasses(tx: Tx) {
  const passes = passports(await tx.objectStore('meta').getAll(IDBKeyRange.bound(PREFIX, PREFIX + '\uffff')));
  if (!passes) throw new RefusedError();
  return passes;
}

export async function importPasses(tx: Tx, raw: Passport[]) {
  const incoming = passports(raw);
  if (!incoming) throw new RefusedError();
  for (const p of incoming) await tx.objectStore('meta').put(p, PREFIX + p.bike);
}

async function current(tx: Tx, bike: string) {
  const value = await tx.objectStore('meta').get(PREFIX + bike);
  if (value === undefined) return null;
  const p = clean(value);
  if (!p || p.bike !== bike) throw new RefusedError();
  return p;
}

export const passIds = () => inTx(['meta'], 'readonly', async (tx) =>
  (await tx.objectStore('meta').getAllKeys(IDBKeyRange.bound(PREFIX, PREFIX + '\uffff'))).map((id) => String(id).slice(PREFIX.length)));

export const readPass = (bike: string) => inTx(['meta'], 'readonly', (tx) => current(tx, bike));

export function savePass(before: Passport | null, change: Passport | null) {
  return tracked(inTx(['meta'], 'readwrite', async (tx) => {
    const bike = before?.bike ?? change?.bike;
    const next = change && clean(change);
    if (!bike || (change !== null && next?.bike !== bike)) throw new RefusedError();
    if (JSON.stringify(await current(tx, bike)) !== JSON.stringify(before)) throw new NewerDataError('profile');
    const store = tx.objectStore('meta');
    if (next) await store.put(next, PREFIX + bike);
    else await store.delete(PREFIX + bike);
    return next;
  })).then((p) => { markChanged('profile'); return p; });
}

// Only an explicit “Done today” appends a repair. Ordinary reminder edits and imports are not work.
export async function recordWork(tx: Tx, bike: string, task: Reminder) {
  const p = await current(tx, bike);
  if (!p || p.history.some((h) => h.date === task.date && h.km === task.km && h.name === task.name)) return;
  p.history.push(event(task));
  await importPasses(tx, [p]);
}
