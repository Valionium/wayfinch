import type { Trip, LoadSummary } from '../types.ts';
import { travel } from '../route/travel.ts';

export function kitCalendar(trip: Trip) {
  const { count, start } = travel(trip);
  const days = Array.from({ length: count }, (_, i) => {
    const d = trip.journey?.days?.[i];
    return { ride: d?.ride ?? true, stay: i < count - 1 ? d?.night?.kind ?? trip.stay : null };
  });
  const stages = trip.route.stages.map(({ day, startKm, endKm, ridingHours }) => ({ day, startKm, endKm, ridingHours }));
  return { start, days, stages };
}

// An itinerary is independent of venue notes, reservations and check marks.
// Two trips can have the same route hash and even start on the same day.
export function tripStamp(t: Trip) {
  return JSON.stringify([t.journey?.id ?? t.route.id, t.route.hash, t.departureDate, t.startTime, t.flatKph, t.pace, kitCalendar(t)]);
}

export function tripKitSummary(t: Trip, summary: LoadSummary | null, bike: string | null) {
  if (!summary || 'empty' in summary || bike !== summary.bikeId || summary.routeHash !== t.route.hash ||
    summary.departureDate !== t.departureDate) return null;
  const p = summary.packing;
  return p?.v === 2 && p.stamp === tripStamp(t) && /^[a-f0-9]{64}$/.test(p.revision) &&
    summary.nights === travel(t).count - 1 ? summary : null;
}
