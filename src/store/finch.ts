import { shifted, stamp, type Change } from '../core/finch/delay.ts';
import { addDaysIso, localIsoDate } from '../core/answers/time.ts';
import { routeZoneAt } from '../core/engines/leaveby.ts';
import { announceHere } from './changed.ts';
import { readInputs } from './inputs.ts';
import { readTrip, saveTrip } from './trip.ts';
import { inTurn } from './turn.ts';
import { experience } from '../core/finch/history.ts';

// Keep the recap reader's snapshot checks and discard the private records
// here. One stale or unreadable tour cannot disable the current trip.
export async function previousRide(today: string) {
  const { listTours, readRecap, tourPeriod } = await import('./trip-library.ts');
  const past = (await listTours()).filter(row => tourPeriod(row, today) === 'past');
  const rows = [];
  for (const tour of past) {
    try { rows.push(await readRecap(tour)); } catch { /* Changed in another tab. */ }
  }
  return experience(rows, today);
}

export const confirmStart = (change: Change, now: () => Date) => inTurn(async () => {
  const inputs = await readInputs(now(), 'readonly');
  const current = await readTrip();
  if (!inputs || !current || stamp(current) !== change.guard || stamp(inputs.trip) !== change.guard ||
    addDaysIso(localIsoDate(now(), routeZoneAt(inputs, 0)), 1) !== change.date) return false;
  await saveTrip(shifted(current, change));
  announceHere('trip');
  return true;
});
