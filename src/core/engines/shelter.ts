// The Shelter chip (spec section 6.11): the nearest covers ahead and behind, riding there now. It is for a shower the
// forecast missed, so it answers with any forecast or none. A storm near puts open buildings first.
import { formatAbout, makeAnswer } from '../answers/index.ts';
import type { Answer, AnswerItem, Cover, Position, RainWindow, StoredForecast } from '../types.ts';
import { showKm, W } from '../wording/en.ts';
import { latestPosition, usablePosition } from './locate.ts';
import { coverLine, coverOfSpot, finalOrder, hoursLookup, hoursNotWorkedOut, insideRadius, isCover, missingFor, newestMapDate, reachKm, shortMapDate, spotsOf, zoneOfSpot, type NotCover, type Spot, type StopFacts } from './covers.ts';
import { usableFlatKph, type Schedule } from './pace.ts';
import { fromNowNote } from './help.ts';
import { chipRide, nowSchedule, zoneLookupOf } from './tripday.ts';
import { hourClass } from './weather-classes.ts';
import { isStale, weatherWindows } from './weather.ts';
import { gridOf, hoursTouching, onTheRide, pointNearKm, pointNearPosition, routeForecast, type GridPoint } from './weather-windows.ts';

const HOUR = 3_600_000;
const NEAREST = 3;
const validDate = (d: Date): boolean => Number.isFinite(d.getTime());

export const latestUsable = (f: Pick<StopFacts, 'positions'>): Position | null => latestPosition(f.positions.filter(usablePosition));

const stormAt = (g: GridPoint | null, t: Date): boolean => {
  const ms = t.getTime();
  return g !== null && Number.isFinite(ms) && hoursTouching(g.hours, ms - HOUR, ms + HOUR).some((h) => hourClass(h).thunder);
};

const stormWindowOnRide = (f: StopFacts, windows = weatherWindows(f)): boolean =>
  onTheRide(windows.filter((w) => w.cls === 'likely'), f.ride).some((w) => w.thunderKms.length > 0);

const held = (f: StopFacts): StoredForecast | null => {
  const forecast = f.forecast && routeForecast(f.forecast, f.trip.route);
  return forecast && gridOf(forecast).length > 0 ? forecast : null;
};

/** A thunderstorm hour within 1 hour of now at the nearest grid point, or a thunderstorm window on the day's ride. */
export function thunderNear(f: StopFacts, windows?: RainWindow[]): boolean {
  const forecast = held(f);
  if (!forecast) return false;
  const p = latestUsable(f);
  const g = p ? pointNearPosition(forecast, p) : pointNearKm(forecast, f.ride.startKm);
  return stormAt(g, f.now) || stormWindowOnRide(f, windows);
}

/** The chip's thunderstorm rule, as it would be at the ride's start at its departure. */
export function stormAroundStart(f: StopFacts, windows?: RainWindow[]): boolean {
  const forecast = held(f);
  return forecast !== null && (stormAt(pointNearKm(forecast, f.ride.startKm), f.ride.departure) || stormWindowOnRide(f, windows));
}

/** One line of the list. `cover` is null for what is listed and not counted. */
export type ShelterEntry = {
  spot: Spot; cover: Cover | null; item: AnswerItem; text: string; unworked: boolean;
};

const byReach = (list: Spot[], from: number): Spot[] =>
  [...list].sort((a, b) => reachKm(a, from) - reachKm(b, from) || finalOrder(a, b));

const withoutPasses = (list: Spot[], from: number): Spot[] => {
  const seen = new Set<unknown>();
  return byReach(list, from).filter((s) => {
    const key = s.place ?? s.roof;
    if (seen.has(key)) return false;
    seen.add(key);
    return true;
  });
};

function entryOf(spot: Spot, r: Cover | NotCover, f: StopFacts, arrival: Date, where: string, ahead: boolean, thunder: boolean, unworked: boolean): ShelterEntry {
  const covered = isCover(r);
  const roofy = thunder && covered && r.coverClass > 2;
  const cover = covered ? { ...r, lightning: roofy } : null;
  const tz = zoneOfSpot(spot, f);
  const parts = ahead ? [where, formatAbout(arrival, tz)] : [where];
  if (!covered) parts.push(r.notCover);
  if (roofy) parts.push(W.weatherNoLightningProtection);
  const detail = parts.join(' · ');
  const label = coverLine(spot, cover ?? r, f);
  const stamp = ahead && covered ? { km: spot.match.km, at: arrival } : { km: spot.match.km };
  const item: AnswerItem = { label, stamp, status: covered ? 'fine' : 'unknown', detail };
  return { spot, cover, item, text: `${label} ${detail}`, unworked };
}

/** The list, riding there at `at` from the ride's start: open buildings first when a storm is near, then the nearest covers. */
export function shelterEntries(f: StopFacts, at: Date, thunder: boolean): ShelterEntry[] {
  const schedule: Schedule = nowSchedule(f.ride, f.trip, at, { sun: f.sun, routeZones: f.routeZones });
  const hoursOf = hoursLookup(f);
  const spots = spotsOf(f);
  const { startKm, behindFromKm } = f.ride;

  // Only the handful of rows that reach the screen need local times, labels and map dates.
  type Candidate = { spot: Spot; result: Cover | NotCover; arrival: Date; ahead: boolean };
  const side = (list: Spot[], from: number, ahead: boolean, arrivalOf: (s: Spot) => Date) => {
    const covers: Candidate[] = [];
    const confirmed = new Set<unknown>();
    const rest = new Map<unknown, Candidate>();
    // On a loop the same building can be shut at the first pass and open later.
    // Count it once on this side, at the nearest pass that really qualifies.
    for (const spot of byReach(list, from)) {
      const key = spot.place ?? spot.roof;
      // In reach order another roof or outdoor shelter cannot replace a nearer
      // cover, supply an indoor storm refuge or appear among the marked places.
      if (covers.length >= NEAREST && (spot.roof || spot.place?.kind === 'shelter')) continue;
      if (confirmed.has(key)) continue;
      const arrival = arrivalOf(spot);
      const result = coverOfSpot(spot, arrival, null, hoursOf);
      if (isCover(result)) {
        confirmed.add(key);
        rest.delete(key);
        covers.push({ spot, result, arrival, ahead });
      } else if (result.listed && !rest.has(key)) rest.set(key, { spot, result, arrival, ahead });
    }
    return { covers, rest: [...rest.values()] };
  };

  const inside = spots.filter((s) => insideRadius(f.ride, s.match.km));
  const ahead = side(
    spots.filter((s) => s.match.km >= startKm && !insideRadius(f.ride, s.match.km)), startKm, true,
    (s) => schedule.atPlace(s.match),
  );
  const behind = side(
    spots.filter((s) => s.match.km < behindFromKm && !insideRadius(f.ride, s.match.km)), behindFromKm, false,
    (s) => schedule.behind(s.match),
  );

  const open = (e: Candidate): boolean => isCover(e.result) && e.result.coverClass <= 2;
  const firsts = thunder ? [ahead.covers.find(open), behind.covers.find(open)].flatMap((e) => (e ? [e] : [])) : [];
  const nearest = [...ahead.covers.slice(0, NEAREST), ...behind.covers.slice(0, NEAREST)].filter((e) => !firsts.includes(e));
  const marked = [...ahead.rest, ...behind.rest]
    .sort((a, b) => a.spot.match.km - b.spot.match.km || finalOrder(a.spot, b.spot))
    .slice(0, NEAREST);
  const near = withoutPasses(inside, startKm).flatMap((spot) => {
    const arrival = schedule.atPlace(spot.match);
    const r = coverOfSpot(spot, arrival, null, hoursOf);
    if (!isCover(r) && !r.listed) return [];
    const e = entryOf(spot, r, f, arrival, W.waterNearYou, false, thunder, hoursNotWorkedOut(spot, arrival, hoursOf));
    return [{ ...e, cover: null, item: { ...e.item, stamp: { km: spot.match.km }, status: 'unknown' as const } }];
  }).slice(0, NEAREST);
  const selected = [...firsts, ...nearest, ...marked].map(({ spot, result, arrival, ahead: forward }) => {
    const where = forward ? W.weatherStampAhead(showKm(spot.match.km - startKm)) : W.waterBack(showKm(behindFromKm - spot.match.km));
    return entryOf(spot, result, f, arrival, where, forward, thunder, hoursNotWorkedOut(spot, arrival, hoursOf));
  });
  return [...selected, ...near];
}

/** For one screen, the rain plan and the chip can ask for the very same list.
 * The chip may instead start at a newer position, and the ride may start later. */
export function sheltersForFix(f: StopFacts) {
  let last: { ride: StopFacts['ride']; ms: number; thunder: boolean; list: ShelterEntry[] } | undefined;
  return (ride: StopFacts['ride'], at: Date, thunder: boolean) => {
    const ms = at.getTime();
    if (last && last.ms === ms && last.thunder === thunder && last.ride.startKm === ride.startKm
      && last.ride.behindFromKm === ride.behindFromKm && last.ride.startOffRouteM === ride.startOffRouteM
      && last.ride.r === ride.r) return last.list;
    const list = shelterEntries({ ...f, ride }, at, thunder);
    last = { ride, ms, thunder, list };
    return list;
  };
}

/** The chip, riding there now. */
export function shelterChip(facts: StopFacts, thunder: boolean, lookup = sheltersForFix(facts)): Answer {
  const f: StopFacts = { ...facts, ride: chipRide(facts.ride, facts.trip, facts.positions) };
  const newest = newestMapDate(f);
  const date = shortMapDate(newest);
  const forecast = held(f);
  const basis = [W.waterBasisOsm, ...(date ? [W.stopMapDate(date)] : []), ...(forecast ? [W.weatherAttribution] : [])];
  const dataDates: Record<string, string> = {};
  if (newest !== null) dataDates['places'] = newest;
  if (forecast) dataDates['weather'] = forecast.fetchedAt.toISOString();
  const freshness = { dataDates, stale: forecast !== null && isStale(forecast, f.now) };

  if (!usableFlatKph(f.trip.flatKph) || !validDate(f.now) || !Number.isFinite(f.ride.startKm)) {
    return makeAnswer({ topic: 'help', status: 'unknown', title: W.shelterCantWorkOut, stamp: null, detail: '', items: [], basis, freshness });
  }
  const list = lookup(f.ride, f.now, thunder);
  const first = list.find((e) => e.cover !== null);
  const missing = missingFor(f, Math.min(f.ride.startKm, f.ride.behindFromKm), Math.max(f.ride.startKm, f.ride.behindFromKm), list.some((e) => e.unworked));
  const title = thunder ? W.shelterThunderTitle : first ? W.shelterNearest(showKm(first.spot.match.km)) : W.shelterNone;
  return makeAnswer({
    topic: 'help', status: thunder ? 'warning' : first ? 'fine' : 'unknown', title, stamp: first ? first.item.stamp : null,
    detail: [...(thunder ? [W.weatherNoLightningProtection] : []), ...fromNowNote(f.ride, f.now, zoneLookupOf(f.routeZones)(f.ride.startKm).timeZone)].join(' '), items: list.map((e) => e.item), basis, freshness, missing,
  });
}
