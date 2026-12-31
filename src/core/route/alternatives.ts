import { startOn, travel } from './travel.ts';
import { formatHm, instantAt, localIsoDate } from '../answers/time.ts';
import { coverOfSpot, hoursLookup, isCover, savedCovers, spotsOf, type StopFacts } from '../engines/covers.ts';
import { usableFlatKph } from '../engines/pace.ts';
import { rainPlans } from '../engines/rain-plans.ts';
import { nightOf } from '../engines/sleep.ts';
import { scheduleFor, zoneLookupOf } from '../engines/tripday.ts';
import { seasonalWindow } from '../engines/water.ts';
import { isStale, weatherStatus, weatherWindows } from '../engines/weather.ts';
import { hourAt, ridePoints, routeForecast } from '../engines/weather-windows.ts';
import { stateAt } from '../hours/check.ts';
import type { DayRide, RouteMatch } from '../types.ts';
import { dayStopOf } from './day-stops.ts';
import type { MapStop } from './trip-map.ts';

type Facts = Omit<StopFacts, 'positions' | 'ride' | 'schedule'>;
export const groups = ['shelter', 'train', 'bed', 'bike', 'water'] as const;
export type Group = typeof groups[number];
type Option = MapStop & { label: string };
type Weather = 'missing' | 'undated' | 'stale' | 'past' | 'thunder' | 'rain' | 'possible' | 'gusts' | 'partial' | 'quiet';

// A stage preview starts at the planned time, never at the rider's last position.
export function plannedRide(input: Facts, index: number) {
  const { trip, now } = input;
  const { route, departureDate } = trip;
  const stage = route.stages[index];
  if (!stage) return null;
  const { startKm, endKm } = stage;
  const zone = zoneLookupOf(input.routeZones);
  const tz = zone(startKm).timeZone;
  const c = travel(trip);
  const date = c.date(c.index(index + 1)) ?? localIsoDate(now, tz);
  const departure = instantAt(date, startOn(trip, date), tz);
  const ride: DayRide = {
    date, departure, startKm, stopKm: endKm, tonightKm: endKm, tomorrowKm: c.at(c.index(index + 1) + 1) ? route.stages[index + 1]?.endKm ?? null : null,
    phase: 'before-ride', r: 1, startOffRouteM: 0, behindFromKm: startKm, dayStartKm: startKm, nightKm: null,
    routeEndReachedOn: null, noRide: false, note: null, keepDayStart: null,
  };
  const schedule = scheduleFor(ride, trip, input);
  const timed = departureDate && usableFlatKph(trip.flatKph) && Number.isFinite(departure.getTime());
  function clock(km: number) {
    const time = schedule.atKm(km);
    const tz = zone(km).timeZone;
    const local = localIsoDate(time, tz);
    return (local === date ? '' : local + ' ') + formatHm(time, tz);
  }
  return { ride, schedule, timed, c, zone, date, startKm, endKm, clock };
}

function stageWeather(input: Facts, index: number, planDay: NonNullable<ReturnType<typeof plannedRide>>) {
  const { trip, now, forecast } = input;
  const { route, departureDate } = trip;
  const { ride, schedule, timed, c, endKm } = planDay;
  const f = { ...input, positions: [], ride, schedule, position: null, baseline: null };
  const past = timed && schedule.atKm(endKm) < now;
  const usable = timed && !past;
  let weather: Weather = !departureDate ? 'undated' : past ? 'past' : forecast && isStale(forecast, now) ? 'stale' : 'missing';
  let nightStorm = false;
  const fresh = usable && weather === 'missing' && forecast && routeForecast(forecast, route);
  // Storms in the hour either side still count when the exact arrival hour is unavailable.
  const windows = fresh ? weatherWindows(f).filter((w) => w.fromKm <= endKm) : [];
  const event = windows.find((w) => w.thunderKms.length) ?? windows.find((w) => w.cls === 'likely') ?? windows[0];
  if (fresh) {
    const { reasons, status } = weatherStatus(f, windows);
    nightStorm = c.number(index + 1) < c.count && reasons.some((r) => r.kind === 'night-thunder');
    if (event) weather = event.thunderKms.length ? 'thunder' : event.cls === 'likely' ? 'rain' : 'possible';
    else if (reasons.some((r) => r.kind === 'gusts')) weather = 'gusts';
    else if (ridePoints(fresh, schedule).some((p) => p.km <= endKm && hourAt(p.g.hours, p.t))) {
      weather = status === 'fine' ? 'quiet' : 'partial';
    }
  }
  return { f, usable, weather, event, windows, nightStorm };
}

// Invert the actual stage schedule in elapsed minutes. Wall time may jump
// at a zone boundary. A route may also have an uneven climbing profile.
export function timeline(input: Facts, index: number) {
  const day = plannedRide(input, index);
  if (!day?.timed) return null;
  const { startKm, endKm, schedule, clock, date } = day;
  const elapsed = (km: number) => (+schedule.atKm(km) - +schedule.departure) / 60000;
  const minutes = elapsed(endKm);
  if (!(minutes > 0) || !Number.isFinite(minutes)) return null;
  function at(minute: number) {
    if (minute <= 0) return startKm;
    if (minute >= minutes) return endKm;
    let lo = startKm, hi = endKm;
    for (let i = 0; i < 32; i++) {
      const km = (lo + hi) / 2;
      if (elapsed(km) < minute) lo = km;
      else hi = km;
    }
    return hi;
  }
  const { weather, windows } = stageWeather(input, index, day);
  return { date, at, clock, elapsed, minutes, windows, weather };
}

export function alternatives(input: Facts, index: number) {
  const planDay = plannedRide(input, index);
  if (!planDay) return null;
  const { trip, now } = input;
  const { schedule, zone, date, startKm, endKm } = planDay;
  const { f, usable, weather, event, nightStorm } = stageWeather(input, index, planDay);
  const hours = hoursLookup(f);
  const byId = new Map(input.places.map((p) => [p.id, p]));
  const options: Record<Group, Option[]> = { shelter: [], train: [], bike: [], water: [], bed: [] };
  const add = (group: Group, m: Pick<RouteMatch, 'km' | 'offRouteM'>, point: { lat: number; lon: number; name?: string | null }, label: string) => {
    const { lat, lon } = point;
    if (!(m.km >= startKm && m.km <= endKm && m.offRouteM >= 0 && Number.isFinite(m.offRouteM)
      && Math.abs(lat) <= 90 && Math.abs(lon) <= 180)) return;
    options[group].push({ kind: 'alternative', km: m.km, offM: m.offRouteM, lat, lon, name: point.name ?? null, label });
  };
  const planned = dayStopOf(trip, index)?.placeId;
  for (const m of input.matches) {
    if (m.km < startKm || m.km > endKm) continue;
    const p = byId.get(m.placeId);
    if (!p || ['private', 'no'].includes(p.tags['access'] ?? '')) continue;
    const kind = p.kind;
    if (kind === 'station') { add('train', m, p, 'Train station'); continue; }
    if (kind === 'lodging' || kind === 'hut') {
      if (p.id !== planned && (!usable || nightOf(p, hours(p.id), date, zone(m.km).timeZone).state !== 'closed')) add('bed', m, p, 'Indoor lodging');
      continue;
    }
    if (kind !== 'repair_station' && kind !== 'bike_shop' && kind !== 'water') continue;
    if (usable && stateAt(hours(p.id), schedule.atPlace(m)).state === 'closed') continue;
    if (kind === 'water') {
      const season = seasonalWindow(p.seasonal);
      if (p.waterClass === 'A' && !(usable && season && season !== 'year-round' && !season.months.has(Number(date.slice(5, 7))))) add('water', m, p, 'Water stop');
    } else if (kind === 'repair_station') add('bike', m, p, 'Repair stand');
    else if (p.tags['service:bicycle:repair'] !== 'no') add('bike', m, p, 'Bike shop');
  }
  let hazardKm: number | null = null;
  // Reuse En route's time band and opening-hour rules. Do not send anyone on
  // towards a storm at the start, or label a later stop as pre-storm cover.
  const plan = event && rainPlans([event], f)[0];
  if (plan) {
    hazardKm = plan.window.thunderKms[0] ?? plan.m;
    const covers = weather === 'thunder' ? plan.covers : plan.listInstead ?? plan.covers;
    for (const c of covers) {
      if ((weather === 'thunder' || nightStorm) && c.coverClass > 2) continue;
      const place = c.roof ?? byId.get(c.placeId!);
      if (place) add('shelter', c, place, c.coverClass <= 2 ? 'Indoor stop' : 'Rain cover only');
    }
  } else {
    for (const s of spotsOf(f)) {
      if (s.match.km < startKm || s.match.km > endKm) continue;
      const c = coverOfSpot(s, usable ? schedule.atPlace(s.match) : now, null, usable ? hours : () => undefined);
      if (isCover(c) && (!nightStorm || c.coverClass <= 2)) add('shelter', c, (s.roof ?? s.place)!, c.coverClass <= 2 ? 'Indoor stop' : 'Rain cover only');
    }
  }
  for (const group of groups) if (group !== 'shelter' || !plan) options[group].sort((a, b) => a.km - b.km || a.offM - b.offM);
  return { options, weather, hazardKm, nightStorm, complete: savedCovers(input, startKm, endKm) };
}
