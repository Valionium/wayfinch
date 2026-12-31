// Evidence for Trip, from one read-only snapshot. A report of a successful download can outlive its data.
import { addDaysIso, instantAt, isKnownZone, localIsoDate } from '../core/answers/time.ts';
import { savedCovers } from '../core/engines/covers.ts';
import { kitchenHoursId } from '../core/hours/check.ts';
import { ALL_KINDS } from '../core/places/types.ts';
import { placeGaps } from '../core/places/tiles.ts';
import { dayStopOf } from '../core/route/saved-stop.ts';
import { travel } from '../core/route/travel.ts';
import type { Place, PlaceHours, RouteMatch, StoredForecast, Trip } from '../core/types.ts';
import { forecastWindow, readableHours } from './offline-records.ts';
import { validChecklist } from './packing-list.ts';
import { goodInstant as date, usableSavedKm } from './rules.ts';

const finite = Number.isFinite;

type Records = { places: Place[]; matches: RouteMatch[]; hours: PlaceHours[]; forecast?: StoredForecast; list: unknown; ranges: unknown };

export function checkOffline(trip: Trip, now: Date, zone: string, records: Records) {
  const { route } = trip;
  const { places, matches, hours, forecast, ranges, list } = records;
  const today = localIsoDate(now, zone);
  const plan = travel(trip);
  const first = plan.start && plan.start > today ? plan.start : today;
  const after = addDaysIso(plan.end && plan.end >= first ? plan.end : first, plan.start ? 1 : plan.count);
  const savedKm = usableSavedKm(ranges).filter(s => s.fromKm <= s.toKm && s.toKm >= 0 && s.fromKm <= route.lengthKm);
  const kept = new Map<string, Place>();
  for (const p of places) {
    if (typeof p?.id === 'string' && p.id && ALL_KINDS.includes(p.kind) && finite(p.lat) && finite(p.lon)
      && Math.abs(p.lat) <= 90 && Math.abs(p.lon) <= 180 && p.tags && typeof p.tags === 'object'
      && typeof p.timeZone === 'string' && isKnownZone(p.timeZone)) kept.set(p.id, p);
  }
  // One place can be passed several times. Settlements and shelters can also be saved without a pass.
  const ids = new Set<string>();
  let matched = true;
  for (const m of matches) {
    if (kept.has(m?.placeId) && finite(m.km) && m.km >= 0 && m.km <= route.lengthKm && finite(m.offRouteM) && m.offRouteM >= 0) ids.add(m.placeId);
    else matched = false;
  }
  const readable = ids.size > 0 && kept.size === places.length && matched
    && places.every(p => ids.has(p.id) || p.kind === 'settlement' || p.kind === 'shelter');
  const whole = readable && savedCovers({ savedKm }, 0, route.lengthKm);
  const byId = new Map(hours.map(h => [h?.placeId, h]));
  const windows = new Map<string, [Date, Date]>();
  let expected = 0, found = 0;
  for (const id of ids) {
    const p = kept.get(id)!;
    if (p.kind === 'settlement') continue;
    const tz = p.timeZone;
    if (!windows.has(tz)) windows.set(tz, [instantAt(first, '00:00', tz), instantAt(after, '00:00', tz)]);
    const [from, until] = windows.get(tz)!;
    for (const key of p.stop?.kitchenHours ? [id, kitchenHoursId(id)] : [id]) {
      expected++;
      const h = byId.get(key);
      if (h && readableHours(h) && h.windowStart <= from && h.windowEnd >= until) found++;
    }
  }

  let stays = 0, booked = 0, review = false;
  for (let i = 0; i < plan.count - 1; i++) {
    const n = trip.journey?.days?.[i]?.night;
    const place = trip.journey?.days ? n?.placeId : trip.stops?.basis && dayStopOf(trip, i)?.placeId;
    const available = !!(n?.name?.trim() || n?.note?.trim() || n?.contact?.phone || n?.contact?.website || place && kept.has(place));
    if (available) stays++;
    if (place && !available) review = true;
    if (n?.status === 'booked') {
      booked++;
      if (!available || !n.bookedFor || n.bookedFor !== plan.date(i)) review = true;
    }
  }

  const { forecastTo, weatherOK } = forecastWindow(forecast, route, now);
  const offline = {
    stages: route.stages.map(({ day, startKm, endKm }) => ({
      day, gaps: placeGaps(readable ? savedKm : [], startKm, endKm),
    })),
    heights: route.points.every(p => p.ele !== null), someHeights: route.points.some(p => p.ele !== null),
    coverage: whole ? 'whole' : places.length || savedKm.length ? 'partial' : 'none', onRoute: ids.size,
    hasHours: expected > 0 && found === expected, expected, found,
    nights: plan.count - 1, stays, booked, review,
    list: list === undefined ? 'standard' : validChecklist(list) ? 'saved' : 'invalid',
    weatherOK, damaged: forecast !== undefined && !forecastTo,
    short: !!(forecastTo && plan.end && forecastTo < instantAt(after, '00:00', zone)),
  } as const;
  return {
    // The download history counts every saved record, including towns and shelters without a route match.
    offline, places: places.length, forecastTo,
    forecastFetchedAt: date(forecast?.fetchedAt) ? forecast.fetchedAt : null,
    nothingSaved: !places.length && forecast === undefined && !savedKm.length,
  };
}

export type OfflineCheck = ReturnType<typeof checkOffline>['offline'];
