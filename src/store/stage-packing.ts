// Notes belong to the active route and the exact stretch a stage covers. The route's existing cleanup removes them.
import type { Route, Stage, Trip } from '../core/types.ts';
import { tracked } from './changed.ts';
import { CURRENT, inExistingTx, inTx, ROUTE_META_PREFIX } from './db.ts';
import type { Tx } from './db.ts';
import { RouteGoneError } from './trip.ts';
import { CHECKLIST_KEY, validChecklist, type Checklist } from './packing-list.ts';

export const PACKING_TEXT_LIMIT = 120;
export const EMPTY_PACKING = { food: '', water: '', gear: '' };
export type StagePacking = typeof EMPTY_PACKING;
export type PackingField = keyof StagePacking;

export const packingStageKey = (stage: Stage): string => [stage.startKm, stage.endKm].join(':');
const keyOf = (stage: string) => ROUTE_META_PREFIX + 'packing:' + stage;
const textOf = (value: unknown) => typeof value === 'string' ? value.trim().slice(0, PACKING_TEXT_LIMIT) : '';
const notesOf = (raw?: Partial<StagePacking> | null): StagePacking => ({
  food: textOf(raw?.food), water: textOf(raw?.water), gear: textOf(raw?.gear),
});

async function activeRoute(tx: Tx, routeId: string): Promise<Route> {
  const trip = await tx.objectStore('trip').get(CURRENT) as Trip | undefined;
  if (trip?.route?.id !== routeId) throw new RouteGoneError();
  return trip.route;
}

async function readStage(tx: Tx, routeId: string, stage: string): Promise<StagePacking> {
  const route = await activeRoute(tx, routeId);
  if (!route.stages?.some((part) => packingStageKey(part) === stage)) throw new RouteGoneError();
  const raw = await tx.objectStore('meta').get(keyOf(stage)) as Partial<StagePacking> | null | undefined;
  return notesOf(raw);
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
export type PackingBackup = { notes: { stage: string; fields: StagePacking }[]; rates: SupplyRates; checklist?: Checklist };
const SUPPLY_RATES_KEY = ROUTE_META_PREFIX + 'packing:rates';
const validRate = (value: unknown) => typeof value === 'number' && Number.isFinite(value) && value >= 0 ? value : null;

async function ratesIn(tx: Tx): Promise<SupplyRates> {
  const values = await tx.objectStore('meta').get(SUPPLY_RATES_KEY) as Partial<SupplyRates> | undefined;
  return { food: validRate(values?.food), water: validRate(values?.water) };
}

export function readSupplyRates(routeId: string): Promise<SupplyRates> {
  return inTx(['trip', 'meta'], 'readonly', async (tx) => {
    await activeRoute(tx, routeId);
    return ratesIn(tx);
  }, { existing: true });
}

export function saveSupplyRate(routeId: string, field: keyof SupplyRates, value: number | null): Promise<void> {
  return tracked(inExistingTx(['trip', 'meta'], async (tx) => {
    await activeRoute(tx, routeId);
    const next = await ratesIn(tx);
    next[field] = validRate(value);
    const meta = tx.objectStore('meta');
    if (next.food === null && next.water === null) await meta.delete(SUPPLY_RATES_KEY);
    else await meta.put(next, SUPPLY_RATES_KEY);
  }));
}

export async function exportPacking(tx: Tx, route: Route): Promise<PackingBackup | undefined> {
  const meta = tx.objectStore('meta');
  const notes: PackingBackup['notes'] = [];
  for (const stage of new Set(route.stages.map(packingStageKey))) {
    const fields = notesOf(await meta.get(keyOf(stage)) as Partial<StagePacking> | undefined);
    if (Object.values(fields).some(Boolean)) notes.push({ stage, fields });
  }
  const rates = await ratesIn(tx);
  const checklist = validChecklist(await meta.get(CHECKLIST_KEY));
  if (checklist) return { notes, rates, checklist };
  return notes.length || rates.food !== null || rates.water !== null ? { notes, rates } : undefined;
}

const object = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null && !Array.isArray(value);
const rateReads = (value: unknown): value is number | null => value === null || validRate(value) !== null;

export function readPackingBackup(raw: unknown, route: Route): PackingBackup | null {
  if (!object(raw) || !Array.isArray(raw.notes) || !object(raw.rates)) return null;
  const { food, water } = raw.rates;
  if (!rateReads(food) || !rateReads(water)) return null;
  const stages = new Set(route.stages.map(packingStageKey));
  const notes: PackingBackup['notes'] = [];
  for (const entry of raw.notes as unknown[]) {
    if (!object(entry) || typeof entry.stage !== 'string' || !stages.delete(entry.stage) || !object(entry.fields)) return null;
    const { food, water, gear } = entry.fields;
    if (typeof food !== 'string' || typeof water !== 'string' || typeof gear !== 'string') return null;
    notes.push({ stage: entry.stage, fields: notesOf({ food, water, gear }) });
  }
  const checklist = validChecklist(raw.checklist);
  return { notes, rates: { food, water }, ...(checklist ? { checklist } : {}) };
}

export async function importPacking(tx: Tx, route: Route, raw: unknown): Promise<void> {
  const packing = readPackingBackup(raw, route);
  if (!packing) return;
  const meta = tx.objectStore('meta');
  // A file can replace the notes it carries. Stages without an entry may already have local notes.
  for (const { stage, fields } of packing.notes) {
    if (Object.values(fields).some(Boolean)) await meta.put(fields, keyOf(stage));
  }
  if (packing.rates.food !== null || packing.rates.water !== null) await meta.put(packing.rates, SUPPLY_RATES_KEY);
  if (packing.checklist) await meta.put(packing.checklist, CHECKLIST_KEY);
}
