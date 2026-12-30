// Seed with public store functions in the browser fixture only.
import { readTrip } from '../../../src/store/trip.ts';
import { editBudget, readBudget } from '../../../src/store/trip-budget.ts';
import { readGroup, readBattery, saveGroup, saveBattery } from '../../../src/store/trip-library.ts';
import { editChecklist, readChecklist } from '../../../src/store/packing-list.ts';

const ready = (async () => {
  const trip = (await readTrip())!;
  const { plan } = await readBudget(trip);
  await editBudget(trip, { type: 'plan', before: plan, plan: { ...plan, limit: 2000 } });
  await editBudget(trip, { type: 'add', expense: { kind: 'food', amount: 450, day: 1, note: 'SECRET' }, currency: 'EUR' });
  await saveBattery(trip, null, { wh: 500, start: 100, spare: 0, reserve: 20, rate: 10, mode: 1, mass: 90, bags: 10, temp: 20, watts: 300, stops: [] });
  await saveGroup(trip, null, { riders: [{ name: 'Lina', bike: 'SECRET', speed: 15, grams: 3000, ml: 7000, paid: 300 }],
    items: [{ name: 'Tent', by: 0, grams: 900, ml: 2000, packed: false }], meet: 'SECRET' });
  await editChecklist(trip, { type: 'add', name: 'Notebook' });
  return trip;
})();

(window as unknown as { detailsSnapshot: () => Promise<string> }).detailsSnapshot = async () => {
  const trip = await ready;
  return JSON.stringify(await Promise.all([readTrip(), readBudget(trip), readBattery(trip), readGroup(trip), readChecklist(trip)]));
};
