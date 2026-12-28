// Days that end where you can sleep, on the store (owner's ruling of 9 Nov 2026, "the stop is saved, and it carries over to the
// Bag planner and En route"). A chunk of its own: Prepare this route settles the stops once places are saved, a change of nights,
// pace or speed plans its days here (M5), and Trip's summary settles them again whenever its route or plan changes, and when the
// rider picks another place or "No stop" (with Undo).
// The stops are kept with the trip, for its route and its plan alone (core/route/day-stops.ts), and the route's stages end there,
// so every card, the forecast grid and the handoff read the same days.
import { candidatesNear, closedThatNight } from '../core/engines/day-beds.ts';
import type { BedChoice } from '../core/engines/day-beds.ts';
import { aroundEnds, chooseStops, plannedEnds, sameKms, stagesEndingAt, stopsHold, withStops } from '../core/route/day-stops.ts';
import type { Around } from '../core/route/day-stops.ts';
import { redistribute } from '../core/route/replan.ts';
import { sampleGrid } from '../core/route/grid.ts';
import { rideDates } from '../core/route/travel.ts';
import { nightsFor, planStages } from '../core/route/stages.ts';
import type { ScreenInputs, Stage, Trip, TripStop, TripStops } from '../core/types.ts';
import { announceHere } from '../store/changed.ts';
import { readInputs } from '../store/inputs.ts';
import { readLocalSettings } from '../store/settings-local.ts';
import { readTrip, saveTrip } from '../store/trip.ts';
import { inTurn } from '../store/turn.ts';

/** A day's stop changed by the rider (a place, or null: "No stop", the planned end), or the stops as they were (Undo). */
export type StopChange = { day: number; to: BedChoice | null } | { restore: TripStops | null };

/** Ends that can be a plan's for `nights` nights on a route `lengthKm` long: as many, in order, inside the route. */
const usableEnds = (ends: unknown, nights: number, lengthKm: number): ends is number[] =>
  Array.isArray(ends) && ends.length === nights && ends.every((km, i) => typeof km === 'number' && km > (i === 0 ? 0 : (ends[i - 1] as number)) && km < lengthKm);

/**
 * The plan the stops are worked out on (the owner's rulings of 14 Nov 2026, "plan around"; the coordinator's rulings on its reviews):
 * - nothing changed (a plain settle, or Undo) and the nights the same: the plan the stops were saved with, as it is (re-review 2, m-7);
 * - a pick and the nights the same: planned around the places the rider picked, each on its own night (I-3);
 * - other nights (set, or suggested by a new pace or speed): planned around those places afresh, the nights shared out (core planAround,
 *   the rule the line beside the nights says too).
 * The pace and the speed set the suggested nights and the hours; the ends depend on the nights, the effort and the picked places alone.
 */
function planOf(inputs: ScreenInputs, own: TripStops | undefined, pick = false, requested?: number): { plan: Stage[]; around: Around | null } {
  const { trip } = inputs;
  const { route } = trip;
  const local = readLocalSettings().settings;
  const pace = trip.pace ?? local.pace;
  const nights = requested ?? (trip.journey?.days ? route.stages.length - 1 : local.nights ?? nightsFor(route, trip.flatKph, pace));
  const even = [...planStages(route, { flatKph: trip.flatKph, pace, nights })];
  const basis = plannedEnds(even);
  const n = basis.length;
  // the stage model's own stages when the ends are its own, so a plan that did not change is the very same
  const ends = (to: number[]): Stage[] => (sameKms(to, basis) ? even : stagesEndingAt(route, to, trip.flatKph));
  const same = own !== undefined && own.routeId === route.id && Array.isArray(own.days) && own.days.length === n;
  if (same && !pick && usableEnds(own.basis, n, route.lengthKm)) return { plan: ends(own.basis), around: null };
  const around = aroundEnds(own, route, basis, same);
  return { plan: ends(around.basis), around };
}
const nightsOf = (inputs: ScreenInputs) => ({ departureDate: inputs.trip.departureDate, hours: inputs.hours, dates: rideDates(inputs.trip) });

/** The places the rider may pick for a day's end: those near its planned end, not closed that night. */
export async function stopChoices(now: Date, day: number): Promise<BedChoice[]> {
  const inputs = await readInputs(now);
  if (!inputs) return [];
  const held = inputs.trip.stops?.routeId === inputs.trip.route.id ? inputs.trip.stops : undefined;
  const s = (inputs.trip.journey?.days ? inputs.trip.route.stages : planOf(inputs, held).plan)[day - 1];
  return s ? candidatesNear(s, inputs.places, inputs.matches, inputs.trip.stay, nightsOf(inputs)) : [];
}

/**
 * The held stops judged again for the nights and the places as they are now (review of PR 101, I1 and I2): an automatic stop is
 * chosen afresh (a place closed that night, gone or outranked gives way); the rider's own stays, marked when it is closed that
 * night, and gives way to an automatic one, said, when its place is gone; the rider's "No stop" stays.
 */
function judged(held: TripStops, fresh: TripStops | null, inputs: ScreenInputs): TripStops {
  const byId = new Map(inputs.places.map((p) => [p.id, p]));
  const matched = new Set(inputs.matches.map((m) => m.placeId));
  const days = held.days.map((d, i): TripStop => {
    if (i < (held.fixedThrough ?? 0)) return d;
    const now = fresh?.days[i] ?? { placeId: null, km: held.basis[i]!, name: null, town: null, by: 'auto' as const };
    if (d.by === 'auto') return d.was && now.placeId === d.placeId ? { ...now, was: d.was } : now;
    if (d.placeId === null) return d;
    const place = byId.get(d.placeId);
    if (held.fixedThrough && (!place || !matched.has(d.placeId))) return d;
    if (!place || !matched.has(d.placeId)) return { ...now, ...(d.name ? { was: d.name } : {}) };
    const { closed: _was, ...kept } = d;
    void _was;
    return closedThatNight(place, i + 1, nightsOf(inputs)) ? { ...kept, closed: true } : kept;
  });
  return { ...held, days };
}

/** What a settle works the stops out from, besides the places and the nights: the route's days, the stops held, the stay, the date, the pace and the speed. */
/**
 * The trip changed under a settle: the store's refusal (NewerDataError) or this file's own check. Told by the error's name, not its
 * class, so this chunk adds no import from the first screen's (review of the Trip PRs, I2).
 */
const STALE = 'NewerDataError';
const isStale = (e: unknown): boolean => e instanceof Error && e.name === STALE;
const stale = (): Error => Object.assign(new Error('The trip changed while its stops were settled.'), { name: STALE });

const basisOf = (t: Trip): string => JSON.stringify([t.journey, t.route.id, t.route.stages, t.stops ?? null, t.stay, t.departureDate, t.pace ?? null, t.flatKph]);

/**
 * Settles the stops of the stored trip, with the rider's change if any, and writes the trip when its days change. Resolves to the
 * stops now in force, or null when there are none (no places saved, a day ride, or the route gone meanwhile). In the window's one
 * queue (store/turn.ts; review of PR 101, I5 and M5): Trip's settles, the rider's picks and Undo, Prepare's, and every other Trip
 * write each wait for the one before, so a pick is never overwritten by a write that read the trip before it.
 */
export const settleStops = (now: Date, change?: StopChange, o: { announce?: boolean } = {}): Promise<TripStops | null> => inTurn(() => settleInTurn(now, change, o));

/**
 * The settle for a caller that holds the turn already: a change of nights, pace or speed plans its days here (M5), so they are
 * written once, already ending at the stops. The trip changed while it worked (review of PR 101, M6): once more, on the trip as it
 * is now, so both changes stay.
 */
export const settleInTurn = (now: Date, change?: StopChange, o: { announce?: boolean } = {}): Promise<TripStops | null> =>
  settling(now, change, o).catch((e: unknown) => {
    if (isStale(e)) return settling(now, change, o);
    throw e;
  });

/** A variant previews exactly the same day ends as a real change, without writing the active trip or settings. */
export function plannedDays(inputs: ScreenInputs, change?: StopChange, nights?: number) {
  const { trip } = inputs;
  const { route } = trip;
  // The rider's own picks with this change: the stops held for this route with the day changed, or the stops brought back (Undo).
  const held = trip.stops?.routeId === route.id && Array.isArray(trip.stops.days) ? trip.stops : undefined;
  // An explicit calendar owns its stage ends. Downloading local alternatives
  // may refresh riding hours, but only a deliberate edit can move a night.
  let own = change && 'restore' in change ? change.restore ?? undefined : held;
  if (own && change && 'day' in change && change.day >= 1 && change.day <= own.days.length) {
    const i = change.day - 1;
    const to = change.to;
    const days = [...own.days];
    days[i] = to ? { placeId: to.placeId, km: to.km, name: to.name, town: to.town, by: 'rider' } : { placeId: null, km: own.basis[i]!, name: null, town: null, by: 'rider' };
    own = { ...own, days };
  }
  if (trip.journey?.days && nights === undefined) {
    const ends = plannedEnds(route.stages);
    if (own) {
      const byId = new Map(inputs.places.map(p => [p.id, p]));
      const dates = nightsOf(inputs);
      const days = own.days.map((d, i) => {
        const km = d.placeId ? d.km : own!.basis[i]!;
        if (change) ends[i] = km;
        const place = d.placeId && byId.get(d.placeId);
        if (!place) return d;
        const copy = { ...d };
        if (closedThatNight(place, i + 1, dates)) copy.closed = true;
        else delete copy.closed;
        return copy;
      });
      own = { ...own, days };
    }
    if (!usableEnds(ends, route.stages.length - 1, route.lengthKm)) throw stale();
    return { stages: stagesEndingAt(route, ends, trip.flatKph), next: own ?? null };
  }
  // The nights are planned around the places the rider picked (the owner's rulings of 14 Nov 2026): those and the rider's No stop keep
  // their nights, judged as held ones; the other nights are chosen afresh. The line beside the nights names them (the same rule).
  let pick = !!change && 'day' in change;
  // A later accommodation choice must never redistribute the days already ridden.
  if (own?.fixedThrough && change && 'day' in change && own.days.length === route.stages.length - 1) {
    const day = own.fixedThrough;
    if (change.day < day) return { stages: route.stages, next: held ?? null };
    const end = change.day === day && change.to ? change.to.km : own.basis[day - 1]!;
    const split = redistribute({ ...trip, stops: own }, { day, distanceKm: end - route.stages[day - 1]!.startKm, extraDays: 0 });
    if (typeof split === 'string') return { stages: route.stages, next: held ?? null };
    own = split;
    pick = false;
  }
  const { plan, around } = planOf(inputs, own, pick, nights);
  const fresh = plan.length > 1 && inputs.matches.length > 0 ? chooseStops(route, plan, inputs.places, inputs.matches, trip.stay, nightsOf(inputs)) : null;
  const base = own && stopsHold(own, route, plan) ? own : fresh && { ...fresh, days: fresh.days.map((d, i) => around?.days[i] ?? d) };
  const next = change && 'restore' in change && !change.restore ? null
    : base && (fresh || base.fixedThrough) ? judged(base, fresh, inputs) : fresh;
  const stages = withStops(route, plan, next, trip.flatKph);
  return { stages, next };
}

async function settling(now: Date, change: StopChange | undefined, o: { announce?: boolean }): Promise<TripStops | null> {
  const inputs = await readInputs(now);
  if (!inputs) return null;
  const { trip } = inputs;
  const { route } = trip;
  const { stages, next } = plannedDays(inputs, change);
  const grid = sampleGrid(route, route.climbs, stages);
  const same = JSON.stringify(stages) === JSON.stringify(route.stages) && JSON.stringify(grid) === JSON.stringify(route.sampleGrid)
    && JSON.stringify(next ?? null) === JSON.stringify(trip.stops ?? null);
  if (same) return next;
  const stored = await readTrip();
  if (!stored || stored.route.id !== route.id) return null;
  // What the stops were worked out from must still be what is stored (M6): another window, or this one, may have changed it since
  // the inputs were read. From here on the store's own guard refuses a write over a trip another window changed after this read.
  if (basisOf(stored) !== basisOf(trip)) throw stale();
  const { stops: _old, ...rest } = stored;
  void _old;
  if (change && next && rest.journey?.days) {
    let stage = -1;
    const days = rest.journey.days.map(d => {
      if (!d.ride) return d;
      const stop = next.days[++stage];
      const was = stored.stops?.days[stage];
      if (!stop || (stop.placeId === was?.placeId && stop.by === was.by)) return d;
      if (d.night?.status === 'booked') throw stale();
      if (d.night?.name) return d;
      const night = { ...d.night, by: stop.by, placeId: stop.placeId,
        status: stop.by === 'rider' ? 'planned' as const : 'suggested' as const };
      return { ...d, night };
    });
    rest.journey = { ...rest.journey, days };
  }
  await saveTrip({ ...rest, route: { ...stored.route, stages, sampleGrid: grid }, ...(next ? { stops: next } : {}) });
  // Trip and En route in this window read the new days at once; other windows by the store's own mark. Prepare this route says
  // nothing mid-run: a screen read again then would drop its run's own ending (Ahead's waiting card), and the run's end reads all.
  if (o.announce !== false) announceHere('trip');
  return next;
}
