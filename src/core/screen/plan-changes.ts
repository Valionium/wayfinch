import { localIsoDate, wallClock } from '../answers/time.ts';
import { savedCovers } from '../engines/covers.ts';
import { hoursIndex, isFoodShop, routeZoneAt } from '../engines/leaveby.ts';
import type { Schedule } from '../engines/pace.ts';
import { isStale } from '../engines/weather.ts';
import { onTheRide } from '../engines/weather-windows.ts';
import { stateAt } from '../hours/check.ts';
import { dayStopOf } from '../route/day-stops.ts';
import { travel } from '../route/travel.ts';
import type { ScreenInputs } from '../types.ts';
import type { ScreenParts } from './screen.ts';

// Only these facts are persisted. No place names, private notes, tracks or weather grids.
export type PlannedDay = {
  day: number; date: string; end: number; arrival: number; wet: number; booking: boolean;
  bed?: string | null; shop?: { id: string; km: number };
};
export type Review = { inputs: ScreenInputs; days: PlannedDay[]; schedules: Schedule[] };
export type Change = {
  kind: 'storm' | 'rain' | 'possible' | 'booking' | 'later' | 'earlier' | 'shop' | 'end' | 'date' | 'count';
  day: number; value?: number;
};

// Use the very same mornings as the height profile, including non-riding calendar days.
export function observe(review: Review, index: number, parts: ScreenParts) {
  const { inputs: i, days, schedules } = review;
  const { trip } = i;
  const c = travel(trip);
  const day = c.number(index + 1);
  const date = c.date(day - 1);
  const stage = trip.route.stages[index];
  const { ride } = parts.stop;
  if (!stage || !date || ride.date !== date || stage.startKm !== ride.startKm || stage.endKm !== ride.stopKm) return;
  const end = stage.endKm;
  const at = parts.schedule.atKm(end);
  if (!Number.isFinite(at.getTime())) return;
  const zone = routeZoneAt(i, end);
  const time = wallClock(at, zone);
  // Local arrival relative to the stage's date, even across midnight or a change of UTC offset.
  const arrival = (Date.parse(localIsoDate(at, zone)) - Date.parse(date)) / 60000 + time.hour * 60 + time.minute;
  const night = trip.journey?.days?.[day - 1]?.night;
  const bed = trip.journey?.days ? night?.placeId : dayStopOf(trip, index)?.placeId;
  const booking = !!night?.bookedFor && night.bookedFor !== date;
  const hours = hoursIndex(i);
  const ideas = parts.ideas;
  const stop = ideas && [ideas.title, ...ideas.timeline, ideas.nearestOpen].find(s =>
    s?.placeId && s.km !== null && s.km <= end && s.arrival && stateAt(hours(s.placeId), s.arrival).state === 'open'
    && i.places.some(p => p.id === s.placeId && isFoodShop(p)));
  const shop = stop ? { id: stop.placeId!, km: stop.km! } : undefined;
  let wet = 0;
  // The screen clock is simulated. Freshness is measured at the actual time of the review.
  if (i.forecast && !isStale(i.forecast, i.now)) {
    for (const w of onTheRide(parts.windows, ride))
      wet = Math.max(wet, w.thunderKms.some(km => km <= end) ? 3 : w.cls === 'likely' ? 2 : 1);
  }
  days.push({ day, date, end, arrival, wet, bed, booking, shop });
  schedules.push(parts.schedule);
}

export function differences({ days, inputs, schedules }: Review, before: PlannedDay[]): Change[] {
  const warnings: Change[] = [], changes: Change[] = [];
  let dated = false, upcoming = false;
  days.forEach((current, k) => {
    const { day, date, end, wet, booking } = current;
    const schedule = schedules[k]!;
    if (schedule.atKm(end) < inputs.now) return;
    upcoming = true;
    const old = before[k];
    if (booking && (!old?.booking || date !== old.date)) warnings.push({ kind: 'booking', day });
    if (wet > (old?.wet ?? 0)) warnings.push({ kind: wet === 3 ? 'storm' : wet === 2 ? 'rain' : 'possible', day });
    if (!old) return;
    const shop = old.shop;
    if (shop && shop.km >= schedule.startKm && shop.km <= end && savedCovers(inputs, shop.km, shop.km)
      && inputs.places.some(p => p.id === shop.id && isFoodShop(p))) {
      // Recheck the former pass, even when the new plan now recommends a different shop.
      const m = inputs.matches.find(x => x.placeId === shop.id && x.km === shop.km);
      if (m && stateAt(hoursIndex(inputs)(shop.id), schedule.atPlace(m)).state === 'closed')
        warnings.push({ kind: 'shop', day, value: shop.km });
    }
    if (!dated && date !== old.date) {
      changes.push({ kind: 'date', day });
      dated = true;
    }
    const delta = current.arrival - old.arrival;
    if (current.bed !== old.bed || Math.abs(end - old.end) >= 0.05) changes.push({ kind: 'end', day, value: end });
    else if (Math.abs(delta) >= 5) changes.push({ kind: delta > 0 ? 'later' : 'earlier', day, value: Math.abs(delta) });
  });
  if (upcoming && days.length !== before.length)
    changes.push({ kind: 'count', day: days[0]!.day, value: days.length });
  return [...warnings, ...changes];
}
