import { travel } from '../route/travel.ts';
import { formatHm, localIsoDate, roundedLeaveBy } from '../answers/time.ts';
import { bindingPlace, placeWord, routeZoneAt, zoneOfPass, type LeaveBy, type LeaveFacts } from '../engines/leaveby.ts';
import { pointAtRouteKm } from '../geo/project.ts';

type StopChange = {
  id: string; name: string | null; word: string; km: number; lat: number; lon: number;
  arrival: string; closes: string | null; gained: boolean; water: boolean; food: boolean;
};

export type TourCheck = {
  day: number;
  kind: 'food' | 'water' | 'daylight' | 'shorten';
  time?: string;
  sunset?: string;
  at?: ReturnType<typeof bindingPlace>;
  passed?: boolean;
  beforeDawn?: boolean;
  window?: boolean;
  partial: boolean;
  later?: {
    start: string; arrival: string; laterArrival: string; marginMinutes?: number;
    light?: 'margin' | 'sunset'; stops: StopChange[];
  };
};

/** Keep this day's pace, breaks and planned detours. Check the actual openings on both
 * rides: comparing only the latest departure would miss a lunch break or a later opening. */
function compareStart(f: LeaveFacts, lb: LeaveBy, zone: string, sunset: Date | null): NonNullable<TourCheck['later']> {
  const { departure, stopKm } = f.ride;
  const delayed = (at: Date) => new Date(at.getTime() + 45 * 60_000);
  const later = delayed(departure);
  const finishZone = routeZoneAt(f, stopKm);
  const schedule = lb.stops.reduce((s, stop) => s.through(stop), f.schedule);
  const arrival = schedule.atKm(stopKm);
  const laterArrival = delayed(arrival);
  const limit = lb.limits.find((l) => l.id === 'daylight')?.latest;
  const light = sunset && arrival < sunset && laterArrival >= sunset ? 'sunset'
    : limit && departure <= limit && later > limit ? 'margin' : undefined;
  const stops: StopChange[] = [];
  for (const c of lb.checks) {
    const gained = c.meets(later);
    if (gained === c.meets(departure)) continue;
    // Identify a stop that actually worked, not necessarily the one at the latest departure.
    c.meets(gained ? later : departure, undefined, (pass, reached, end) => {
      const { id } = pass.place;
      const km = pass.match.km;
      const same = stops.find((s) => s.id === id && s.km === km && s.gained === gained);
      if (same) {
        same.food = same.water = true;
        return;
      }
      const tz = zoneOfPass(pass, f);
      stops.push({
        lat: pass.place.lat, lon: pass.place.lon,
        id, gained, water: c.id === 'water', food: c.id !== 'water', km, word: placeWord(pass.place),
        name: pass.place.name?.trim() || null, arrival: formatHm(gained ? reached : delayed(reached), tz),
        closes: end === null ? null : formatHm(new Date(end), tz),
      });
    });
  }
  return {
    start: formatHm(later, zone), stops, light,
    arrival: formatHm(arrival, finishZone), laterArrival: formatHm(laterArrival, finishZone),
  };
}

/** Fold the strip's planned mornings into one finding. Only compare instants within a stage,
 * never clock readings from different days or zones. A tie keeps the earlier stage. */
export function tourCheck(now: Date) {
  let best: TourCheck | null = null;
  let margin = Infinity;
  let partial = false;
  let preview: (() => TourCheck['later']) | undefined;
  function consider(day: number, date: string, f: LeaveFacts, lb: LeaveBy | null) {
    const { ride, trip } = f;
    const zone = routeZoneAt(f, ride.startKm);
    if (date < localIsoDate(now, zone)) return;
    if (!lb || date !== ride.date || ride.noRide || ride.startKm !== (trip.route.stages[day - 1]?.startKm ?? 0)) {
      partial = true;
      return;
    }
    day = travel(trip).number(day);
    if (lb.dataNote || lb.setAside.length || lb.notCounted || !f.places.length || trip.route.ascentM === null) partial = true;
    const sun = (km: number) => {
      const p = pointAtRouteKm(trip.route, km);
      return f.sun(p.lat, p.lon, date);
    };
    const { sunset } = sun(ride.stopKm);
    const latest = lb.unrounded;
    if (!latest || !lb.binding) {
      // An unreadable sun or a polar day is not evidence that the route is too long.
      if (sunset && lb.limits.some((l) => l.id === 'daylight' && !l.latest)) {
        if (margin > -Infinity) best = { day, kind: 'shorten', partial };
        preview = undefined;
        margin = -Infinity;
      } else partial = true;
      return;
    }
    const shown = roundedLeaveBy(latest, zone);
    const left = latest.getTime() - Math.max(now.getTime(), ride.departure.getTime());
    if (left >= margin) return;
    const at = bindingPlace(f, ride, lb);
    if (lb.binding !== 'daylight' && !at) partial = true;
    const { dawn } = sun(ride.startKm);
    const window = lb.checks.some((c) => !c.meets(shown) || (left >= 0 && !c.meets(ride.departure)));
    // Measure against the exact instant behind the displayed limit, including
    // offset changes. No apparent spare time when a shop's break intervenes.
    const beforeDawn = !!dawn && shown < dawn;
    preview = ride.departure < now ? undefined : () => ({
      ...compareStart(f, lb, zone, sunset),
      marginMinutes: window || beforeDawn ? undefined : Math.floor((shown.getTime() - ride.departure.getTime()) / 60_000),
    });
    best = {
      day, kind: lb.binding, time: formatHm(shown, zone), at, passed: latest < now, beforeDawn, window, partial,
      ...(sunset ? { sunset: formatHm(sunset, routeZoneAt(f, ride.stopKm)) } : {}),
    };
    margin = left;
  }
  return { consider, result: () => best && { ...best, partial, later: preview?.() } };
}
