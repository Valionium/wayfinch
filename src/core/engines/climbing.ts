// The Climbing card (spec section 6.7): climbing left to the day's stop and to the end, and the next climb with the time at
// its top. Heights come from the one effort profile that also splits the stages, so a stage's climbing and the climbing
// left on it are one figure. Unknown heights read unknown, never 0 m, and the card is never a warning.
import { formatAbout, makeAnswer } from '../answers/index.ts';
import { wallClock } from '../answers/time.ts';
import { shownAscentM } from '../route/effort.ts';
import type { Answer, Climb, DayRide, Route, ZoneSpan } from '../types.ts';
import { showKm, W } from '../wording/en.ts';
import { fillText } from '../wording/template.ts';
import { routeZoneAt } from './leaveby.ts';
import { climbingBetween, type Schedule } from './pace.ts';
import { weekdayOf } from './weather-windows.ts';

export type ClimbingFacts = { route: Route; ride: DayRide; schedule: Schedule; climbs: Climb[]; routeZones: ZoneSpan[] };
type NextClimb = { start: string; length: string; gain: string; average: string; steepest: string; at: Date | null; tz: string; later: boolean };
export type ClimbingReadout = { atEnd: boolean; toStop: string; stopKm: string; toEnd: string; next: NextClimb | null };

const validClimb = (c: Climb): boolean =>
  [c.startKm, c.topKm, c.gainM, c.avgGradePct, c.steepest500mPct].every((v) => Number.isFinite(v)) && c.topKm > c.startKm;

const shortDay = (t: Date, tz: string): string => {
  const w = wallClock(t, tz);
  return W.timeShortDay(weekdayOf(t, tz), w.day, W.timeMonth(w.month - 1));
};

export function climbingAnswer(f: ClimbingFacts, onReadout?: (readout: ClimbingReadout) => void): Answer {
  const freshness = { dataDates: {}, stale: false };
  const between = climbingBetween(f.route);
  if (!between) {
    return makeAnswer({
      topic: 'climbing', status: 'unknown', title: W.climbUnknown, stamp: null, detail: '', items: [],
      basis: [W.climbBasisNoHeights], freshness, missing: ['heights'],
    });
  }
  const { startKm, stopKm } = f.ride;
  const lengthKm = f.route.lengthKm;
  if (!Number.isFinite(startKm) || !Number.isFinite(stopKm) || !Number.isFinite(lengthKm)) {
    return makeAnswer({ topic: 'climbing', status: 'unknown', title: W.climbCantWorkOut, stamp: null, detail: '', items: [], basis: [W.climbBasis], freshness });
  }

  const toEnd = String(shownAscentM(between(startKm, lengthKm)));
  const toStop = String(shownAscentM(between(startKm, stopKm)));
  const atEnd = stopKm >= lengthKm;
  const km = showKm(stopKm);
  const title = atEnd ? fillText(W.climbLeftToEnd, toEnd) : fillText(W.climbLeft, toStop, km, toEnd);

  // The first climb whose top lies ahead; a climb the rider is on still counts.
  const next = f.climbs.filter(validClimb).sort((a, b) => a.startKm - b.startKm).find((c) => c.topKm > startKm);
  const items = [];
  let nextLabel: NextClimb | null = null;
  if (next) {
    const arrival = f.schedule.atKm(next.topKm);
    const timed = Number.isFinite(arrival.getTime());
    const tz = routeZoneAt(f, next.topKm);
    const later = timed && f.schedule.rideOf(next.topKm).date !== f.ride.date;
    const top = timed ? [fillText(W.climbTop, later ? `${shortDay(arrival, tz)}, ${formatAbout(arrival, tz)}` : formatAbout(arrival, tz))] : [];
    const start = showKm(next.startKm), length = showKm(next.topKm - next.startKm), gain = String(shownAscentM(next.gainM));
    const average = next.avgGradePct.toFixed(1), steepest = next.steepest500mPct.toFixed(1);
    const detail = [fillText(W.climbNextDetail, length, gain, average, steepest), ...top].join(' · ');
    nextLabel = { start, length, gain, average, steepest, at: timed ? arrival : null, tz, later };
    items.push({ label: fillText(W.climbNext, start), stamp: timed ? { km: next.topKm, at: arrival } : { km: next.topKm }, status: 'fine' as const, detail });
  }
  onReadout?.({ atEnd, toStop, stopKm: km, toEnd, next: nextLabel });
  return makeAnswer({
    topic: 'climbing', status: 'fine', title, stamp: { km: Math.min(stopKm, lengthKm) }, detail: next ? '' : W.climbNone, items,
    basis: [W.climbBasis], freshness,
  });
}
