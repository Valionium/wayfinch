import type { Trip } from '../types.ts';

/** Use the same fallback in the packing list and in the calendar preview. */
export function overnightKit(trip: Trip) {
  const nights = trip.journey?.days?.slice(0, -1).map(d => d.night?.kind ?? trip.stay) ?? [trip.stay];
  return { camp: nights.some(k => k === 'camping' || k === 'mixed'), booking: nights.some(k => k !== 'camping') };
}
