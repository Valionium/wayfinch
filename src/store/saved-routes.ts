import { routeHash } from '../core/route/hash.ts';
import type { Route } from '../core/types.ts';
import { TR } from '../core/wording/en-trip.ts';
import { RefusedError } from './changed.ts';
import { inTx } from './db.ts';
import type { Tx } from './db.ts';
import { routeProblem } from './rules.ts';

// Keep the list separate so reading it doesn't load all the route points.
// Neither prefix belongs to the active trip's route data in meta.
export const SUMMARY = 'saved-route-summary:';
export const ROUTE = 'saved-route:';

export type SavedRouteSummary = { id: string; name: string; lengthKm: number; savedAt: number };
export type SavedRouteWrite = { apply: (tx: Tx) => Promise<void>; existing?: boolean };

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
    // Trip preparation can fill in missing heights. The same line still belongs to the same entry.
    const id = await routeHash(route.points.map((point) => ({ ...point, ele: null })));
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
        if (!updateStops && await meta.getKey(ROUTE + summary.id)) continue;
        await meta.put(route, ROUTE + summary.id);
        await meta.put(summary, SUMMARY + summary.id);
      }
    },
  };
}
