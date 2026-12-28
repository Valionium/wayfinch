import type { Route, Stage } from '../types.ts';
import { sampleGrid } from './grid.ts';
import { nightsFor, planStages, stagesEndingAt, type Pace } from './stages.ts';

export type PlanSettings = { flatKph: number; pace: Pace; nights: number | null; keepEnds?: Stage[] };

/** The route with its days and forecast grid, as Get ready offline makes them. Nights not chosen: the stage model's suggestion. */
export function planned(route: Route, o: PlanSettings): Route {
  const nights = o.nights ?? nightsFor(route, o.flatKph, o.pace);
  const stages = o.keepEnds ? stagesEndingAt(route, o.keepEnds.slice(0, -1).map(s => s.endKm), o.flatKph)
    : [...planStages(route, { flatKph: o.flatKph, pace: o.pace, nights })];
  return { ...route, stages, sampleGrid: sampleGrid(route, route.climbs, stages) };
}
