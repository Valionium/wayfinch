import type { Change, PlannedDay } from '../screen/plan-changes.ts';
export { hint } from './ride-hint.ts';

// Names are local to the packing list. Only a count of explicitly described
// chargers leaves this function. A plug is no evidence of shared wattage.
export function usbChargers(items: { name: string; count: number }[]) {
  return items.reduce((n, item) => n + (/\busb[ -]?c\b/i.test(item.name) && !/kabel|cable|adapter|powerbank/i.test(item.name)
    && /\b(chargers?|ladegeräte?)\b/i.test(item.name) ? item.count : 0), 0);
}

type Plan = {
  today: string; days: Pick<PlannedDay, 'date' | 'day' | 'wet'>[]; fresh: boolean; changes: Change[];
  missing: number; jacket: boolean; chargers: number;
};

/** Calendar days can include rest days. Only the place gaps use stage numbers. */
export function hintsForTrip(topics: readonly string[], p: Plan) {
  const days = p.days.filter(d => d.date >= p.today);
  for (const day of days) {
    const change = p.changes.find(c => c.day === day.day && (
      c.kind === 'shop' && topics.includes('food') ||
      p.fresh && topics.includes('weather') && ['storm', 'rain', 'possible'].includes(c.kind)
    ));
    if (change) return change;
  }
  if (p.missing && topics.includes('offline')) return { kind: 'offline' as const, day: p.missing };
  if (topics.includes('gear')) {
    const wet = p.fresh && p.jacket && days.find(d => d.wet);
    if (wet) return { kind: 'jacket' as const, day: wet.day };
    if (p.chargers > 1) return { kind: 'charger' as const, day: 0, value: p.chargers };
  }
  return null;
}
