import { checkPiece, quantity, readPieces, readManifest, type Piece, type Manifest } from '../core/packing/departure.ts';
import type { Trip } from '../core/types.ts';
import { markChanged, RefusedError, tracked } from './changed.ts';
import { CHECKLIST_KEY, CURRENT, inExistingTx, inTx, type Tx } from './db.ts';
import { RouteGoneError } from './trip.ts';

export { CHECKLIST_KEY };
export const EXTRA_LIMIT = 80;
export const MAX_EXTRA = 100;
export type Checklist = {
  checked: string[]; skipped: string[]; extra: { id: string; name: string }[];
  cold: boolean; cook: boolean; pieces?: Piece[]; manifest?: Manifest;
};
export type ListEdit =
  | { type: 'tick' | 'skip'; id: string; value: boolean }
  | { type: 'add'; name: string }
  | { type: 'remove'; id: string }
  | { type: 'cold' | 'cook'; value: boolean }
  | { type: 'piece'; item: Manifest['rows'][number]; rows: Manifest['rows']; n: number; before: number; missing?: boolean; wasMissing?: boolean }
  | { type: 'reset' };

const empty = (): Checklist => ({ checked: [], skipped: [], extra: [], cold: false, cook: false });
// Local ticks should update a rain reminder without remounting the open pack editor.
export const checklistChanges = new Set<(list: Checklist) => void>();
const key = (v: unknown): v is string => typeof v === 'string' && /^[a-zA-Z][a-zA-Z0-9-]{0,62}$/.test(v);
const keys = (v: unknown): v is string[] => Array.isArray(v) && v.length <= 200 && v.every(key);
const nameOf = (s: string) => s.trim().slice(0, EXTRA_LIMIT);

// Whitelist the data that can come back from a backup. Labels are always plain text.
export function validChecklist(raw: unknown): Checklist | null {
  const v = raw as Partial<Checklist> | null;
  if (!v || typeof v.cold !== 'boolean' || typeof v.cook !== 'boolean' || !keys(v.checked) || !keys(v.skipped)
    || !Array.isArray(v.extra) || v.extra.length > MAX_EXTRA) return null;
  const extra: Checklist['extra'] = [];
  for (const item of v.extra) {
    if (!key(item?.id) || !item.id.startsWith('own-') || typeof item.name !== 'string' || !nameOf(item.name)
      || extra.some((i) => i.id === item.id)) return null;
    extra.push({ id: item.id, name: nameOf(item.name) });
  }
  try {
    return { checked: [...new Set(v.checked)], skipped: [...new Set(v.skipped)], extra, cold: v.cold, cook: v.cook,
      ...(v.pieces === undefined ? {} : { pieces: readPieces(v.pieces) }),
      ...(v.manifest === undefined ? {} : { manifest: readManifest(v.manifest) }) };
  } catch { return null; }
}

async function current(tx: Tx, expected: Trip) {
  const trip = await tx.objectStore('trip').get(CURRENT) as Trip | undefined;
  if (!trip || trip.journey?.id !== expected.journey?.id || trip.route.id !== expected.route.id || trip.route.hash !== expected.route.hash
    || trip.departureDate !== expected.departureDate) throw new RouteGoneError();
  const raw = await tx.objectStore('meta').get(CHECKLIST_KEY);
  const list = validChecklist(raw);
  if (!list && (raw?.pieces || raw?.manifest)) throw new RefusedError();
  return list ?? empty();
}

export const readChecklist = (trip: Trip) =>
  inTx(['trip', 'meta'], 'readonly', (tx) => current(tx, trip), { existing: true });

function change(ids: string[], id: string, value: boolean) {
  const next = ids.filter((x) => x !== id);
  if (value) next.push(id);
  return next;
}

// Every tap changes just its own item in the transaction, including edits from another tab.
export function editChecklist(trip: Trip, edit: ListEdit): Promise<Checklist> {
  return tracked(inExistingTx(['trip', 'meta'], async (tx) => {
    const next = await current(tx, trip);
    if ('id' in edit && (!key(edit.id) || (edit.id.startsWith('own-') && !next.extra.some((x) => x.id === edit.id)))) {
      throw new RefusedError();
    }
    if ('id' in edit && next.pieces) next.pieces = next.pieces.filter(p => p.row !== edit.id);
    switch (edit.type) {
      case 'piece':
        if (quantity(next, edit.item) !== edit.before ||
          !!next.pieces?.find(p => p.id === edit.item.id)?.missing !== !!edit.wasMissing) throw new RefusedError();
        checkPiece(next, edit.item, edit.n, edit.rows, edit.missing);
        if (!validChecklist(next)) throw new RefusedError();
        break;
      case 'tick': next.checked = change(next.checked, edit.id, edit.value); break;
      case 'skip':
        next.skipped = change(next.skipped, edit.id, edit.value);
        next.checked = change(next.checked, edit.id, false);
        break;
      case 'cold': next.cold = edit.value; break;
      case 'cook': next.cook = edit.value; break;
      case 'add': {
        const name = nameOf(edit.name);
        if (!name || next.extra.length >= MAX_EXTRA) throw new RefusedError();
        next.extra.push({ id: 'own-' + crypto.randomUUID(), name });
        break;
      }
      case 'remove':
        next.extra = next.extra.filter((x) => x.id !== edit.id);
        next.checked = change(next.checked, edit.id, false);
        next.skipped = change(next.skipped, edit.id, false);
        break;
      case 'reset': delete next.pieces; next.checked = []; break;
    }
    await tx.objectStore('meta').put(next, CHECKLIST_KEY);
    return next;
  })).then((value) => {
    markChanged('trip');
    for (const notify of checklistChanges) notify(value);
    return value;
  });
}
