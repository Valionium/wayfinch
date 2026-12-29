// A confirmed count is independent of the suggestion, its bag and the weather.
// A checklist row can cover several kit pieces (e.g. the phone and its cable).
export type Piece = { id: string; row: string; n: number; missing?: boolean };
export type CargoRow = {
  id: string; row: string; packed?: boolean; name: string; group: string; count: number; pos: string; kg: number; litres: number;
};
export type Manifest = { v: 1; rows: CargoRow[]; bags: { pos: string; litres: number; kg: number }[] };
type Ticks = { checked: string[]; pieces?: Piece[] };

export function quantity(list: Ticks, item: CargoRow) {
  const piece = list.pieces?.find(p => p.id === item.id && p.row === item.row);
  return Math.min(item.count, piece?.n ?? (list.checked.includes(item.row) || item.packed ? item.count : 0));
}

export function checkPiece(list: Ticks, item: CargoRow, n: number, rows: CargoRow[], missing = false) {
  if (!Number.isInteger(n) || n < 0 || n > item.count) throw Error();
  const related = rows.filter(r => r.row === item.row);
  if (!related.some(r => r.id === item.id)) throw Error();
  const next = new Map(list.pieces?.map(p => [p.id, p]));
  for (const r of related) {
    if (r.id === item.id) next.set(r.id, { id: r.id, row: r.row, n, ...(missing && n < r.count ? { missing: true } : {}) });
    else if (!next.has(r.id)) next.set(r.id, { id: r.id, row: r.row, n: quantity(list, r) });
  }
  list.pieces = [...next.values()];
  list.checked = list.checked.filter(id => id !== item.row);
  if (/^[A-Za-z][A-Za-z0-9-]{0,62}$/.test(item.row) && related.every(r => quantity(list, r) === r.count)) list.checked.push(item.row);
}

function check(ok: unknown) { if (!ok) throw Error('Invalid packing record'); }
const key = (s: string) => typeof s === 'string' && /^[a-zA-Z][\w-]{0,100}$/.test(s);
const positive = (n: number) => Number.isFinite(n) && n >= 0 && n <= 10000;
const short = (s: string) => typeof s === 'string' && s.length > 0 && s.length <= 240;
const amount = (n: number) => Number.isInteger(n) && n >= 0 && n <= 1000;

export function readPieces(value: Piece[]) {
  check(Array.isArray(value) && value.length <= 1000);
  const seen = new Set<string>();
  return value.map(({ id, row, n, missing }) => {
    check(key(id) && key(row) && amount(n) && !seen.has(id));
    seen.add(id);
    return { id, row, n, ...(missing === true ? { missing: true } : {}) };
  });
}

// Portable projection only. Never accept a raw planner draft or a bike profile.
export function readManifest(value: Manifest): Manifest {
  check(value?.v === 1 && Array.isArray(value.bags) && value.bags.length <= 64 && Array.isArray(value.rows) && value.rows.length <= 800);
  const seen = new Set<string>();
  const bags = value.bags.map(({ pos, litres, kg }) => {
    check(short(pos) && positive(litres) && positive(kg));
    return { pos, litres, kg };
  });
  const rows = value.rows.map(({ id, row, name, group, count, pos, kg, litres, packed }) => {
    check(key(id) && key(row) && !seen.has(id) && short(name) && short(group) && short(pos) &&
      positive(kg) && positive(litres) && amount(count) && count > 0);
    seen.add(id);
    return { id, row, name, group, count, pos, kg, litres, ...(packed === true ? { packed: true } : {}) };
  });
  return { v: 1, rows, bags };
}
