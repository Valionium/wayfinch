import { redistribute, type Replan, type ReplanProblem } from '../core/route/replan.ts';
import { dayStopOf, plannedEnds, sameKms } from '../core/route/day-stops.ts';
import { sampleGrid } from '../core/route/grid.ts';
import { plannedRide } from '../core/route/alternatives.ts';
import { formatHm, localIsoDate } from '../core/answers/time.ts';
import type { ScreenInputs, Trip } from '../core/types.ts';
import { NewerDataError } from '../store/changed.ts';
import { readInputs } from '../store/inputs.ts';
import { sameLine } from '../store/trip.ts';
import { applyReplan, planOf } from '../store/variants.ts';
import { stopsCode } from './trip-stops-code.ts';

function comparison(input: ScreenInputs, revised: Trip, day: number) {
  const { trip } = input;
  function arrival(plan: Trip) {
    const p = plannedRide({ ...input, trip: plan }, day - 1);
    if (!p?.timed) return null;
    const end = p.schedule.atKm(p.endKm);
    const zone = p.zone(p.endKm).timeZone;
    const date = localIsoDate(end, zone);
    return (p.date === date ? '' : date + ' ') + formatHm(end, zone);
  }
  // Count a new or moved overnight boundary once, even when both its
  // kilometre and the suggested place change. Ignore the final finish.
  const nights = revised.route.stages.slice(0, -1).filter((s, i) =>
    i >= trip.route.stages.length - 1 || Math.abs(s.endKm - trip.route.stages[i]!.endKm) > 1e-6 ||
    (dayStopOf(trip, i)?.placeId ?? null) !== (dayStopOf(revised, i)?.placeId ?? null)).length;
  return { before: arrival(trip), after: arrival(revised), nights };
}

export type Proposal = { trip: Trip; request: Replan; comparison: ReturnType<typeof comparison> };

export async function previewReplan(inputs: ScreenInputs, request: Replan): Promise<Proposal | ReplanProblem> {
  const { trip } = inputs;
  const { route } = trip;
  const split = redistribute(trip, request);
  if (typeof split === 'string') return split;
  // Use the ordinary offline place selection for the movable nights only.
  const { stages, next } = (await stopsCode()).plannedDays({ ...inputs, trip: { ...trip, stops: split } }, undefined, split.days.length);
  if (!next?.fixedThrough || stages.length !== split.days.length + 1) return 'route';
  if (sameKms(plannedEnds(stages), plannedEnds(route.stages))) return 'unchanged';
  const revised: Trip = { ...trip, stops: next, route: { ...route, stages, sampleGrid: sampleGrid(route, route.climbs, stages) } };
  for (let i = request.day; i < route.stages.length - 1; i++) {
    const held = dayStopOf(trip, i);
    if (held?.by === 'rider' && held.placeId !== null && dayStopOf(revised, i)?.placeId !== held.placeId) return 'stop';
  }
  const days = trip.journey?.days;
  if (days) {
    if (days.length + request.extraDays > 31) return 'day';
    let index = -1;
    let last = 0;
    for (const [i, d] of days.entries()) {
      if (d.ride) { index++; last = i; }
      const n = d.night;
      if (index < 0 || !n || (n.status !== 'booked' && !(n.by === 'rider' && n.placeId))) continue;
      if (route.stages[index]!.endKm !== stages[index]!.endKm || (request.extraDays && index === route.stages.length - 1)) return 'stop';
    }
    if (request.extraDays) {
      // Preview and confirmation must derive exactly the same new ids. Keep the
      // return transfer at the finish, before any days already spent there.
      const copy = [...days];
      const { returnBy, night, ...ride } = copy[last]!;
      const ids = new Set(days.map(d => d.id));
      let seq = 0;
      copy[last] = ride;
      for (let i = 1; i <= request.extraDays; i++) {
        let id;
        do { id = 'extra-' + ++seq; } while (ids.has(id));
        copy.splice(last + i, 0, { id, ride: true });
      }
      const finish = copy[last + request.extraDays]!;
      if (returnBy) finish.returnBy = returnBy;
      if (night) finish.night = night;
      revised.journey = { ...trip.journey!, days: copy };
    }
  }
  return { trip: revised, request, comparison: comparison(inputs, revised, request.day) };
}

export const sameTripPlan = (a: Trip, b: Trip) =>
  a.route.id === b.route.id && a.stay === b.stay && JSON.stringify(planOf(a)) === JSON.stringify(planOf(b)) &&
  (a.route.points === b.route.points || sameLine(a.route, b.route));

export async function acceptReplan(expected: Trip, preview: Proposal, nights: number | null, now: Date) {
  const inputs = await readInputs(now);
  if (!inputs || !sameTripPlan(inputs.trip, expected)) throw new NewerDataError('trip');
  const current = await previewReplan(inputs, preview.request);
  if (typeof current === 'string' || !sameTripPlan(current.trip, preview.trip)) throw new NewerDataError('trip');
  return applyReplan(expected, current.trip, nights);
}
