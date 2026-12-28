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
  const expenses: Expense[] = [];
  const ids = new Set<string>();
  for (const x of v.expenses) {
    if (!x || typeof x.id !== 'string' || !/^[a-zA-Z0-9-]{1,64}$/.test(x.id) || ids.has(x.id)
      || !Number.isInteger(x.day) || x.day < 1 || x.day > 31 || !categories.includes(x.kind)
      || !amount(x.amount) || !(x.amount > 0) || typeof x.note !== 'string' || x.note.length > NOTE_LIMIT) return;
    ids.add(x.id);
    expenses.push({ id: x.id, day: x.day, kind: x.kind, amount: x.amount, note: x.note.trim() });
  }
  return { plan, expenses };
}

export const exportBudget = async (tx: Tx) => valid(await tx.objectStore('meta').get(KEY));
export { valid as validBudget };
export async function importBudget(tx: Tx, raw: unknown, repeat = false) {
  const budget = valid(raw);
  if (!budget) return;
  if (repeat) budget.expenses = [];
  await tx.objectStore('meta').put(budget, KEY);
}

async function current(tx: Tx, expected: Trip) {
  const trip = await tx.objectStore('trip').get(CURRENT) as Trip | undefined;
  if (!trip || trip.journey?.id !== expected.journey?.id || trip.route.id !== expected.route.id || trip.route.hash !== expected.route.hash
    || trip.departureDate !== expected.departureDate || trip.route.stages.length !== expected.route.stages.length) throw new RouteGoneError();
  return await exportBudget(tx) ?? emptyBudget();
}

export const readBudget = (trip: Trip) =>
  inTx(['trip', 'meta'], 'readonly', (tx) => current(tx, trip), { existing: true });

const same = (a: unknown, b: unknown) => JSON.stringify(a) === JSON.stringify(b);

// Read/modify/write one expense at a time. Two windows can add entries without losing either.
export function editBudget(trip: Trip, edit: BudgetEdit): Promise<Budget> {
  return tracked(inExistingTx(['trip', 'meta'], async (tx) => {
    const b = await current(tx, trip);
    if ('expense' in edit && edit.expense.day > Math.max(1, trip.route.stages.length)) throw new RefusedError();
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
