import { normalName } from '../gear/library.ts';

type Load = { name: string; grams: number; ml: number };
export type Rider = Load & { bike: string; speed: number; paid: number };
export type Cargo = Load & { by: number | null; packed: boolean };
export type Group = { riders: Rider[]; items: Cargo[]; meet: string };

const number = (v: number, max = 100000, min = 0) => Number.isInteger(v) && v >= min && v <= max;
const text = (v: unknown, max: number) => typeof v === 'string' && v.length <= max;
const load = (v: Load) => v && text(v.name, 100) && v.name.trim() && number(v.grams) && number(v.ml, 500000);

// Rebuild the public fields even on export. A library item can have photos, prices, notes and usage history.
export function groupOf(raw: unknown): Group | undefined {
  const g = raw as Group;
  if (!g || !text(g.meet, 300) || !Array.isArray(g.riders) || !g.riders.length || g.riders.length > 30 ||
    !Array.isArray(g.items) || g.items.length > 300) return;
  const riders: Rider[] = [], items: Cargo[] = [];
  for (const r of g.riders) {
    if (!load(r) || !text(r.bike, 80) || !number(r.speed, 40, 5) || !number(r.paid, 99999999) ||
      riders.some((p) => normalName(p.name) === normalName(r.name))) return;
    riders.push({ name: r.name.trim(), bike: r.bike.trim(), speed: r.speed, grams: r.grams, ml: r.ml, paid: r.paid });
  }
  for (const i of g.items) {
    if (!load(i) || typeof i.packed !== 'boolean' || (i.by === null ? i.packed : !number(i.by, riders.length - 1))) return;
    items.push({ name: i.name.trim(), grams: i.grams, ml: i.ml, by: i.by, packed: i.packed });
  }
  return { riders, items, meet: g.meet.trim() };
}

export function withoutRider(g: Group, index: number): Group {
  return { ...g, riders: g.riders.filter((_, n) => n !== index), items: g.items.map((item) =>
    item.by === index ? { ...item, by: null, packed: false } :
      item.by !== null && item.by > index ? { ...item, by: item.by - 1 } : item) };
}

export function loads(g: Group) {
  const total = g.riders.reduce((sum, r) => sum + r.paid, 0), count = g.riders.length;
  const rows = g.riders.map((r, i) => ({ grams: 0, ml: 0, balance: r.paid - Math.floor(total / count) - Number(i < total % count) }));
  for (const item of g.items) if (item.by !== null) {
    const row = rows[item.by]!;
    row.grams += item.grams;
    row.ml += item.ml;
  }
  return rows;
}

// Place the most constrained items first. Keep every manual assignment, even if a rider later reduces capacity.
export function distribute(g: Group): Group {
  const rows = loads(g);
  const items = g.items.map((item) => ({ ...item }));
  const options = (item: Cargo) => g.riders.flatMap((r, index) => {
    const row = rows[index]!, weight = row.grams + item.grams, volume = row.ml + item.ml;
    return weight <= r.grams && volume <= r.ml && r.grams > 0 && r.ml > 0
      ? [{ index, ratio: Math.max(weight / r.grams, volume / r.ml) }] : [];
  });
  const pending = items.filter((i) => i.by === null).map((item) => ({ item, count: options(item).length }));
  pending.sort((a, b) => a.count - b.count || b.item.grams - a.item.grams || b.item.ml - a.item.ml);
  for (const { item } of pending) {
    const best = options(item).sort((a, b) => a.ratio - b.ratio)[0];
    if (!best) continue;
    item.by = best.index;
    rows[best.index]!.grams += item.grams;
    rows[best.index]!.ml += item.ml;
  }
  return { ...g, items };
}
