import { travel } from '../core/route/travel.ts';
import { goodDate } from '../core/answers/time.ts';
import { categories, currencies, emptyBudget, fields, type Budget, type CostPlan, type Currency, type Expense } from '../core/route/trip-budget.ts';
import type { Trip } from '../core/types.ts';
import { markChanged, NewerDataError, RefusedError, tracked } from './changed.ts';
import { CURRENT, inExistingTx, inTx, ROUTE_META_PREFIX, type Tx } from './db.ts';
import { RouteGoneError } from './trip.ts';

const KEY = ROUTE_META_PREFIX + 'budget';
export const NOTE_LIMIT = 80;
export const MAX_EXPENSES = 2000;
type Purchase = Omit<Expense, 'id'>;
export type BudgetEdit =
  | { type: 'plan'; before: CostPlan; plan: CostPlan }
  | { type: 'add'; expense: Purchase; currency: Currency }
  | { type: 'edit'; before: Expense; expense: Purchase }
  | { type: 'remove'; before: Expense };

const dayId = (id: unknown) => typeof id === 'string' && /^[a-zA-Z0-9_-]{1,80}$/.test(id);
const amount = (n: unknown) => n === null || typeof n === 'number' && Number.isInteger(n) && n >= 0 && n < 1e10;

// Validate and project both stored data and imports. Never replace a ledger with a partial one.
function valid(raw: unknown): Budget | undefined {
  const v = raw as Budget | null;
  const p = v?.plan;
  if (!v || !p || !currencies.includes(p.currency) || !fields.every((k) => amount(p[k]))
    || !Array.isArray(p.nights) || p.nights.length > 30 || !p.nights.every(amount)
    || !Array.isArray(v.expenses) || v.expenses.length > MAX_EXPENSES) return;
  const plan = emptyBudget().plan;
  plan.currency = p.currency;
  for (const k of fields) plan[k] = p[k];
  plan.nights = [...p.nights];
  if (p.detached !== undefined) {
    if (!Array.isArray(p.detached) || p.detached.length > MAX_EXPENSES ||
      p.detached.some(a => !Array.isArray(a) || a.length !== 2 || !dayId(a[0]) || a[1] === null || !amount(a[1]))) return;
    plan.detached = p.detached.map(([k, n]) => [k, n]);
  }
  const expenses: Expense[] = [];
  const ids = new Set<string>();
  for (const x of v.expenses) {
    if (!x || typeof x.id !== 'string' || !/^[a-zA-Z0-9-]{1,64}$/.test(x.id) || ids.has(x.id)
      || !Number.isInteger(x.day) || x.day < 1 || x.day > 31 || !categories.includes(x.kind)
      || !amount(x.amount) || !(x.amount > 0) || typeof x.note !== 'string' || x.note.length > NOTE_LIMIT) return;
    if (x.outside !== undefined && !(typeof x.outside === 'string' && x.outside.startsWith('@') && dayId(x.outside.slice(1))) && !goodDate(x.outside)) return;
    ids.add(x.id);
    expenses.push({ id: x.id, day: x.day, kind: x.kind, amount: x.amount, note: x.note.trim(), ...(x.outside && { outside: x.outside }) });
  }
  return { plan, expenses };
}

export function checkedBudget(raw: unknown) {
  const budget = valid(raw);
  if (raw !== undefined && !budget) throw new RefusedError();
  return budget;
}
export const exportBudget = async (tx: Tx, strict = false) => {
  const raw = await tx.objectStore('meta').get(KEY);
  return strict ? checkedBudget(raw) : valid(raw);
};
export { valid as validBudget };
export async function importBudget(tx: Tx, raw: unknown, repeat = false) {
  const budget = valid(raw);
  if (!budget) return;
  if (repeat) budget.expenses = [];
  await tx.objectStore('meta').put(budget, KEY);
}

/** Part of the same transaction as switching plans. Payments belong to real
 * dates. Night prices follow stable ids, including across removal and undo. */
export async function moveCosts(tx: Tx, before: Trip, after: Trip) {
  if (!before.journey?.days && !after.journey?.days) return;
  const b = await exportBudget(tx);
  if (!b) return;
  const { plan } = b;
  const a = travel(before), c = travel(after);
  const id = (t: Trip, i: number) => t.journey?.days?.[i]?.id ?? 'stage-' + (i + 1);
  const prices = new Map(plan.detached);
  plan.nights.forEach((v, i) => { if (v !== null) prices.set(id(before, i), v); });
  plan.nights = Array.from({ length: c.count - 1 }, (_, i) => {
    const key = id(after, i);
    const price = prices.get(key);
    prices.delete(key);
    return price ?? null;
  });
  while (plan.nights.at(-1) === null) plan.nights.pop();
  if (prices.size) plan.detached = [...prices];
  else delete plan.detached;
  for (const x of b.expenses) {
    const key = x.outside ?? a.date(x.day - 1) ?? '@' + id(before, x.day - 1);
    let i = 0;
    while (i < c.count && key !== c.date(i) && key !== '@' + id(after, i)) i++;
    if (i === c.count) x.outside = key;
    else { x.day = i + 1; delete x.outside; }
  }
  if (!valid(b)) throw new RefusedError();
  await tx.objectStore('meta').put(b, KEY);
}

async function current(tx: Tx, expected: Trip) {
  const trip = await tx.objectStore('trip').get(CURRENT) as Trip | undefined;
  if (!trip || trip.journey?.id !== expected.journey?.id || trip.route.id !== expected.route.id || trip.route.hash !== expected.route.hash
    || !same(trip.journey?.days, expected.journey?.days) || trip.departureDate !== expected.departureDate || trip.route.stages.length !== expected.route.stages.length) throw new RouteGoneError();
  return await exportBudget(tx) ?? emptyBudget();
}

export const readBudget = (trip: Trip) =>
  inTx(['trip', 'meta'], 'readonly', (tx) => current(tx, trip), { existing: true });

const same = (a: unknown, b: unknown) => JSON.stringify(a) === JSON.stringify(b);

// Read/modify/write one expense at a time. Two windows can add entries without losing either.
export function editBudget(trip: Trip, edit: BudgetEdit): Promise<Budget> {
  return tracked(inExistingTx(['trip', 'meta'], async (tx) => {
    const b = await current(tx, trip);
    if ('expense' in edit && edit.expense.day > (trip.journey?.days?.length ?? Math.max(1, trip.route.stages.length))) throw new RefusedError();
    if (edit.type === 'plan') {
      if (!same(b.plan, edit.before) || (b.expenses.length && edit.plan.currency !== b.plan.currency)) throw new NewerDataError('trip');
      b.plan = edit.plan;
    } else if (edit.type === 'add') {
      if (b.plan.currency !== edit.currency) throw new NewerDataError('trip');
      b.expenses.push({ ...edit.expense, id: crypto.randomUUID() });
    } else {
      const index = b.expenses.findIndex((x) => x.id === edit.before.id);
      if (index < 0 || !same(b.expenses[index], edit.before)) throw new NewerDataError('trip');
      if (edit.type === 'remove') b.expenses.splice(index, 1);
      else b.expenses[index] = { ...edit.expense, id: edit.before.id };
    }
    const next = valid(b);
    if (!next) throw new RefusedError();
    await tx.objectStore('meta').put(next, KEY);
    return next;
  })).then((value) => { markChanged('trip'); return value; });
}
