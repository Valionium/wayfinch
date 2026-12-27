// A GPX file or a router's line as a route (spec section 3.3): only Add a route and Plan from A to B need it, so it is not in the
// first screen (TRIP-GUIDED-FIRST).
import { clipGpxName, gpxSteps } from '../../core/route/gpx.ts';
import type { RawPoint, XmlDocLike } from '../../core/route/gpx.ts';
import { buildRoute } from '../../core/route/profile.ts';
import type { Route } from '../../core/types.ts';
import { TF } from '../../core/wording/en-trip-fields.ts';

const stem = (fileName: string): string => clipGpxName(fileName.replace(/^.*[\\/]/, '').replace(/\.[^.]*$/, '').trim(), 60);

export type GpxStep = 'checking' | number | 'profile';

/**
 * A GPX file as a route with no days yet. Throws GpxError with the reason's own plain message for a file that can't be used.
 * `hadHeights` is whether every point came with a height; if not, Get ready offline looks them up.
 */
export async function routeFromGpx(
  text: string, fileName: string, parseXml: (s: string) => XmlDocLike, progress?: (step: GpxStep) => Promise<void>,
): Promise<{ route: Route; hadHeights: boolean; skippedStops: number }> {
  if (progress) await progress('checking');
  const steps = gpxSteps(text, parseXml);
  let step = steps.next();
  while (!step.done) {
    if (progress) await progress(step.value);
    step = steps.next();
  }
  const parsed = step.value;
  if (progress) await progress('profile');
  const raw: RawPoint[] = parsed.points;
  const route = await buildRoute(raw, parsed.name || stem(fileName) || TF.appTripUnnamed, 'gpx');
  if (parsed.stops.length) route.gpxStops = parsed.stops;
  return { route, hadHeights: route.points.every((p) => p.ele !== null), skippedStops: parsed.skippedStops };
}

/** A router's line as a route: the very building a GPX file goes through, with all its points. */
export const routeFromPoints = (raw: RawPoint[], name: string): Promise<Route> => buildRoute(raw, name, 'planned');
