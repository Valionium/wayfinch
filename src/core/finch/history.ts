import type { TripRecap } from '../route/trip-recap.ts';

// Select by the last ride, never the last edit or the creation date of a copy.
// Only dates matched by the recap contribute to the comparison.
export function experience(recaps: TripRecap[], today: string) {
  let latest = '';
  let result = null;
  for (const { rows } of recaps) {
    const rides = rows.filter(r => r.date < today && r.km !== null && r.km > 0);
    const date = rides.at(-1)?.date;
    if (!date || date <= latest) continue;
    latest = date;
    const matched = rides.filter(r => r.planned !== null);
    const tenths = rides.reduce((sum, r) => sum + Math.round(10 * r.km!), 0);
    result = {
      date, days: rides.length, km: tenths / 10, average: Math.round(tenths / rides.length) / 10,
      up: rides.every(r => r.up !== null) ? rides.reduce((sum, r) => sum + r.up!, 0) : null,
      delta: matched.length ? matched.reduce((sum, r) => sum + Math.round(10 * (r.km! - r.planned!)), 0) / 10 : null,
    };
  }
  return result;
}
