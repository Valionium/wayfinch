// Notes belong to the active route and the exact stretch a stage covers. The route's existing cleanup removes them.
import type { Stage, Trip } from '../core/types.ts';
import { tracked } from './changed.ts';
import { CURRENT, inExistingTx, inTx, ROUTE_META_PREFIX } from './db.ts';
import type { Tx } from './db.ts';
import { RouteGoneError } from './trip.ts';

export const PACKING_TEXT_LIMIT = 120;
export const EMPTY_PACKING = { food: '', water: '', gear: '' };
export type StagePacking = typeof EMPTY_PACKING;
export type PackingField = keyof StagePacking;

export const packingStageKey = (stage: Stage): string => [stage.startKm, stage.endKm].join(':');
const keyOf = (stage: string) => ROUTE_META_PREFIX + 'packing:' + stage;
const textOf = (value: unknown) => typeof value === 'string' ? value.trim().slice(0, PACKING_TEXT_LIMIT) : '';

async function readStage(tx: Tx, routeId: string, stage: string): Promise<StagePacking> {
  const trip = (await tx.objectStore('trip').get(CURRENT)) as Trip | undefined;
  if (trip?.route?.id !== routeId || !trip.route.stages?.some((part) => packingStageKey(part) === stage)) {
    throw new RouteGoneError();
  }
  const raw = await tx.objectStore('meta').get(keyOf(stage)) as Partial<StagePacking> | null | undefined;
  return { food: textOf(raw?.food), water: textOf(raw?.water), gear: textOf(raw?.gear) };
}

export function readStagePacking(routeId: string, stage: string): Promise<StagePacking> {
  return inTx(['trip', 'meta'], 'readonly', (tx) => readStage(tx, routeId, stage), { existing: true });
}

export function saveStagePackingField(routeId: string, stage: string, field: PackingField, value: string): Promise<void> {
  // Read and change only this field within one transaction, including while another tab edits the list.
  return tracked(inExistingTx(['trip', 'meta'], async (tx) => {
    const next = await readStage(tx, routeId, stage);
    next[field] = textOf(value);
    const meta = tx.objectStore('meta');
    if (Object.values(next).some(Boolean)) await meta.put(next, keyOf(stage));
    else await meta.delete(keyOf(stage));
  }));
}

