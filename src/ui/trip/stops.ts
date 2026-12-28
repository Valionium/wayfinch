// The stops on Trip's height profile (TRIP-STOPS), read from the store: the very inputs Ahead reads, through routeStops. A chunk of
// its own, loaded once the route summary shows a route Get ready offline has saved places for.
import { rideDates } from '../../core/route/travel.ts';
import { routeStops } from '../../core/screen/route-stops.ts';
import type { TourCheck } from '../../core/screen/tour-check.ts';
import type { RouteStop } from '../../core/screen/route-stops.ts';
import type { Trip } from '../../core/types.ts';
import { readInputs } from '../../store/inputs.ts';
import { dayBeds } from '../../core/engines/day-beds.ts';
import type { DayBed } from '../../core/engines/day-beds.ts';

export type TripBeds = { days: DayBed[]; websites: ReadonlyMap<string, string> };

/** Asked within this long of each other, the stops and the day-end beds share one read of the saved places (review of PR 98, M7). */
const SHARED_MS = 250;
let shared: { at: number; inputs: ReturnType<typeof readInputs> } | null = null;
function inputsAt(at: Date, fresh = false): ReturnType<typeof readInputs> {
  const now = Date.now();
  if (fresh || !shared || now - shared.at > SHARED_MS) shared = { at: now, inputs: readInputs(at) };
  return shared.inputs;
}

export async function readStops(at: Date, report?: (check: TourCheck | null) => void, stage?: { day: number; trip: Trip }): Promise<RouteStop[]> {
  // A settings edit can come well within the shared read window. Start a new read for this plan.
  const inputs = await inputsAt(at, !!report);
  if (!inputs) return [];
  if (stage) {
    // A changed route must never lend its opening hours to a previous plan.
    if (inputs.trip.route.id !== stage.trip.route.id) return [];
    return routeStops({ ...inputs, trip: stage.trip }, report, stage.day);
  }
  return routeStops(inputs, report);
}

/** A place to sleep near each day's end (TRIP-DAY-BEDS), from the places Prepare this route saved, judged for each day's night. */
export async function readDayBeds(at: Date): Promise<TripBeds | null> {
  const inputs = await inputsAt(at);
  if (!inputs) return null;
  const { trip, places, matches, hours } = inputs;
  const websites = new Map<string, string>();
  for (const place of places) {
    if (place.contact?.website) websites.set(place.id, place.contact.website);
  }
  return { days: dayBeds(trip.route, places, matches, trip.stay, { departureDate: trip.departureDate, hours, dates: rideDates(trip) }), websites };
}
