import { foodPlan, type FoodPlan } from '../core/route/meals.ts';
import { RefusedError } from './changed.ts';
import { ROUTE_META_PREFIX, type Tx } from './db.ts';

const KEY = ROUTE_META_PREFIX + 'meals';

export function checkedFood(raw: unknown, length: number) {
  const plan = foodPlan(raw, length);
  if (!plan) throw new RefusedError();
  return plan;
}

export async function exportFood(tx: Tx, length: number) {
  const raw: unknown = await tx.objectStore('meta').get(KEY);
  return raw === undefined ? undefined : checkedFood(raw, length);
}

export async function importFood(tx: Tx, length: number, raw?: FoodPlan, repeat = false) {
  const meta = tx.objectStore('meta');
  if (raw === undefined) return meta.delete(KEY);
  const plan = checkedFood(raw, length);
  if (repeat) { plan.checked = []; plan.shops = []; }
  return meta.put(plan, KEY);
}
