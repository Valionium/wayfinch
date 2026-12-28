import { overnightKit } from './stays.ts';
import { tripKitSummary } from '../packing/transfer.ts';
import { legacyPacking, travel } from './travel.ts';
import { instantAt } from '../answers/time.ts';
import type { BikeRecord } from '../bike/normalise.ts';
import type { BikeType } from '../bike/spec.ts';
import { clockMin } from '../engines/pace.ts';
import { zoneLookupOf } from '../engines/tripday.ts';
import { hourClass } from '../engines/weather-classes.ts';
import { gridOf, hourAt, routeForecast } from '../engines/weather-windows.ts';
import { isStale } from '../engines/weather.ts';
import type { LoadSummary, ScreenInputs, Trip } from '../types.ts';
import { sectionStops, supplyGaps, type SavedMap } from './trip-map.ts';

export type PackContext = Pick<ScreenInputs, 'trip' | 'now' | 'forecast' | 'routeZones'> &
  Partial<Pick<BikeRecord, 'tyres' | 'drive' | 'shifting'>> & {
    saved?: SavedMap; rates?: { water: number | null; food: number | null };
    ebike?: boolean; bikeType?: BikeType; bags?: LoadSummary | null; bikeId?: string | null;
    cook?: boolean; cold?: boolean;
  };

type Coverage = 'undated' | 'missing' | 'stale' | 'partial' | 'covered';
type Conditions = { status: Coverage; min: number | null; max: number | null; rain: boolean; wind: boolean;
  ridingMean?: number; wetChance?: number };

// Read only hours along the intended ride. A blank forecast never implies dry weather.
function conditions({ trip, now, forecast, routeZones }: PackContext): Conditions {
  const { departureDate, route, startTime } = trip;
  const out: Conditions = { status: 'missing', min: null, max: null, rain: false, wind: false };
  if (!departureDate) return { ...out, status: 'undated' };
  if (!forecast || !routeZones.length) return out;
  if (isStale(forecast, now)) return { ...out, status: 'stale' };
  const grid = gridOf(routeForecast(forecast, route));
  const zone = zoneLookupOf(routeZones);
  const c = travel(trip);
  let partial = false;
  let degrees = 0, samples = 0;
  for (const stage of route.stages) {
    const { startKm, endKm } = stage;
    const date = c.date(c.index(stage.day))!;
    const start = instantAt(date, startTime, zone(startKm).timeZone).getTime();
    const points = grid.filter((p) => p.km >= startKm && p.km <= endKm);
    const expected = route.sampleGrid.filter((km) => km >= startKm && km <= endKm);
    if (!points.length || expected.some((km) => !points.some((p) => Math.abs(km - p.km) < 0.001))) partial = true;
    for (const p of points) {
      const t = start + clockMin(route, startKm, p.km, trip.flatKph) * 60_000;
      const h = hourAt(p.hours, new Date(t));
      if (!h || !Number.isFinite(h.t) || t < now.getTime()) { partial = true; continue; }
      out.min = Math.min(out.min ?? h.t, h.t);
      out.max = Math.max(out.max ?? h.t, h.t);
      degrees += h.t;
      samples++;
      if (typeof h.pp === 'number' && h.pp >= 0 && h.pp <= 100) out.wetChance = Math.max(out.wetChance ?? 0, h.pp);
      const rain = hourClass(h);
      if (!rain.known || !Number.isFinite(h.windMs) || !Number.isFinite(h.gustMs)) partial = true;
      if (rain.cls !== 'unlikely' || h.mm > 0 || rain.showers || rain.thunder || h.code >= 51) out.rain = true;
      if (h.windMs >= 6 || h.gustMs >= 10) out.wind = true;
    }
  }
  if (out.min !== null) out.status = partial ? 'partial' : 'covered';
  if (samples) out.ridingMean = degrees / samples;
  return out;
}

function dailySupplies({ trip, saved, rates }: PackContext) {
  const { route } = trip;
  // GPX names and overnight choices are never evidence of a refill or shop.
  const stops = saved ? sectionStops({ route: { ...route, gpxStops: [] } }, 0, route.lengthKm, saved).stops : [];
  const c = travel(trip);
  return route.stages.map((s) => {
    const { gaps } = supplyGaps(route, stops, s.startKm, s.endKm, saved);
    const total = (rate?: number | null) => {
      const n = rate == null ? NaN : rate * s.ridingHours;
      return Number.isFinite(n) && n >= 0 ? n : null;
    };
    return {
      day: c.number(s.day), food: total(rates?.food), water: total(rates?.water),
      foodGap: gaps ? gaps.food.to - gaps.food.from : null,
      waterGap: gaps ? gaps.water.to - gaps.water.from : null,
    };
  });
}

// Stable IDs keep a rider's edits independent of language and refreshed suggestions.
export const groups = ['essentials', 'clothes', 'bike', 'night', 'personal'] as const;
export type PackGroup = typeof groups[number];
export type PackItem = { group: PackGroup; id: string; count?: number };

function matchingBags(trip: Trip, bags: PackContext['bags'], bikeId: string | null) {
  if (bags && !('empty' in bags)) {
    if (bags.packing) return tripKitSummary(trip, bags, bikeId);
    if (bags.routeHash && bags.routeHash !== trip.route.hash) return null;
  }
  if (!legacyPacking(trip) || !bags || 'empty' in bags || bags.bikeId !== bikeId || bags.nights !== trip.route.stages.length - 1) return null;
  if (bags.departureDate && bags.departureDate !== trip.departureDate) return null;
  if (!bags.departureDate && trip.departureDate && bags.month && bags.month !== Number(trip.departureDate.slice(5, 7))) return null;
  return bags;
}

export function packingList(ctx: PackContext) {
  const { trip } = ctx;
  const { count: days } = travel(trip);
  const { camp, booking } = overnightKit(trip);
  const weather = conditions(ctx);
  const bags = matchingBags(trip, ctx.bags, ctx.bikeId ?? null);
  const stages = dailySupplies(ctx);
  const items: PackItem[] = [];
  const add = (group: PackGroup, id: string, count?: number) => items.push({ group, id, count });
  for (const id of ['helmet', 'phone', 'wallet', 'water', 'food', 'lights', 'lock', 'firstAid']) add('essentials', id);
  if (bags?.kit.waterFilter) add('essentials', 'filter');
  if (bags?.water.extraL) add('essentials', 'reservoir');
  if (days > 1 || trip.route.stages.some((s) => s.ridingHours >= 5)) add('essentials', 'power');
  if (ctx.ebike) add('essentials', 'charger');
  if (weather.rain || weather.status !== 'covered') add('clothes', 'rain');
  if (weather.min === null ? ctx.cold : weather.min <= (ctx.cold ? 18 : 12)) add('clothes', 'warm');
  if (weather.wind) add('clothes', 'wind');
  if (weather.max !== null && weather.max >= 25) add('clothes', 'sun');
  if (days > 1) {
    add('clothes', 'socks', Math.min(3, days - 1));
    add('clothes', 'change');
  }
  for (const id of ['pump', 'tube', 'tools']) add('bike', id);
  if (ctx.tyres === 'tubeless') add('bike', 'plugs');
  if (ctx.drive === 'derailleur' || ctx.drive === 'chain-hub') add('bike', 'link');
  if (ctx.shifting === 'electronic') add('bike', 'shift');
  if (ctx.bikeType === 'mtb' || ctx.bikeType === 'fat') add('bike', 'boot');
  if (days > 1) {
    add('night', 'wash');
    if (camp) {
      add('night', 'tent');
      add('night', 'sleep');
      add('night', 'mat');
    }
    if (ctx.cook) add('night', 'stove');
    if (booking) add('night', 'booking');
  }
  return { days, weather, bags, stages, items };
}
