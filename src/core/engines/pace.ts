// Pace and the one arrival function (spec sections 6.2 and 12.4). Every card, the strip, the chips and leave-by read
// their arrivals from a Schedule, so a place has one unrounded arrival for one ride and departure.
import { addDaysIso, instantAt, localIsoDate } from '../answers/time.ts';
import { effortProfile, LOAD_PENALTY } from '../route/effort.ts';
import { startOn, travel } from '../route/travel.ts';
import type { Km, Position, Route, RouteMatch, Stage, Trip, ZoneLookup } from '../types.ts';
import { rejoinKm } from './locate.ts';

/** The share of clock time to riding time: 15% of breaks, spread evenly. */
export const BREAKS = 1.15;
const R_MIN = 0.85;
const R_MAX = 1.5;
const CHECK_IN_ACCURACY_M = 100;
const CHECK_IN_MAX_OFF_M = 5000;
const MOVED_KM = 2;
const STRETCH_MIN_KM = 10;
const MS_PER_MIN = 60_000;

/** One smoothed route for both the arrival times and the Climbing card. */
type Effort = { kms: Float64Array; efforts: Float64Array; ups: Float64Array | null };
const efforts = new WeakMap<Route, Effort>();

function effortOf(route: Route): Effort {
  let e = efforts.get(route);
  if (!e) {
    const { samples } = effortProfile(route);
    const heights = route.ascentM !== null && Number.isFinite(route.ascentM) && route.points.length >= 2
      && route.points.every((p) => p.ele !== null && Number.isFinite(p.ele))
      && samples.length >= 2 && samples.every((s) => s.upExact !== null && Number.isFinite(s.upExact));
    const kms = new Float64Array(samples.length);
    const distances = new Float64Array(samples.length);
    const ups = heights ? new Float64Array(samples.length) : null;
    for (let i = 0; i < samples.length; i++) {
      const sample = samples[i]!;
      kms[i] = sample.kmExact;
      distances[i] = sample.effortExact;
      if (ups) ups[i] = sample.upExact!;
    }
    e = { kms, efforts: distances, ups };
    efforts.set(route, e);
  }
  return e;
}

/** The flat speeds the You page offers (spec section 3.3). The core does not rely on the page having checked. */
export const MIN_FLAT_KPH = 15;
export const MAX_FLAT_KPH = 40;
/** Whether a flat speed can give a time. Written so that NaN fails. */
export const usableFlatKph = (flatKph: number): boolean => flatKph >= MIN_FLAT_KPH && flatKph <= MAX_FLAT_KPH;
/** Riding minutes per effort-kilometre; NaN for an unusable speed, so every time made from it is no time, not a good one. */
const minutesPerKm = (flatKph: number): number => (usableFlatKph(flatKph) ? 60 / (flatKph * LOAD_PENALTY) : Number.NaN);

/** Either cumulative figure at `km`, linear between samples and held to the route's ends. */
function valueAt(kms: Float64Array, es: Float64Array, km: Km): number {
  const last = kms.length - 1;
  if (last < 0) return Math.max(0, km);
  if (km <= kms[0]!) return es[0]!;
  if (km >= kms[last]!) return es[last]!;
  let lo = 0;
  let hi = last;
  while (lo + 1 < hi) {
    const mid = (lo + hi) >> 1;
    if (kms[mid]! <= km) lo = mid; else hi = mid;
  }
  const span = kms[hi]! - kms[lo]!;
  return span > 0 ? es[lo]! + ((es[hi]! - es[lo]!) * (km - kms[lo]!)) / span : es[lo]!;
}

/** Share the same effort profile with comparisons that already account for the rider's load. */
export function effortBetween(route: Route, fromKm: Km, toKm: Km): number {
  const { kms, efforts } = effortOf(route);
  return Math.abs(valueAt(kms, efforts, toKm) - valueAt(kms, efforts, fromKm));
}

/** Unlocated or incomplete heights must never read as zero climbing. */
export function climbingBetween(route: Route): ((from: Km, to: Km) => number) | null {
  const { kms, ups } = effortOf(route);
  return ups ? (from, to) => Math.max(0, valueAt(kms, ups, to) - valueAt(kms, ups, from)) : null;
}

/** Minutes in the saddle between two route kilometres, without breaks. A ride back takes as long as the ride out. */
export function ridingMin(route: Route, fromKm: Km, toKm: Km, flatKph: number, r = 1): number {
  return effortBetween(route, fromKm, toKm) * minutesPerKm(flatKph) * r;
}

/** Riding time with breaks: 15% of it, spread evenly. */
export function clockMin(route: Route, fromKm: Km, toKm: Km, flatKph: number, r = 1): number {
  return ridingMin(route, fromKm, toKm, flatKph, r) * BREAKS;
}

/** A rejoin leg or detour: ridden like a flat stretch of route, breaks included. */
export function flatLegClockMin(km: number, flatKph: number, r = 1): number {
  return km * minutesPerKm(flatKph) * BREAKS * r;
}
/** A leg without breaks: what water use and the daylight margin read. */
export const flatLegRidingMin = (km: number, flatKph: number, r = 1): number => km * minutesPerKm(flatKph) * r;

/**
 * From kilometre `k`: the end of the stage `k` lies in, or of the next stage when `k` is more than halfway through its
 * stage by route kilometre. A kilometre exactly at a stage end lies in the stage it ends. Never beyond the route end,
 * and always beyond `k` unless that is the route end.
 */
export function stopRule(stages: Stage[], k: Km, lengthKm: Km): Km {
  const held = (km: Km): Km => Math.min(km, lengthKm);
  const i = stages.findIndex((s) => k <= s.endKm);
  if (i < 0) return lengthKm;
  const here = stages[i]!;
  const halfway = (here.startKm + here.endKm) / 2;
  let stop = k > halfway ? (stages[i + 1]?.endKm ?? here.endKm) : here.endKm;
  for (let j = i + 1; stop <= k && j < stages.length; j++) stop = stages[j]!.endKm;
  return stop > k ? held(stop) : lengthKm;
}

/**
 * Today's correction r: the time between the stretch's two check-ins over the model's clock time between them, once the
 * latest lies at least 10 km of route beyond the first on the move. Clamped to 0.85-1.5. Until then, 1.
 */
export function correction(checkIns: Position[], dayStartKm: Km, route: Route, flatKph: number): number {
  const counted = checkIns
    .filter((p) => p.source === 'gps' && p.accuracyM <= CHECK_IN_ACCURACY_M && p.offRouteM <= CHECK_IN_MAX_OFF_M)
    .sort((a, b) => a.at.getTime() - b.at.getTime());
  const first = counted.find((p) => Math.abs(p.km - dayStartKm) > MOVED_KM);
  const latest = counted[counted.length - 1];
  if (!first || !latest || latest.km - first.km < STRETCH_MIN_KM) return 1;
  const measuredMin = (latest.at.getTime() - first.at.getTime()) / MS_PER_MIN;
  const modelMin = clockMin(route, first.km, latest.km, flatKph);
  if (!(measuredMin > 0) || !(modelMin > 0)) return 1;
  return Math.min(R_MAX, Math.max(R_MIN, measuredMin / modelMin));
}

/** One ride of a schedule: the day's ride first, then the later days. */
export type RideOfKm = { date: string; startKm: Km; stopKm: Km; departure: Date; r: number };

export type Schedule = {
  departure: Date; startKm: Km; startLegKm: number; r: number;
  /** The arrival at a route kilometre, later days included. */
  atKm(km: Km): Date;
  /** The arrival at a place: along the route, plus the one-way detour. */
  atPlace(m: RouteMatch): Date;
  /** A place behind: the ride back along the route at the same pace, plus the detour. */
  behind(m: RouteMatch): Date;
  withDeparture(d: Date): Schedule;
  /** Stopping at a place off the route: every later arrival on that ride adds the round trip. */
  through(m: RouteMatch): Schedule;
  /** Riding minutes between two kilometres, without breaks; r only on the part on the first ride. */
  ridingMinBetween(a: Km, b: Km): number;
  clockMinBetween(a: Km, b: Km): number;
  /** Riding on past the stop that evening, or riding there now: the first ride's pace, with no night in it. */
  ridingOnAt(km: Km): Date;
  /** Riding minutes from the start of the ride `km` lies on, with the rejoin leg: what the daylight margin reads. */
  ridingMinTo(km: Km): number;
  /** The ride `km` lies on. */
  rideOf(km: Km): RideOfKm;
};

export type RideStart = {
  startKm: Km; startLegKm: number; departure: Date; dayStopKm: Km; date: string;
  /** Where places behind are measured from, when that differs from `startKm` (an approximate position). */
  behindFromKm?: Km;
};

export function buildSchedule(trip: Trip, ride: RideStart, r: number, zone: ZoneLookup, stopsAt: RouteMatch[] = []): Schedule {
  const route = trip.route;
  const flat = trip.flatKph;
  const startZone = zone(0).timeZone;
  const days: RideOfKm[] = [{ date: ride.date, startKm: ride.startKm, stopKm: ride.dayStopKm, departure: ride.departure, r }];

  // A stop at the very start of the first ride counts. On a later day that kilometre is the previous ride's stop, so it does not.
  const added = (fromKm: Km, toKm: Km, first: boolean): number =>
    stopsAt.reduce((sum, m) => ((first ? m.km >= fromKm : m.km > fromKm) && m.km < toKm ? sum + 2 * flatLegClockMin(rejoinKm(m.offRouteM), flat) : sum), 0);

  /** Minutes from a ride's departure to a kilometre of it. */
  const perKm = minutesPerKm(flat);
  const approach = flatLegClockMin(ride.startLegKm, flat);
  const starts: number[] = [];
  const minutesOn = (i: number, km: Km): number => {
    const day = days[i]!;
    const { kms, efforts } = effortOf(route);
    // Each stop on this day has the same starting effort. Retain the exact
    // order of operations so an arrival at an opening boundary stays there.
    const start = starts[i] ??= valueAt(kms, efforts, day.startKm);
    const riding = Math.abs(valueAt(kms, efforts, km) - start) * perKm;
    const detours = stopsAt.length ? added(day.startKm, km, i === 0) : 0;
    return ((i === 0 ? approach : 0) + riding * BREAKS + detours) * day.r;
  };

  const arrivalOn = (i: number, km: Km): Date => {
    const day = days[i]!;
    return new Date(day.departure.getTime() + minutesOn(i, km) * MS_PER_MIN);
  };

  /** The index of the ride `km` lies on, building later days as far as needed. */
  const dayIndex = (km: Km): number => {
    let i = 0;
    while (km > days[i]!.stopKm && days[i]!.stopKm < route.lengthKm) {
      if (i + 1 === days.length) {
        const day = days[i]!;
        // No departure, and no date to count from: the later rides have no times either.
        if (!Number.isFinite(day.departure.getTime())) {
          days.push({ date: day.date, startKm: day.stopKm, stopKm: stopRule(route.stages, day.stopKm, route.lengthKm), departure: day.departure, r: 1 });
          i++;
          continue;
        }
        const c = trip.journey?.days && travel(trip, day.date);
        const next = c?.next ? c.date(c.index(c.next)) : null;
        const date = next ?? addDaysIso(day.date, 1);
        const startAt = instantAt(date, startOn(trip, date), zone(day.stopKm).timeZone);
        const arrival = arrivalOn(i, day.stopKm);
        const departure = arrival.getTime() > startAt.getTime() ? arrival : startAt;
        days.push({
          date: localIsoDate(departure, startZone), startKm: day.stopKm,
          stopKm: stopRule(route.stages, day.stopKm, route.lengthKm), departure, r: 1,
        });
      }
      i++;
    }
    return i;
  };

  const detourMin = (m: RouteMatch, rideR: number): number => flatLegClockMin(rejoinKm(m.offRouteM), flat, rideR);

  const self: Schedule = {
    departure: ride.departure, startKm: ride.startKm, startLegKm: ride.startLegKm, r,
    atKm: (km) => arrivalOn(dayIndex(km), km),
    atPlace: (m) => {
      const i = dayIndex(m.km);
      return new Date(arrivalOn(i, m.km).getTime() + detourMin(m, days[i]!.r) * MS_PER_MIN);
    },
    behind: (m) => {
      const from = ride.behindFromKm ?? ride.startKm;
      const min = flatLegClockMin(ride.startLegKm, flat, r) + clockMin(route, from, m.km, flat, r) + detourMin(m, r);
      return new Date(ride.departure.getTime() + min * MS_PER_MIN);
    },
    withDeparture: (d) => buildSchedule(trip, { ...ride, departure: d }, r, zone, stopsAt),
    through: (m) => buildSchedule(trip, ride, r, zone, [...stopsAt, m]),
    ridingMinBetween: (a, b) => {
      const lo = Math.min(a, b);
      const hi = Math.max(a, b);
      const cut = Math.max(lo, Math.min(hi, ride.dayStopKm));
      return ridingMin(route, lo, cut, flat, r) + ridingMin(route, cut, hi, flat);
    },
    clockMinBetween: (a, b) => self.ridingMinBetween(a, b) * BREAKS,
    ridingOnAt: (km) => new Date(ride.departure.getTime() + minutesOn(0, km) * MS_PER_MIN),
    ridingMinTo: (km) => {
      const i = dayIndex(km);
      const day = days[i]!;
      return flatLegRidingMin(i === 0 ? ride.startLegKm : 0, flat, day.r) + ridingMin(route, day.startKm, km, flat, day.r);
    },
    rideOf: (km) => ({ ...days[dayIndex(km)]! }),
  };
  return self;
}
