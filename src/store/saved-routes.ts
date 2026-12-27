import { routeHash } from '../core/route/hash.ts';
import type { Route } from '../core/types.ts';
import { TR } from '../core/wording/en-trip.ts';
import { RefusedError } from './changed.ts';
import { inTx } from './db.ts';
import type { Tx } from './db.ts';
import { routeProblem } from './rules.ts';

// Keep the list separate so reading it doesn't load all the route points.
// None of these prefixes belongs to the active trip's route data in meta.
export const SUMMARY = 'saved-route-summary:';
export const ROUTE = 'saved-route:';
export const TRACK = 'tour-track:';

export type SavedRouteSummary = { id: string; name: string; lengthKm: number; savedAt: number };
export type SavedRouteWrite = { apply: (tx: Tx) => Promise<void>; existing?: boolean };

// Trip preparation can fill in missing heights. The same line still belongs to the same entry.
// Compute this key before starting the transaction, including when saving only a tour.
export const savedRouteId = (points: Route['points']) => routeHash(points.map((p) => ({ ...p, ele: null })));

// Neither archive key includes GPX section boundaries. A transfer has room for only
// one track per full hash, so both archives must agree on every distance and explicit break.
export const sameDistances = (a: Route['points'], b: Route['points']) =>
  a.length === b.length && a.every((p, i) => p.km === b[i]!.km && p.break === b[i]!.break);

export async function conflictsWithSavedRoute(tx: Tx, id: string, hash: string, points: Route['points']) {
  const saved = await tx.objectStore('meta').get(ROUTE + id) as Route | undefined;
  return saved?.hash === hash && !sameDistances(saved.points, points);
}

export async function conflictsWithTour(tx: Tx, hash: string, points: Route['points']) {
  const track = await tx.objectStore('meta').get(TRACK + hash) as Pick<Route, 'points'> | undefined;
  return !!track && !sameDistances(track.points, points);
}

export async function listSavedRoutes(): Promise<SavedRouteSummary[]> {
  const range = IDBKeyRange.bound(SUMMARY, `${SUMMARY}\uffff`);
  const summaries = await inTx(['meta'], 'readonly', async (tx) => await tx.objectStore('meta').getAll(range) as SavedRouteSummary[]);
  return summaries.sort((a, b) => b.savedAt - a.savedAt || a.name.localeCompare(b.name));
}

export async function readSavedRoute(id: string): Promise<Route> {
  const route: unknown = await inTx(['meta'], 'readonly', async (tx) => await tx.objectStore('meta').get(ROUTE + id));
  if (routeProblem(route) !== null) throw new RefusedError(TR.appTripSavedRouteMissing);
  return route as Route;
}

export async function prepareSavedRoutes(before: Route | undefined, incoming: Route, opened: string | undefined, now: Date): Promise<SavedRouteWrite> {
  const archives: { summary: SavedRouteSummary; route: Route; updateStops: boolean }[] = [];
  for (const route of [before, opened ? undefined : incoming]) {
    if (route?.source !== 'gpx') continue;
    const id = await savedRouteId(route.points);
    archives.push({
      updateStops: route === incoming && !!route.gpxStops?.length,
      summary: { id, name: route.name, lengthKm: route.lengthKm, savedAt: now.getTime() },
      route: { ...route, stages: [], sampleGrid: [] },
    });
  }
  return {
    existing: opened !== undefined,
    async apply(tx) {
      const meta = tx.objectStore('meta');
      if (opened && !(await meta.getKey(ROUTE + opened))) throw new RefusedError(TR.appTripSavedRouteMissing);
      for (const { summary, route, updateStops } of archives) {
        if (updateStops) {
          const previous = await meta.get(ROUTE + summary.id) as Route | undefined;
          if (previous && !sameDistances(previous.points, route.points)) continue;
        } else if (await meta.getKey(ROUTE + summary.id)) continue;
        if (await conflictsWithTour(tx, route.hash, route.points)) continue;
        await meta.put(route, ROUTE + summary.id);
        await meta.put(summary, SUMMARY + summary.id);
      }
    },
  };
}
