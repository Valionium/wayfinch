// A journey is an ordered draft. Only its first local date is stored. The night belongs to
// the day before it, even at the start or finish of the route. No store or clock is involved.
import { addDaysIso, goodDate } from '../answers/time.ts';
import type { Route, Stage, Trip } from '../types.ts';
import { journeyFields, validJourney } from './journey-record.ts';
import { MAX_RIDING_DAYS, planRidingStages, stagesEndingAt, type RidingPace } from './stages.ts';

type Transfer = 'train' | 'bus' | 'car' | 'ferry' | 'other';
export type NightChoice = {
  kind?: 'camping' | 'accommodation' | 'private' | 'in-transit';
  /** A rider can explicitly select no stop. An absent choice is still open. */
  placeId?: string | null;
  by?: 'auto' | 'rider';
  status?: 'suggested' | 'planned' | 'booked';
  /** Private snapshot. The contact stays available after an offline place update. */
  name?: string; note?: string; contact?: { phone?: string; website?: string };
  /** A reservation on another date still needs attention. */
  bookedFor?: string;
};
export type JourneyDay = {
  id: string;
  ride: boolean;
  arriveBy?: Transfer;
  returnBy?: Transfer;
  night?: NightChoice;
  /** Preview only. Saving materialises this boundary in stages and stops. */
  endHere?: number;
};
export type Journey = { startDate: string | null; days: readonly JourneyDay[] };
type Night = { dayId: string; date: string | null; afterStage: number; choice: NightChoice | undefined };
type Calendar = ReturnType<typeof calendarOf>;

function dateAt(start: string | null, offset: number): string | null {
  if (start === null) return null;
  if (!goodDate(start)) throw new RangeError('startDate');
  const date = addDaysIso(start, offset);
  if (!goodDate(date)) throw new RangeError('journeyDate');
  return date;
}

/** Start = afterStage 0. Rest days repeat the preceding location. The final day has no night. */
export function calendarOf(journey: Journey) {
  const count = journey.days.length;
  if (count < 1 || count > MAX_RIDING_DAYS) throw new RangeError('journeyDays');
  // Check endpoints once. All intermediate dates lie within the same four-digit range.
  dateAt(journey.startDate, count - 1);
  const ids = new Set<string>();
  const nights: Night[] = [];
  let stage = 0;
  const days = journey.days.map((day, i) => {
    if (!day.id.trim() || ids.has(day.id)) throw new RangeError('dayId');
    ids.add(day.id);
    const date = journey.startDate === null ? null : addDaysIso(journey.startDate, i);
    if (day.ride) stage++;
    if (i < count - 1) nights.push({ dayId: day.id, date, afterStage: stage, choice: day.night });
    else if (day.night !== undefined) throw new RangeError('finalNight');
    return { ...day, number: i + 1, date, stage: day.ride ? stage : null };
  });
  if (!stage) throw new RangeError('noRide');
  return { days, rides: days.filter(d => d.ride), nights };
}

/** Read the old format once. Derive stable ids here only, never renumber an edited journey. */
export function journeyOf({ departureDate, route, stops, journey }: Trip): Journey {
  if (journey?.days) {
    const { days } = journey;
    return { startDate: dateAt(departureDate, -days.findIndex(d => d.ride)), days };
  }
  const held = stops?.routeId === route.id && stops.days.length === route.stages.length - 1 ? stops.days : [];
  const days = route.stages.map((_, i): JourneyDay => {
    const day: JourneyDay = { id: 'stage-' + (i + 1), ride: true };
    const stop = held[i];
    if (stop && (stop.by === 'rider' || stop.placeId !== null)) {
      day.night = { placeId: stop.placeId, by: stop.by, status: stop.by === 'rider' ? 'planned' : 'suggested' };
    }
    return day;
  });
  return { startDate: departureDate, days };
}

/** Assign a new id once at the storage boundary. A subsequent edit keeps the trip's id. */
export function withJourney(trip: Trip, draft: Journey, id = trip.journey?.id): Trip {
  const first = calendarOf(draft).rides[0]!;
  const proposed = { ...trip, departureDate: first.date, journey: { ...trip.journey, id: id ?? '', days: draft.days } };
  if (!validJourney(proposed, trip.route.stages.length)) throw new RangeError('journey');
  return { ...proposed, ...journeyFields(proposed) };
}

/** Existing stage ends include hand-picked stops. Keep them on calendar-only edits, including a change of speed. */
export function planJourney(route: Route, journey: Journey, pace: RidingPace) {
  const calendar = calendarOf(journey);
  const ridingDays = calendar.rides.length;
  const stages = route.stages.length === ridingDays
    ? stagesEndingAt(route, route.stages.slice(0, -1).map(s => s.endKm), pace.flatKph)
    : planRidingStages(route, { ...pace, ridingDays });
  if (stages.length !== ridingDays || stages.some(s => !(s.endKm > s.startKm) || !Number.isFinite(s.ridingHours) || s.ridingHours <= 0))
    throw new RangeError('ridingStages');
  return { calendar, stages };
}

/** Return stable ids for choices needing review. Re-splitting can also turn a finish into an intermediate stop. */
export function changesFor(before: Journey, after: Journey): string[] {
  return reviewNights(calendarOf(before), calendarOf(after));
}

function reviewNights(old: Calendar, next: Calendar): string[] {
  const review: string[] = [];
  for (const { dayId, date, afterStage, choice } of old.nights) {
    if (!choice || (choice.status === 'suggested' && choice.by !== 'rider')) continue;
    const night = next.nights.find(n => n.dayId === dayId);
    const changedSplit = old.rides.length !== next.rides.length && afterStage > 0;
    const proposed = night?.choice;
    if (!night || date !== night.date || afterStage !== night.afterStage || changedSplit || !proposed ||
      choice.name !== proposed.name || choice.kind !== proposed.kind || choice.placeId !== proposed.placeId ||
      choice.by !== proposed.by || choice.status !== proposed.status) review.push(dayId);
  }
  return review;
}

const longest = (stages: Stage[]) => Math.max(...stages.map(s => s.endKm - s.startKm));

/** Compare a proposed edit without applying it. A replacement keeps its day id and the same start date. */
export function previewJourney(route: Route, before: Journey, after: Journey, pace: RidingPace) {
  const previous = planJourney(route, before, pace);
  const next = planJourney(route, after, pace);
  const end = (plan: typeof next) => plan.calendar.days.at(-1)!.date ?? plan.calendar.days.length;
  return { ...next, previousLongestKm: longest(previous.stages), longestKm: longest(next.stages),
    endChanged: end(previous) !== end(next), review: reviewNights(previous.calendar, next.calendar) };
}

function insert(journey: Journey, index: number, day: JourneyDay): Journey {
  const days = [...journey.days];
  days.splice(index, 0, day);
  const draft = { ...journey, days };
  calendarOf(draft);
  return draft;
}

/** Add the previous evening while keeping the first ride on its original date. */
export function arriveEarlier(journey: Journey, id: string, arriveBy: Transfer): Journey {
  const days = [...journey.days];
  if (days[0]?.arriveBy) {
    days[0] = { ...days[0] };
    delete days[0].arriveBy;
  }
  return insert({ days, startDate: dateAt(journey.startDate, -1) }, 0, { id, ride: false, arriveBy });
}

/** An extra night is its own suggestion. Never extend a booking. */
export function stayLonger(journey: Journey, afterId: string, id: string): Journey {
  const index = journey.days.findIndex(d => d.id === afterId);
  if (index < 0 || index === journey.days.length - 1) throw new RangeError('afterId');
  const previous = journey.days[index]!.night;
  const day: JourneyDay = { id, ride: false };
  if (previous && previous.kind !== 'in-transit') {
    day.night = { ...previous, status: 'suggested', by: 'auto' };
    delete day.night.bookedFor;
    delete day.night.note;
  }
  return insert(journey, index + 1, day);
}
