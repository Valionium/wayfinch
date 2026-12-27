import { groupOf, type Group } from '../core/route/group.ts';
import { RefusedError } from './changed.ts';
import { ROUTE_META_PREFIX, type Tx } from './db.ts';

const KEY = ROUTE_META_PREFIX + 'group';
export function checkedGroup(raw: unknown) {
  const g = groupOf(raw);
  if (!g) throw new RefusedError();
  return g;
}

export async function exportGroup(tx: Tx) {
  const raw = await tx.objectStore('meta').get(KEY);
  return raw === undefined ? undefined : checkedGroup(raw);
}

export async function importGroup(tx: Tx, raw?: Group, repeat = false) {
  const meta = tx.objectStore('meta');
  if (raw === undefined) return meta.delete(KEY);
  const g = checkedGroup(raw);
  if (repeat) {
    g.meet = '';
    for (const member of g.riders) member.paid = 0;
    for (const item of g.items) item.packed = false;
  }
  await meta.put(g, KEY);
}
