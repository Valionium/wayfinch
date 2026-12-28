import { journeyFields } from '../core/route/journey-record.ts';
// An optional section of a private transfer file. Only named records travel.
// Never copy the whole meta store (positions, preparation, links and caches).
import { routeHash } from '../core/route/hash.ts';
import type { Route } from '../core/types.ts';
import { RefusedError } from './changed.ts';
import type { Tx } from './db.ts';
import { addSavedJournal, journal, savedJournal, type JournalDay } from './journal.ts';
import { routeProblem, tripProblem, validBreak } from './rules.ts';
import { conflictsWithSavedRoute, conflictsWithTour, ROUTE, savedRouteId, SUMMARY, type SavedRouteSummary } from './saved-routes.ts';
import { readPackingBackup } from './stage-packing.ts';
import { checkedFood } from './trip-meals.ts';
import { checkedBattery } from './trip-battery.ts';
import { checkedGroup } from './trip-group.ts';
import { validBudget } from './trip-budget.ts';
import { ENTRY, TRACK, tourPlan, validTour, type Tour, type Track } from './trip-library.ts';
import { routeOf, trackOf } from './trip-record.ts';
import { stopsOf } from './trip-stops.ts';
import { VARIANT, validVariant, type Variant } from './variants.ts';

type Line = Track & { hash: string };
type Archive = { id: string; savedAt: number; route: Omit<Route, keyof Track> };
export type Library = {
  v: 1; tracks: Line[]; routes: Archive[]; variants: Variant[];
  tours: (Tour & { journal?: JournalDay[] })[];
};
const range = (prefix: string) => IDBKeyRange.bound(prefix, prefix + '\uffff');
const same = (a: unknown, b: unknown) => JSON.stringify(a) === JSON.stringify(b);

export async function exportLibrary(tx: Tx): Promise<Library> {
  const meta = tx.objectStore('meta');
  const tracks = new Map<string, Line>();
  const tours: Library['tours'] = [];
  const routes: Archive[] = [];
  for (const t of await meta.getAll(range(ENTRY)) as Tour[]) {
    const hash = t.plan.route.hash;
    if (!tracks.has(hash)) {
      const { points, climbs } = await meta.get(TRACK + hash) as Track;
      tracks.set(hash, { hash, points, climbs });
    }
    const days = await savedJournal(tx, t.id);
    tours.push(days.length ? { ...t, journal: days } : t);
  }
  for (const { id, savedAt } of await meta.getAll(range(SUMMARY)) as SavedRouteSummary[]) {
    const { points, climbs, ...route } = await meta.get(ROUTE + id) as Route;
    const existing = tracks.get(route.hash);
    if (existing && !same(existing.points, points)) throw new RefusedError();
    if (!existing) tracks.set(route.hash, { hash: route.hash, points, climbs });
    routes.push({ id, savedAt, route });
  }
  const variants = await meta.getAll(range(VARIANT)) as Variant[];
  return { v: 1, tracks: [...tracks.values()], routes, variants, tours };
}

function check(condition: unknown): asserts condition {
  if (!condition) throw new RefusedError();
}

function unique(rows: { id: string }[]) {
  check(Array.isArray(rows));
  const ids = new Set<string>();
  for (const row of rows) {
    check(typeof row?.id === 'string' && /^[a-zA-Z0-9-]{1,80}$/.test(row.id) && !ids.has(row.id));
    ids.add(row.id);
  }
}

function variantOf(v: Variant): Variant {
  check(validVariant(v) && (v.automatic === undefined || typeof v.automatic === 'boolean'));
  const { id, name, hash, lengthKm, routeName, ascentM, flatKph, startTime, departureDate, pace, automatic, autoNights } = v;
  const stops = v.stops && stopsOf({ route: { id: v.stops.routeId }, stops: v.stops });
  return { ...journeyFields(v), id, name, hash, lengthKm, routeName, ascentM, flatKph, startTime, departureDate, pace, automatic, autoNights,
    stops: stops ?? undefined, stages: v.stages.map(({ startKm, endKm, ridingHours }) => ({ startKm, endKm, ridingHours })) };
}

// Crypto runs outside the IndexedDB transaction. Rebuild records from the same
// fields as an ordinary save. Reject a broken reference instead of losing a trip.
export async function checkedLibrary(raw: unknown): Promise<Library> {
  const l = raw as Library;
  check(l?.v === 1 && Array.isArray(l.tracks));
  unique(l.tours);
  unique(l.routes);
  unique(l.variants);
  const tracks = new Map<string, Track>();
  for (const { hash, points, climbs } of l.tracks) {
    check(!tracks.has(hash) && Array.isArray(points) && points.length >= 2 && Array.isArray(climbs));
    check(points.every((p, i) => Number.isFinite(p.lat) && Math.abs(p.lat) <= 90 && Number.isFinite(p.lon) && Math.abs(p.lon) <= 180
      && (p.ele === null || (Number.isFinite(p.ele) && Math.abs(p.ele) <= 1e9))
      && Number.isFinite(p.km) && p.km >= (i ? points[i - 1]!.km : 0) && validBreak(p, i, points)));
    check(climbs.every((c) => [c.startKm, c.topKm, c.gainM, c.avgGradePct, c.steepest500mPct].every(Number.isFinite)));
    check(await routeHash(points) === hash);
    tracks.set(hash, trackOf({ points, climbs }));
  }
  const used = new Set<string>();
  function routeWithTrack(r: Archive['route']): Route {
    const track = tracks.get(r.hash);
    check(track);
    used.add(r.hash);
    const route = { ...r, ...track };
    check(!routeProblem(route) && route.lengthKm === track.points.at(-1)!.km
      && r.stages.every((s) => s.ascentM === null || Number.isFinite(s.ascentM)));
    return route;
  }
  const routes: Archive[] = [];
  for (const { id, savedAt, route } of l.routes) {
    const full = routeWithTrack(route);
    check(full.source === 'gpx' && Number.isFinite(savedAt) && !full.stages.length && !full.sampleGrid.length);
    check(id === await savedRouteId(full.points));
    const { points, climbs, ...clean } = routeOf({ ...full, points: [], climbs: [] });
    void points;
    void climbs;
    routes.push({ id, savedAt, route: clean });
  }
  const tours = l.tours.map((t) => {
    check(validTour(t) && typeof t.heights === 'boolean');
    const trip = { ...t.plan, route: routeWithTrack(t.plan.route) };
    check(!tripProblem(trip) && (trip.stops === undefined || stopsOf(trip)));
    const { id, name, nights, heights, saved, proposalNote } = t;
    check(proposalNote === undefined || (typeof proposalNote === 'string' && proposalNote.length <= 500));
    const days = journal(t.journal === undefined ? [] : t.journal);
    const packing = readPackingBackup(t.packing, trip.route);
    const budget = validBudget(t.budget);
    check(days && (t.budget === undefined || budget) &&
      (t.packing === undefined || (packing && (t.packing.checklist === undefined || packing.checklist))));
    return { id, name, plan: tourPlan(trip), nights, heights, saved,
      ...(packing ? { packing } : {}), ...(budget ? { budget } : {}), ...(proposalNote ? { proposalNote } : {}),
      ...(t.meals === undefined ? {} : { meals: checkedFood(t.meals, trip.route.lengthKm) }),
      ...(t.battery === undefined ? {} : { battery: checkedBattery(t.battery, trip.route.lengthKm) }),
      ...(t.group === undefined ? {} : { group: checkedGroup(t.group) }),
      ...(days.length ? { journal: days } : {}) };
  });
  check(used.size === tracks.size);
  return { v: 1, tracks: Array.from(tracks, ([hash, track]) => ({ hash, ...track })), routes, tours, variants: l.variants.map(variantOf) };
}

export type PreparedMerge = { library: Library; savedIds: Map<string, string> };

// A tour may arrive without a GPX entry. Look up its coordinates-only key before
// entering IndexedDB, reusing the keys already checked for accompanying GPX files.
export async function prepareMerge(raw: unknown): Promise<PreparedMerge> {
  const library = await checkedLibrary(raw);
  const savedIds = new Map(library.routes.map(({ id, route }) => [route.hash, id]));
  for (const { hash, points } of library.tracks) {
    if (!savedIds.has(hash)) savedIds.set(hash, await savedRouteId(points));
  }
  return { library, savedIds };
}

// Use the same decisions in a read-only preview and again inside the write.
// The target device wins collisions, even if a trip was renamed after export.
export async function mergeLibrary(tx: Tx, { library, savedIds }: PreparedMerge, write: boolean) {
  const meta = tx.objectStore('meta');
  const tracks = new Map(library.tracks.map(({ hash, points, climbs }) => [hash, { points, climbs }]));
  let added = 0, kept = 0;
  for (const { journal: days, ...tour } of library.tours) {
    // Two saved journeys can share a plan but have different private details.
    if (await meta.getKey(ENTRY + tour.id)) { kept++; continue; }
    const hash = tour.plan.route.hash;
    const track = tracks.get(hash)!;
    const local = await meta.get(TRACK + hash) as Track | undefined;
    check(!local || same(local.points, track.points));
    if (await conflictsWithSavedRoute(tx, savedIds.get(hash)!, hash, track.points)) { kept++; continue; }
    if (write) {
      if (!local) await meta.add(track, TRACK + hash);
      await meta.add(tour, ENTRY + tour.id);
      if (days) await addSavedJournal(tx, tour.id, days);
    }
    added++;
  }
  for (const { id, route, savedAt } of library.routes) {
    if (await meta.getKey(ROUTE + id) || await meta.getKey(SUMMARY + id)
      || await conflictsWithTour(tx, route.hash, tracks.get(route.hash)!.points)) { kept++; continue; }
    if (write) {
      await meta.add({ ...route, ...tracks.get(route.hash) }, ROUTE + id);
      await meta.add({ id, name: route.name, lengthKm: route.lengthKm, savedAt }, SUMMARY + id);
    }
    added++;
  }
  for (const v of library.variants) {
    if (await meta.getKey(VARIANT + v.id)) { kept++; continue; }
    if (write) await meta.add(v, VARIANT + v.id);
    added++;
  }
  return { added, kept };
}
