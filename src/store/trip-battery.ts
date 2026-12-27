import { batteryPlan, type BatteryPlan } from '../core/route/ebike.ts';
import { RefusedError } from './changed.ts';
import { ROUTE_META_PREFIX, type Tx } from './db.ts';

const KEY = ROUTE_META_PREFIX + 'battery';

export function checkedBattery(raw: unknown, length: number) {
  const b = batteryPlan(raw, length);
  if (!b) throw new RefusedError();
  return b;
}

export async function exportBattery(tx: Tx, length: number) {
  const raw: unknown = await tx.objectStore('meta').get(KEY);
  return raw === undefined ? undefined : checkedBattery(raw, length);
}

export async function importBattery(tx: Tx, length: number, raw?: BatteryPlan) {
  const meta = tx.objectStore('meta');
  if (raw === undefined) return meta.delete(KEY);
  return meta.put(checkedBattery(raw, length), KEY);
}
