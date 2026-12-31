import { formatHm, formatNearestHm, localIsoDate } from '../answers/time.ts';
import { foodStops } from '../engines/food.ts';
import { routeZoneAt } from '../engines/leaveby.ts';
import type { ScreenParts } from './screen.ts';

// One snapshot from En route. The next water source and open shop are
// distances along the route, not a detour or a claim about live availability.
export function computer({ stop, food, schedule, targets, climbReadout }: ScreenParts) {
  const { ride, trip, now } = stop;
  const { startKm, stopKm, date } = ride;
  if (!schedule || ride.pause || ride.noRide || !(stopKm > startKm) ||
    ride.phase === 'route-end' || ride.phase === 'after-ride') return null;
  const stage = trip.route.stages.find(s => s.endKm === stopKm)?.day;
  const water = targets?.s1;
  const eta = schedule.atKm(stopKm);
  const timed = !!trip.departureDate && Number.isFinite(+eta);
  const zone = routeZoneAt(stop, stopKm);
  const endDate = timed && localIsoDate(eta, zone);
  const shop = timed && foodStops(food, true).open[0]?.x.match.km;
  return {
    stage, total: trip.route.stages.length, time: formatHm(now, routeZoneAt(stop, startKm)),
    start: timed ? formatHm(schedule.departure, routeZoneAt(stop, startKm)) : null,
    km: stopKm - startKm + schedule.startLegKm, up: climbReadout?.toStop ?? null,
    minutes: timed ? Math.ceil((+eta - +schedule.departure) / 60000) : null,
    arrival: timed ? (endDate === date ? '' : endDate + ' ') + formatNearestHm(eta, zone) : null,
    water: water?.kind === 'place' && !water.back && water.km >= startKm && water.km <= stopKm ? water.km - startKm : null,
    shop: typeof shop === 'number' ? shop - startKm : null,
  };
}
