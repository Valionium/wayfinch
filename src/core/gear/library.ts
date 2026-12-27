// Personal gear is separate from the kit snapshots in drafts and saved setups.
import { outcomes, type Review, type ReviewRow } from './reviews.ts';

export const categories = ['Sleep', 'Wear', 'Cook', 'Repair', 'Power', 'Person'] as const;
export const seasons = ['spring', 'summer', 'autumn', 'winter'] as const;
export const conditions = ['good', 'worn', 'check'] as const;
export const libraryKey = 'loadcheck:gear:v1';
export const maxItems = 300;
export const maxLength = 1_500_000;
export const maxPhoto = 24_000;
export type Category = typeof categories[number];
export type Use = { date: string; trip: string };
export type Gear = {
  id: string; name: string; cat: Category; litres: number; kg: number; rigid: number;
  actual: number | null; maker: string; price: number | null; year: number | null;
  condition: typeof conditions[number] | null; seasons: (typeof seasons[number])[];
  bikes: string; notes: string; photo: string; uses: Use[]; origin: string;
};
export type Library = { version: 1; items: Gear[]; reviews?: Review[] };
export type Kit = { id: string; name: string; cat: Category; L: number; kg: number; rigid?: number };
export type Plan = {
  name?: string; kit: Record<string, boolean>; addedKit?: Kit[];
  custom?: Record<string, { L: number; kg: number; rigid?: number }>;
};
export const blankItem = (id: string): Gear => ({
  id, name: '', cat: 'Person', litres: 0, kg: 0, rigid: 0, actual: null, maker: '',
  price: null, year: null, condition: null, seasons: [], bikes: '', notes: '', photo: '', uses: [], origin: '',
});
export const effectiveVolume = (item: Gear) => item.actual ?? item.litres;
export const normalName = (s: string) => s.trim().normalize('NFC').toLowerCase();
const validNumber = (n: unknown, max: number): n is number => typeof n === 'number' && Number.isFinite(n) && n >= 0 && n <= max;
export function numberField(text: string, max: number): number | null {
  const clean = text.trim().replace(',', '.');
  if (!/^(?:\d+(?:\.\d*)?|\.\d+)$/.test(clean)) return null;
  const n = Number(clean);
  return validNumber(n, max) ? n : null;
}
const text = (s: unknown, max: number): s is string => typeof s === 'string' && s.length <= max && !s.includes('\0');
const record = (v: unknown): v is Record<string, unknown> => !!v && typeof v === 'object' && !Array.isArray(v);
const oneOf = <T extends string>(collection: readonly T[], value: unknown): value is T =>
  typeof value === 'string' && collection.some(v => v === value);
export function validUse(v: unknown): v is Use {
  if (!record(v) || !text(v.trip, 100) || !v.trip.trim() || !text(v.date, 10) || !/^\d{4}-\d\d-\d\d$/.test(v.date)) return false;
  const d = new Date(v.date + 'T00:00:00Z');
  return Number.isFinite(+d) && d.toISOString().slice(0, 10) === v.date;
}
function decodeItem(v: unknown): Gear | null {
  if (!record(v)) return null;
  const { id, name, cat, litres, kg, rigid, actual, maker, price, year, condition, seasons: selected,
    bikes, notes, photo, uses, origin } = v;
  if (!text(id, 64) || !/^[a-z0-9][a-z0-9_-]{1,63}$/.test(id) || !text(name, 100) || !name.trim()
    || !oneOf(categories, cat) || !validNumber(litres, 100) || !validNumber(kg, 100) || !validNumber(rigid, 200)
    || !(actual === null || validNumber(actual, 100)) || !text(maker, 80) || !text(bikes, 240) || !text(notes, 500)
    || !(price === null || validNumber(price, 999999) && Number(price.toFixed(2)) === price)
    || !(year === null || validNumber(year, 9999) && year >= 1900 && Number.isInteger(year))
    || !(condition === null || oneOf(conditions, condition))
    || !Array.isArray(selected) || selected.length > 4 || !selected.every(s => oneOf(seasons, s))
    || new Set(selected).size !== selected.length || !text(origin, 82) || origin && !/^[a-zA-Z0-9_-]+$/.test(origin)
    || !text(photo, maxPhoto) || photo && !/^data:image\/jpeg;base64,\/9j\/[a-zA-Z0-9+/]+={0,2}$/.test(photo)
    || !Array.isArray(uses) || uses.length > 100 || !uses.every(validUse)) return null;
  return { id, name: name.trim(), cat, litres, kg, rigid, actual, maker, price, year, condition,
    seasons: seasons.filter(s => selected.includes(s)), bikes, notes, photo,
    uses: uses.map(({ date, trip }) => ({ date, trip })), origin };
}
function decodeReview(v: unknown, gear: Set<string>): Review | null {
  if (!record(v)) return null;
  const { id, notes, rows } = v;
  if (!validUse(v)) return null;
  if (!text(id, 64) || !/^[a-z0-9][a-z0-9_-]{1,63}$/.test(id) || !text(notes, 500)
    || !Array.isArray(rows) || !rows.length || rows.length > 500) return null;
  const seen = new Set<string>();
  const result: ReviewRow[] = [];
  for (const row of rows) {
    if (!record(row)) return null;
    const { gearId, name, kg, litres, outcome } = row;
    if (!(gearId === null || (typeof gearId === 'string' && gear.has(gearId)))
      || !text(name, 100) || !name.trim() || !oneOf(outcomes, outcome)
      || !(kg === null && litres === null || validNumber(kg, 100) && validNumber(litres, 100))) return null;
    const key = gearId ? 'gear:' + gearId : 'name:' + normalName(name);
    if (seen.has(key)) return null;
    seen.add(key);
    result.push({ gearId, name: name.trim(), kg, litres, outcome });
  }
  return { id, trip: v.trip.trim(), date: v.date, notes, rows: result };
}

export function decodeLibrary(data: unknown): Library | null {
  if (!record(data) || data.version !== 1 || !Array.isArray(data.items) || data.items.length > maxItems) return null;
  const seen = new Set<string>();
  const items: Gear[] = [];
  let size = 0;
  for (const raw of data.items) {
    const item = decodeItem(raw);
    if (!item || seen.has(item.id)) return null;
    size += JSON.stringify(item).length;
    if (size > maxLength) return null;
    seen.add(item.id);
    items.push(item);
  }
  const reviews: Review[] = [];
  if (Object.hasOwn(data, 'reviews')) {
    if (!Array.isArray(data.reviews) || data.reviews.length > 300) return null;
    for (const raw of data.reviews) {
      const review = decodeReview(raw, seen);
      if (!review || reviews.some(r => r.id === review.id)) return null;
      size += JSON.stringify(review).length;
      if (size > maxLength) return null;
      reviews.push(review);
    }
  }
  const clean: Library = { version: 1, items, ...(reviews.length ? { reviews } : {}) };
  return JSON.stringify(clean).length > maxLength ? null : clean;
}

// A conflicted id becomes a copy. Exact copies, including a previous conflict,
// are skipped on import. Do not overwrite or truncate the receiving library.
export function mergeLibrary(current: Library, incoming: Library, nextId: () => string): Library | null {
  const items = [...current.items];
  const ids = new Set(items.map(i => i.id));
  const signature = (i: Gear) => JSON.stringify({ ...i, id: null });
  const existing = new Map(items.map(i => [signature(i), i.id]));
  const remap = new Map<string, string>();
  for (const i of incoming.items) {
    const sig = signature(i);
    const match = existing.get(sig);
    const id = match ?? (ids.has(i.id) ? nextId() : i.id);
    remap.set(i.id, id);
    if (match) continue;
    ids.add(id);
    existing.set(sig, id);
    items.push({ ...i, id });
  }
  const reviews = [...(current.reviews ?? [])];
  const signatureOf = (r: Review) => JSON.stringify({ ...r, id: null });
  const known = new Set(reviews.map(signatureOf));
  for (const r of incoming.reviews ?? []) {
    const rows = r.rows.map(row => ({ ...row, gearId: row.gearId ? remap.get(row.gearId) ?? null : null }));
    const sig = signatureOf({ ...r, rows });
    if (known.has(sig)) continue;
    known.add(sig);
    reviews.push({ ...r, rows, id: reviews.some(old => old.id === r.id) ? nextId() : r.id });
  }
  return decodeLibrary({ version: 1, items, reviews });
}

// A planned item is not proof of actual use. Compare the saved, per-piece
// measurements, even if an item of that name has since changed in the library.
export function planMatches(item: Gear, plan: Plan, defaults: Kit[] = []): boolean {
  const k = item.origin ? defaults.find(k => k.id === item.origin)
    : plan.addedKit?.find(k => normalName(k.name) === normalName(item.name) && k.cat === item.cat);
  if (!k || !plan.kit?.[k.id]) return false;
  const values = plan.custom?.[k.id] ?? k;
  return values.L === effectiveVolume(item) && values.kg === item.kg && (values.rigid ?? k.rigid ?? 0) === item.rigid;
}
