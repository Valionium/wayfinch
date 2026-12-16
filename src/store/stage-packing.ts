// Notes belong to the active route and the exact stretch a stage covers. The route's existing cleanup removes them.
import type { Route, Stage, Trip } from '../core/types.ts';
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

async function activeRoute(tx: Tx, routeId: string): Promise<Route> {
  const trip = await tx.objectStore('trip').get(CURRENT) as Trip | undefined;
  if (trip?.route?.id !== routeId) throw new RouteGoneError();
  return trip.route;
}

async function readStage(tx: Tx, routeId: string, stage: string): Promise<StagePacking> {
  const route = await activeRoute(tx, routeId);
  if (!route.stages?.some((part) => packingStageKey(part) === stage)) throw new RouteGoneError();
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


// Rider-entered rates apply to this route's stages. They share the route's existing cleanup.
export type SupplyRates = { food: number | null; water: number | null };
const SUPPLY_RATES_KEY = ROUTE_META_PREFIX + 'packing:rates';
const validRate = (value: unknown) => typeof value === 'number' && Number.isFinite(value) && value >= 0 ? value : null;

async function readRates(tx: Tx, routeId: string): Promise<SupplyRates> {
  await activeRoute(tx, routeId);
  const values = await tx.objectStore('meta').get(SUPPLY_RATES_KEY) as Partial<SupplyRates> | undefined;
  return { food: validRate(values?.food), water: validRate(values?.water) };
}

export function readSupplyRates(routeId: string): Promise<SupplyRates> {
  return inTx(['trip', 'meta'], 'readonly', (tx) => readRates(tx, routeId), { existing: true });
}

export function saveSupplyRate(routeId: string, field: keyof SupplyRates, value: number | null): Promise<void> {
  return tracked(inExistingTx(['trip', 'meta'], async (tx) => {
    const next = await readRates(tx, routeId);
    next[field] = validRate(value);
    const meta = tx.objectStore('meta');
    if (next.food === null && next.water === null) await meta.delete(SUPPLY_RATES_KEY);
    else await meta.put(next, SUPPLY_RATES_KEY);
  }));
}
