import { isOffRoute, type Fix } from '../engines/locate.ts';
import { bearingDeg } from '../geo/bearing.ts';
import { haversineKm, type LatLng } from '../geo/haversine.ts';
import { buildSegmentIndex, segmentsNear } from '../geo/index.ts';
import { passesOf, pointAtRouteKm, projectOnSegment, type Projection } from '../geo/project.ts';
import type { Position, Route } from '../types.ts';
import { isSectionBreak, trackParts } from './sections.ts';

type Cue = { kind: 'left' | 'right' | 'reverse' | 'gap' | 'stage' | 'finish'; km: number };
type Match = { segment: number; km: number; distance: number; target: LatLng };
export type Guidance =
  | { kind: 'weak' | 'far' }
  | { kind: 'ask'; options: number[] }
  | (Match & ({ kind: 'on'; cue: Cue; rejoined: boolean } | { kind: 'wrong' } |
    { kind: 'near' | 'off'; direction: number; trail: LatLng[]; trailM: number }));

// Only infer the shape of the recorded line. A GPX point says nothing
// about junction type, street name or permission to ride a particular road.
const catalogue = new WeakMap<Route, Cue[]>();
function turns(route: Route) {
  const found: Cue[] = [];
  for (const points of trackParts(route)) {
    const first = points[0]!, last = points.at(-1)!;
    const section = { ...route, points };
    let strength = 0;
    for (let i = 1; i < points.length - 1; i++) {
      const p = points[i]!;
      // Sample either side at riding scale. Requiring a sustained bend
      // suppresses GPS jitter, especially on dense or duplicated points.
      if (p.km - first.km < .012 || last.km - p.km < .012) continue;
      const bend = (d: number) => {
        const incoming = bearingDeg(pointAtRouteKm(section, p.km - d), p);
        const outgoing = bearingDeg(p, pointAtRouteKm(section, p.km + d));
        return (outgoing - incoming + 540) % 360 - 180;
      };
      const angle = bend(.026);
      if (Math.abs(angle) < 48 || Math.abs(bend(.042)) < 42) continue;
      const previous = found.at(-1);
      if (previous && previous.km >= first.km && p.km - previous.km < .035) {
        if (strength >= Math.abs(angle)) continue;
        found.pop();
      }
      strength = Math.abs(angle);
      found.push({ km: p.km, kind: strength >= 148 ? 'reverse' : angle > 0 ? 'right' : 'left' });
    }
  }
  catalogue.set(route, found);
  return found;
}

// Segment identity matters at a section boundary. Its two sides can
// have exactly the same kilometre and be kilometres apart on the ground.
export function routeCue(route: Route, km: number, segment = 0): Cue {
  const end = route.stages.find(stage => stage.endKm > km)?.endKm ?? route.lengthKm;
  const turnsAhead = catalogue.get(route) ?? turns(route);
  const next = turnsAhead.find(turn => turn.km > km && turn.km < end);
  const limit = next?.km ?? end;
  for (let i = segment + 1; i < route.points.length && route.points[i]!.km <= limit; i++) {
    const p = route.points[i]!, q = route.points[i - 1]!;
    if (p.km >= km && isSectionBreak(q, p)) return { kind: 'gap', km: p.km };
  }
  return next ?? { kind: end === route.lengthKm ? 'finish' : 'stage', km: end };
}

function foot(route: Route, q: Projection): LatLng {
  const a = route.points[q.segment]!, b = route.points[q.segment + 1]!;
  return { lat: a.lat + (b.lat - a.lat) * q.t, lon: a.lon + (b.lon - a.lon) * q.t };
}

export function navigation(route: Route, recent?: Position | null) {
  const grid = buildSegmentIndex(route, true);
  let last: { at: Date; km: number } | null = recent && !recent.approximate && !isOffRoute(recent) ? recent : null;
  let speed = 0;
  let trail: LatLng[] = [];
  let anchor: number | undefined;
  let backwards = false;
  let away = false;

  function candidates(fix: Fix) {
    for (const radius of [.25, 1, 5.1]) {
      const list: Projection[] = [];
      let nearest = Infinity;
      for (const i of segmentsNear(grid, fix, radius)) {
        // The small-index fallback returns all segments, including gaps.
        if (route.points[i]!.km === route.points[i + 1]!.km) continue;
        const q = projectOnSegment(fix, route, i);
        nearest = Math.min(nearest, q.offKm);
        list.push(q);
      }
      const limit = nearest + Math.max(.012, fix.accuracyM / 1000);
      if (limit > radius || nearest > 5) continue;
      return passesOf(list.filter(q => q.offKm <= limit), fix, route, limit)
        .sort((a, b) => a.offKm - b.offKm);
    }
    return [];
  }

  function reset() {
    last = null;
    speed = 0;
    trail = [];
    anchor = undefined;
    backwards = away = false;
  }
  function update(fix: Fix, choice?: number): Guidance {
    if (!(fix.accuracyM >= 0 && fix.accuracyM <= 50 && Math.abs(fix.lat) <= 90 && Math.abs(fix.lon) <= 180) ||
        (!fix.lat && !fix.lon) || !Number.isFinite(+fix.at)) {
      reset();
      return { kind: 'weak' };
    }
    const options = candidates(fix);
    if (!options.length) { reset(); return { kind: 'far' }; }
    const elapsed = last ? (+fix.at - +last.at) / 1000 : Infinity;
    if (elapsed < 0 || elapsed > 30) reset();
    let pick = options[0]!;
    if (options.length > 1) {
      // A current match may settle a loop. A distant snap or an older
      // session must not silently decide which way the rider is going.
      // Nearest to the last kilometre alone sticks to the inbound leg of
      // a tight hairpin. Use recent progress just to rank actual projections.
      const reference = choice ?? (last ? last.km + speed * Math.min(elapsed, 10) : undefined);
      const gap = (p: Projection) => reference === undefined ? Infinity : Math.abs(p.km - reference);
      const [nearest, other] = options.slice().sort((a, b) => gap(a) - gap(b));
      const reachable = choice === undefined ? .06 + elapsed * .02 : .001;
      if (reference !== undefined && nearest && Math.abs(nearest.km - (choice ?? last!.km)) <= reachable &&
          (choice !== undefined || !other || gap(other) - gap(nearest) > .012)) pick = nearest;
      else if (options.some(q => Math.abs(q.km - pick.km) > .024)) {
        return { kind: 'ask', options: options.map(q => q.km).sort((a, b) => a - b) };
      }
    }
    const { km, segment } = pick;
    const distance = Math.round(pick.offKm * 1e6) / 1000;
    const target = foot(route, pick);
    const match = { km, segment, target, distance: Math.round(distance) };
    const position: Position = { ...fix, source: 'gps', km, offRouteM: distance, approximate: false };
    const pace = last && elapsed >= 1 ? (km - last.km) / elapsed : 0;
    speed = Math.abs(pace) <= .02 && choice === undefined && !away ? pace : 0;
    last = position;
    // Keep only an unbroken, bounded trace since the last close match.
    // No trail is invented when starting away from the track.
    const previous = trail.at(-1);
    if (distance <= Math.max(15, fix.accuracyM)) trail = [fix];
    else if (previous) {
      const gap = haversineKm(previous, fix);
      if (gap > .1 + .02 * elapsed) trail = [];
      else if (gap >= .008) {
        // A rider retracing the detour should see the remaining trace,
        // not an ever longer line doubling back over itself.
        const tolerance = Math.min(.016, Math.max(.008, fix.accuracyM / 1000));
        let i = trail.length - 2;
        while (i >= 0 && haversineKm(trail[i]!, fix) > tolerance) i--;
        if (i >= 0) trail.length = i + 1;
        else trail.push(fix);
        if (trail.length > 180) trail.shift();
      }
    }
    if (distance > Math.max(45, 2 * fix.accuracyM) || (away && distance > Math.max(25, fix.accuracyM))) {
      away = true;
      speed = 0;
      anchor = undefined;
      backwards = false;
      const length = trail.reduce((sum, p, i) => i ? sum + haversineKm(trail[i - 1]!, p) : 0, 0);
      return { ...match, kind: isOffRoute(position) ? 'off' : 'near', trail: trail.slice(), trailM: Math.round(length * 1000),
        direction: Math.round(bearingDeg(fix, target) / 45) % 8 };
    }
    const rejoined = away;
    away = false;
    if (anchor === undefined || (backwards ? km < anchor : km > anchor)) anchor = km;
    if (backwards ? km - anchor > .035 : anchor - km > Math.max(.065, .002 * fix.accuracyM)) {
      backwards = !backwards;
      anchor = km;
    }
    if (backwards) return { ...match, kind: 'wrong' };
    return { ...match, kind: 'on', cue: routeCue(route, km, segment), rejoined };
  }
  return { update, reset };
}
