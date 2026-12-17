import { formatHm, localIsoDate, roundedLeaveBy } from '../answers/time.ts';
import { bindingPlace, routeZoneAt, type LeaveBy, type LeaveFacts } from '../engines/leaveby.ts';
import { pointAtRouteKm } from '../geo/project.ts';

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
};

/** Fold the strip's planned mornings into one finding. Only compare instants within a stage,
 * never clock readings from different days or zones. A tie keeps the earlier stage. */
export function tourCheck(now: Date) {
  let best: TourCheck | null = null;
  let margin = Infinity;
  let partial = false;
  function consider(day: number, date: string, f: LeaveFacts, lb: LeaveBy | null) {
    const { ride, trip } = f;
    const zone = routeZoneAt(f, ride.startKm);
    if (date < localIsoDate(now, zone)) return;
    if (!lb || date !== ride.date || ride.noRide || ride.startKm !== (trip.route.stages[day - 1]?.startKm ?? 0)) {
      partial = true;
      return;
    }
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
        margin = -Infinity;
      } else partial = true;
      return;
    }
    const shown = roundedLeaveBy(latest, zone);
    const left = latest.getTime() - Math.max(now.getTime(), ride.departure.getTime());
    if (left >= margin) return;
    const at = bindingPlace(f, ride, lb);
    const { dawn } = sun(ride.startKm);
    const window = lb.checks.some((c) => !c.meets(shown) || (left >= 0 && !c.meets(ride.departure)));
    best = {
      day, kind: lb.binding, time: formatHm(shown, zone), at, passed: latest < now, beforeDawn: !!dawn && shown < dawn, window, partial,
      ...(sunset ? { sunset: formatHm(sunset, routeZoneAt(f, ride.stopKm)) } : {}),
    };
    margin = left;
  }
  return { consider, result: () => best && { ...best, partial } };
}
