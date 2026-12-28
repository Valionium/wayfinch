import { journeyFields } from '../core/route/journey-record.ts';
import type { Climb, Route, RoutePoint, Stage, Trip } from '../core/types.ts';
import { stopsOf } from './trip-stops.ts';

// Only the plan belongs in a backup or personal library, never the rider's progress.
const pointOf = ({ lat, lon, ele, km, break: gap }: RoutePoint): RoutePoint =>
  gap === true ? { lat, lon, ele, km, break: true } : { lat, lon, ele, km };
const stageOf = ({ day, startKm, endKm, ridingHours, ascentM }: Stage): Stage => ({ day, startKm, endKm, ridingHours, ascentM });
const climbOf = ({ startKm, topKm, gainM, avgGradePct, steepest500mPct }: Climb): Climb => ({ startKm, topKm, gainM, avgGradePct, steepest500mPct });
export const trackOf = ({ points, climbs }: Pick<Route, 'points' | 'climbs'>) => ({ points: points.map(pointOf), climbs: climbs.map(climbOf) });
export const routeOf = (r: Route): Route => ({
  ...(r.gpxStops?.length ? { gpxStops: r.gpxStops.map(({ name, lat, lon }) => ({ name, lat, lon })) } : {}),
  id: r.id, name: r.name, points: r.points.map(pointOf), lengthKm: r.lengthKm, ascentM: r.ascentM,
  stages: r.stages.map(stageOf), climbs: r.climbs.map(climbOf), source: r.source, sampleGrid: r.sampleGrid, hash: r.hash,
});
export const tripOf = (t: Trip): Trip => {
  const stops = stopsOf(t);
  return {
    ...journeyFields(t), route: routeOf(t.route), departureDate: t.departureDate, startTime: t.startTime, flatKph: t.flatKph, stay: t.stay, campWaterL: t.campWaterL,
    ...(t.pace === undefined ? {} : { pace: t.pace }), ...(stops ? { stops } : {}),
  };
};
