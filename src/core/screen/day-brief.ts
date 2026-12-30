import { formatHm, localIsoDate, roundedLeaveBy, wallClock } from '../answers/time.ts';
import { savedCovers } from '../engines/covers.ts';
import { hoursIndex, insideRadius, isFoodShop, passesOf, routeZoneAt, zoneOfPass } from '../engines/leaveby.ts';
import { usableFlatKph } from '../engines/pace.ts';
import { townNear } from '../engines/share.ts';
import { candidatesOf, sourceAt } from '../engines/water.ts';
import { pointAtRouteKm } from '../geo/project.ts';
import { stateAt } from '../hours/check.ts';
import { dayStopOf } from '../route/day-stops.ts';
import { travel } from '../route/travel.ts';
import type { Screen, ScreenParts } from './screen.ts';

// Work backwards through Water's ordered candidates. An uncovered stretch can
// hide another source, in which case we can still name S1 but never a last one.
function waterStop({ water: f, targets, schedule }: ScreenParts) {
  const { startKm, stopKm } = f.ride;
  const climb = f.trip.route.climbs.find(c => c.startKm > startKm && c.startKm < stopKm);
  if (climb && savedCovers(f, startKm, climb.startKm)) {
    const list = candidatesOf(f);
    for (let i = list.length - 1; i >= 0; i--) {
      const { match, place } = list[i]!;
      if (match.km < startKm) break;
      if (match.km <= climb.startKm && !insideRadius(f.ride, match.km) && sourceAt(place, match, schedule.atPlace(match), f).reliable)
        return { refill: match.km, beforeClimb: true };
    }
  }
  const first = targets?.s1;
  return { refill: first?.kind === 'place' && first.km <= stopKm ? first.km : null, beforeClimb: false };
}

function foodStop({ ideas, stop }: ScreenParts) {
  if (!ideas) return null;
  for (const idea of [ideas.title, ...ideas.timeline, ideas.nearestOpen]) {
    if (!idea || idea.km === null || idea.km > stop.ride.stopKm || !idea.placeId) continue;
    const p = stop.places.find(x => x.id === idea.placeId);
    if (p && isFoodShop(p)) return idea;
  }
  return null;
}

function destination({ stop: f, schedule }: ScreenParts) {
  const { trip, ride } = f;
  const { stopKm, date } = ride;
  const calendar = travel(trip, date);
  const i = trip.route.stages.findIndex(s => s.endKm === stopKm);
  const night = i >= 0 && calendar.stage === i + 1 ? trip.journey?.days?.[calendar.current]?.night : undefined;
  const legacy = i < 0 || trip.journey?.days ? null : dayStopOf(trip, i);
  const id = night?.placeId ?? legacy?.placeId;
  const pass = id && passesOf(f).find(p => p.place.id === id && Math.abs(p.match.km - stopKm) < 0.01);
  const name = night?.name?.trim() || legacy?.name || (pass && pass.place.name) || legacy?.town || townNear(f.places, f.matches, stopKm);
  let checkNight = !!legacy?.closed || !!legacy?.was || (!!night?.bookedFor && night.bookedFor !== date);
  let closes = null;
  if (pass) {
    const h = hoursIndex(f)(pass.place.id);
    const { state, until } = stateAt(h, schedule.atPlace(pass.match));
    if (state === 'closed' || state === 'possibly-closed') checkNight = true;
    const zone = zoneOfPass(pass, f);
    if (!checkNight && state === 'open' && until && localIsoDate(until, zone) === date && stateAt(h, until).state === 'closed')
      closes = formatHm(until, zone);
  }
  return { name, checkNight, closes };
}

/** A snapshot of this ride only. No second weather, pace or stop calculation. */
export function dayBrief({ ride, cards }: Screen, p: ScreenParts) {
  const { stop: f, position, lb, schedule } = p;
  const { trip, now } = f;
  const { startKm, stopKm, departure, date } = ride;
  if (ride.phase !== 'before-ride' || ride.pause || ride.noRide || !(stopKm > startKm)
    || !trip.departureDate || date < trip.departureDate || date > travel(trip).end! || !Number.isFinite(departure.getTime())
    || (position && localIsoDate(position.at, routeZoneAt(f, 0)) === date)) return null;

  const zone = routeZoneAt(f, startKm);
  const hour = wallClock(now, zone).hour;
  const stay = destination(p);
  const minutes = schedule.ridingMinTo(stopKm);
  const timed = usableFlatKph(trip.flatKph) && Number.isFinite(minutes);
  const latest = lb?.unrounded && roundedLeaveBy(lb.unrounded, zone);
  // A latest feasible departure is a limit, not a proposed start. Only endorse
  // the planned time when the cards agree and it is still ahead in daylight.
  const point = pointAtRouteKm(trip.route, startKm);
  const dawn = f.sun(point.lat, point.lon, date).dawn;
  const weather = cards.weather;
  const food = foodStop(p);
  const checkWater = cards.water.status === 'warning' || lb?.setAside.some(x => x.id === 'water');
  const recommend = timed && departure > now && dawn && departure >= dawn && !stay.checkNight && p.forecast
    && weather.status === 'fine' && !weather.freshness.stale && !weather.missing.length && !p.wg?.d
    && !checkWater && cards.daylight.status === 'fine' && lb && !lb.dataNote && !lb.setAside.length
    && (latest ? departure <= latest : lb.lightAllNight);
  return {
    ...stay, ...waterStop(p), checkWater, morning: hour >= 4 && hour < 12,
    food: food?.km ?? null, stockUp: food?.trigger === 'gap' || food?.trigger === 'last-chance',
    checkFood: lb?.setAside.some(x => x.id.startsWith('food')) || (!food && p.ideas?.status === 'action'),
    km: stopKm - startKm + schedule.startLegKm, up: p.climbReadout?.toStop ?? null,
    minutes: timed ? Math.max(1, Math.round(minutes)) : null,
    start: recommend ? formatHm(departure, zone) : null,
    limit: latest && latest >= now ? formatHm(latest, zone) : null,
  };
}
