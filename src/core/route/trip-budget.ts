// All amounts use integer hundredths of a single currency. Blank is unknown, zero is deliberate.
export const currencies = ['EUR', 'CHF', 'GBP', 'USD', 'CAD', 'AUD', 'DKK', 'NOK', 'SEK', 'PLN', 'CZK', 'HUF'] as const;
export type Currency = typeof currencies[number];
export const categories = ['food', 'stay', 'travel', 'repair', 'other'] as const;
export const fields = ['limit', 'food', 'night', 'daily', 'travel', 'extra'] as const;
export type CostField = typeof fields[number];
export type CostPlan = Record<CostField, number | null> & { currency: Currency; nights: (number | null)[]; detached?: [string, number][] };
export type Expense = { id: string; day: number; outside?: string; kind: typeof categories[number]; amount: number; note: string };
export type Budget = { plan: CostPlan; expenses: Expense[] };
export const emptyBudget = (): Budget => ({
  plan: { currency: 'EUR', limit: null, food: null, night: null, daily: null, travel: null, extra: null, nights: [] },
  expenses: [],
});

export function cents(value: string): number | null {
  const match = /^(\d{0,8})(?:[.,](\d{0,2}))?$/.exec(value.trim());
  if (!match || !match[1] && !match[2]) return null;
  return Number(match[1]) * 100 + Number((match[2] ?? '').padEnd(2, '0'));
}

export function costsOf({ plan, expenses }: Budget, stages: number) {
  const count = Math.max(1, stages);
  const fixed = (plan.travel ?? 0) + (plan.extra ?? 0);
  const daily = (plan.food ?? 0) + (plan.daily ?? 0);
  const days = Array.from({ length: count }, (_, index) => {
    const night = index + 1 < count ? plan.nights[index] ?? plan.night : null;
    return { day: index + 1, night, planned: daily + (night ?? 0), spent: 0 };
  });
  let spent = 0;
  let unassigned = 0;
  for (const expense of expenses) {
    const day = !expense.outside && days[expense.day - 1];
    if (day) day.spent += expense.amount;
    else unassigned += expense.amount; // A shorter route must never erase a purchase.
    spent += expense.amount;
  }
  const hasPlan = [plan.food, plan.daily, plan.travel, plan.extra].some((x) => x !== null) || days.some((d) => d.night !== null);
  const planned = hasPlan ? days.reduce((total, d) => total + d.planned, fixed) : null;
  const budget = plan.limit === null ? null : plan.limit * count;
  return { days, fixed, planned, budget, spent, unassigned };
}
