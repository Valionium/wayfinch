import type { Trip, TripStops } from '../types.ts';
import { MIN_DAY_KM, aroundEnds, plannedEnds, stagesEndingAt } from './day-stops.ts';
import { calendarOf, journeyOf, previewJourney, withJourney, type Journey, type JourneyDay } from './journey.ts';

export function newDay(days: readonly JourneyDay[]) {
  let n = 1;
  while (days.some(d => d.id === 'day-' + n)) n++;
  return 'day-' + n;
}

export function returnLater(j: Journey, id: string): Journey {
  const days = [...j.days];
  const { returnBy, ...last } = days.pop()!;
  days.push(last, { id, ride: false, returnBy: returnBy ?? 'train' });
  return { ...j, days };
}

/** Grow at the finish. Keep arrival, return, the final overnight stay and non-riding days. */
export function changeRides(j: Journey, count: number, nextId = newDay): Journey {
  const days = [...j.days];
  const old = calendarOf(j);
  let diff = count - days.filter(d => d.ride).length;
  if (!Number.isInteger(count) || count < 1 || days.length + diff > 31) throw new RangeError('rides');
  while (diff) {
    const i = days.map(d => d.ride).lastIndexOf(true);
    const { returnBy, night: lastNight, ...ride } = days[i]!;
    // The final stay moves to a different day id, so the usual same-id booking check cannot catch it.
    const night = lastNight?.status === 'booked' ? { ...lastNight, status: 'planned' as const,
      bookedFor: old.days.find(d => d.id === ride.id)?.date ?? undefined } : lastNight;
    if (diff > 0) {
      days[i] = ride;
      days.splice(i + 1, 0, { id: nextId(days), ride: true, returnBy, night });
      diff--;
    } else {
      days.splice(i, 1);
      const k = days.map(d => d.ride).lastIndexOf(true);
      days[k] = { ...days[k]!, returnBy, night };
      diff++;
    }
  }
  return { ...j, days };
}

/** Match a draft to real stage ends. A new date never silently acquires a confirmed reservation. */
export function prepareCalendar(source: Trip, draft: Journey, id: string) {
  const before = journeyOf(source);
  const old = calendarOf(before);
  const { route, flatKph } = source;
  const preview = previewJourney(route, before, draft, { flatKph, pace: source.pace ?? 'sporting' });
  const { calendar, review } = preview;
  const split = calendar.rides.length !== route.stages.length;
  if (split && source.stops?.fixedThrough) throw new RangeError('fixed');
  const even = plannedEnds(preview.stages);
  const around = aroundEnds(source.stops, route, even, !split);
  const basis = split ? around.basis : even;
  let stages = stagesEndingAt(route, basis, flatKph);
  let stops: TripStops = !split && source.stops ? source.stops : {
    routeId: route.id, basis, days: basis.map((km, i) => around.days[i] ??
      { by: 'auto', km, name: null, town: null, placeId: null }),
  };
  // A lodging suggestion alone never moves a boundary. Only an explicit
  // request may move it, without redistributing the rest of the route.
  const ends = [...basis];
  for (const d of calendar.rides) {
    if (d.endHere === undefined) continue;
    const i = d.stage! - 1, km = d.endHere;
    if (!d.night?.placeId || i < (stops.fixedThrough ?? 0) || i >= ends.length ||
      !(km > (ends[i - 1] ?? 0) + MIN_DAY_KM && km < (ends[i + 1] ?? route.lengthKm) - MIN_DAY_KM))
      throw new RangeError('nightStop');
    ends[i] = km;
    stops = { ...stops, days: [...stops.days] };
    stops.days[i] = { km, by: 'rider', name: d.night.name ?? null, town: null, placeId: d.night.placeId };
  }
  if (calendar.rides.some(d => d.endHere !== undefined)) stages = stagesEndingAt(route, ends, flatKph);
  for (const n of old.nights) {
    if (n.choice?.status === 'booked' && n.afterStage &&
      route.stages[n.afterStage - 1]?.endKm !== stages[n.afterStage - 1]?.endKm && !review.includes(n.dayId)) review.push(n.dayId);
  }
  const days = draft.days.map(d => {
    if (!d.night) return { ...d };
    const night = { ...d.night };
    const was = old.nights.find(n => n.dayId === d.id);
    if (was?.choice?.status === 'booked' && night.status === 'booked' && review.includes(d.id)) {
      night.status = 'planned';
      if (was.date) night.bookedFor = was.date;
    }
    if (split && !night.name && was?.choice?.placeId !== undefined && was.afterStage > 0 && was.afterStage < old.rides.length) {
      delete night.placeId;
      delete night.by;
    }
    return { ...d, night };
  });
  if (split) stops.days.forEach((s, i) => {
    if (s.by !== 'rider') return;
    const day = days[calendar.rides[i]!.number - 1]!;
    if (day.night?.name) return;
    day.night = { status: 'planned', ...day.night, by: 'rider', placeId: s.placeId };
  });
  const trip = withJourney({ ...source, route: { ...route, stages }, stops }, { ...draft, days }, source.journey?.id ?? id);
  return { trip, review, dropped: split ? around.dropped : [], previous: preview.previousLongestKm,
    longest: Math.max(...stages.map(s => s.endKm - s.startKm)), calendar };
}
