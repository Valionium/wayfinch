// What Trip shows of a route, as plain data (spec sections 3.1 and 3.3). Nothing here works out an answer: the days are the stage
// model's, the leave-by time comes from the engines through the services, and the words are the wording file's.
import { addDaysIso } from '../../core/answers/time.ts';
import { isStale } from '../../core/engines/weather.ts';
import type { TripSnapshot } from './services.ts';
import { travel } from '../../core/route/travel.ts';
import { trackParts } from '../../core/route/sections.ts';
import { nightsFor } from '../../core/route/effort.ts';
import type { Route, Trip } from '../../core/types.ts';
import { shortIsoDay, shortMapDate, showKm, W } from '../../core/wording/en.ts';
import type { AgeWords, TripCalendar } from '../language.ts';

/** One result for the step marker, the expanded check and Pack & leave. Launch also needs the worker's own confirmation. */
export function offlineResult({ offline: data, forecastTo, forecastFetchedAt, now }: TripSnapshot) {
  const stale = !forecastFetchedAt || isStale({ fetchedAt: forecastFetchedAt }, now);
  const fresh = !!(data?.weatherOK && !data.short && forecastTo && forecastTo > now && !stale);
  const ok = !!(data?.heights && data.coverage === 'whole' && data.hasHours && fresh && !data.review && data.list !== 'invalid');
  return { stale, fresh, ok };
}

/** 1214 as "1,214". */
export const thousands = (n: number): string => String(Math.round(n)).replace(/\B(?=(\d{3})+(?!\d))/g, ',');

/** Which line a route follows: it stays the same when looked-up heights change the route's own id. */
export const lineKey = (route: Route): string => {
  const first = route.points[0]!;
  const last = route.points[route.points.length - 1]!;
  // Two GPX files can have identical points and length but split at different places.
  const sections = trackParts(route).map((part) => part.length).join(',');
  return `${sections}:${route.lengthKm}:${first.lat},${first.lon}:${last.lat},${last.lon}`;
};

const DAY_MS = 86_400_000;

/**
 * Whether the trip runs (section 3.1): it is prepared and either today lies between the departure date and the day after the
 * planned end, or a position was accepted in the last 24 hours.
 * `today` is the date in the time zone of the route's start.
 */
export function tripRuns(f: { prepared: boolean; departureDate: string | null; days: number; today: string; lastPositionAt: Date | null; now: Date }): boolean {
  if (!f.prepared) return false;
  // No date and no month: nothing says the trip is on, so the app opens on Trip.
  if (f.departureDate === null) return false;
  const lastDay = addDaysIso(f.departureDate, Math.max(0, f.days - 1));
  if (f.today >= f.departureDate && f.today <= addDaysIso(lastDay, 1)) return true;
  const age = f.lastPositionAt === null ? Infinity : f.now.getTime() - f.lastPositionAt.getTime();
  return Number.isFinite(age) && age >= 0 && age <= DAY_MS;
}

/** The nights the stage model suggests for this trip's speed and pace. */
export const suggestedNights = (trip: Trip): number =>
  nightsFor(trip.route, trip.flatKph, trip.pace ?? 'sporting');

/** "just now", "12 min ago", "2 h ago", "3 days ago": how long since `at`. A time ahead of now reads as now. */
export function agoText(at: Date, now: Date, words: AgeWords = W): string {
  const minutes = Math.floor((now.getTime() - at.getTime()) / 60_000);
  if (!Number.isFinite(minutes) || minutes < 1) return words.appTripJustNow;
  if (minutes < 60) return words.routeAgeMin(String(minutes));
  if (minutes < 48 * 60) return words.routeAgeHours(String(Math.floor(minutes / 60)));
  return words.routeAgeDays(String(Math.floor(minutes / 1440)));
}

/** The date of the map data: the pack's own source date when it gives one, else its build date, and which it is. */
export function packDate(build: { builtAt: string; countries: Record<string, string | null> } | null | undefined, show: typeof shortMapDate = shortMapDate): { date: string; fromSource: boolean } | null {
  if (!build) return null;
  const sources = Object.values(build.countries).filter((d): d is string => typeof d === 'string' && d !== '').sort();
  const newest = sources[sources.length - 1];
  const shown = show(newest ?? build.builtAt);
  return shown === null ? null : { date: shown, fromSource: newest !== undefined };
}

const daysApart = (from: string, to: string): number => Math.round((Date.parse(`${to}T00:00:00Z`) - Date.parse(`${from}T00:00:00Z`)) / DAY_MS);

/**
 * The trip line at the top of Trip (guided Trip design, §2.1): the route's name and where the rider is in time. `today` is the date
 * in the route's start zone; the days are the stored stage plan's.
 */
export function tripLineOf(trip: Trip | null, today: string, { words, day }: TripCalendar = { words: W, day: shortIsoDay }): { name: string; when: string | null } {
  if (!trip) return { name: words.appTripNoTrip, when: null };
  const { start: departureDate, count: days, end } = travel(trip);
  if (departureDate === null) return { name: trip.route.name, when: words.appTripLineNoDate };
  const apart = daysApart(today, departureDate);
  const lastDay = end!;
  const when = apart >= 0 ? words.appTripLineStarts(day(departureDate) ?? departureDate, apart)
    : today <= lastDay ? words.appTripLineDay(1 - apart, days)
      : words.appTripLineEnded(day(lastDay) ?? lastDay);
  return { name: trip.route.name, when };
}

/** The Route step's folded line: "165 km · 1,240 m up · 2 days". */
export const routeDoneLine = (trip: Trip): string => W.appTripRouteDone(
  showKm(trip.route.lengthKm), trip.route.ascentM === null ? null : thousands(trip.route.ascentM), travel(trip).count,
);
