// The profile, daily rows and stop positions are only used by the lazy summary and map.
import { travel } from '../../core/route/travel.ts';
import { isSectionBreak, trackParts } from '../../core/route/sections.ts';
import { shownAscentM } from '../../core/route/stages.ts';
import type { Route, Trip } from '../../core/types.ts';
import { showKm, W } from '../../core/wording/en.ts';
import type { TRIP_SUMMARY_WORDS } from '../../core/wording/en-trip-summary.ts';
import { fillText, type Translate } from '../../core/wording/template.ts';
import type { AppLanguage } from '../language.ts';
import { thousands } from './model.ts';

export type Profile = { path: string; areaPath: string; minM: number; maxM: number };
const PROFILE_W = 300;
const PROFILE_H = 72;
const PROFILE_POINTS = 120;

/** About 120 samples plus both ends of each section; null while any height is unknown. */
function drawnPoints(route: Route): { picked: Route['points']; lo: number; hi: number; y: (ele: number) => number } | null {
  const pts = route.points;
  if (pts.length < 2 || route.lengthKm <= 0) return null;
  const step = Math.max(1, Math.ceil(pts.length / PROFILE_POINTS));
  const picked: Route['points'] = [];
  // A GPX can have 200,000 points, more arguments than a single Math.min/max call can take.
  let lo = Infinity;
  let hi = -Infinity;
  for (let i = 0; i < pts.length; i++) {
    const p = pts[i]!;
    if (p.ele === null) return null;
    lo = Math.min(lo, p.ele);
    hi = Math.max(hi, p.ele);
    const previous = pts[i - 1];
    if (previous && isSectionBreak(previous, p)) {
      if (picked.at(-1) !== previous) picked.push(previous);
      picked.push(p);
    } else if (i % step === 0 || i === pts.length - 1) picked.push(p);
  }
  const span = Math.max(hi - lo, 20);
  return { picked, lo, hi, y: (ele) => PROFILE_H - ((ele - lo) / span) * (PROFILE_H - 4) - 2 };
}

/** The heights along the route as a line in a 300 x 72 box; null while any height is unknown. */
export function profileOf(route: Route): Profile | null {
  const d = drawnPoints(route);
  if (!d) return null;
  const x = (km: number) => ((km / route.lengthKm) * PROFILE_W).toFixed(1);
  let path = '';
  let areaPath = '';
  for (const section of trackParts({ points: d.picked })) {
    const line = section.map((p, i) => `${i === 0 ? 'M' : 'L'}${x(p.km)},${d.y(p.ele!).toFixed(1)}`).join('');
    path += line;
    // Close the map shading under this section only, down to the baseline at each end.
    areaPath += `${line}V${PROFILE_H}H${x(section[0]!.km)}Z`;
  }
  return { path, areaPath, minM: Math.round(d.lo), maxM: Math.round(d.hi) };
}

/**
 * Where the drawn profile line is at a kilometre, in the profile's 300 x 72 box: between the very points the path is drawn
 * through, so a stop's icon sits on the line as drawn (TRIP-STOPS; review of PR 73, M1). Null while any height is unknown.
 */
export function profileY(route: Route, km: number): number | null {
  const d = drawnPoints(route);
  if (!d) return null;
  const pts = d.picked;
  let after = pts.findIndex((p) => p.km >= km);
  if (after <= 0) after = after === 0 ? 1 : pts.length - 1;
  const [a, b] = [pts[after - 1]!, pts[after]!];
  const t = b.km > a.km ? Math.max(0, Math.min(1, (km - a.km) / (b.km - a.km))) : 0;
  return d.y(a.ele! + (b.ele! - a.ele!) * t);
}

export const PROFILE_BOX = { w: PROFILE_W, h: PROFILE_H };

export type Summary = {
  name: string; distance: string; climbing: string; profile: Profile | null;
  stages: { text: string; detail: string }[]; note: string | null;
};

export function summaryOf(trip: Trip, options: { day1LeaveBy: string | null; km?: typeof showKm; say?: Translate; lang?: AppLanguage; words: typeof TRIP_SUMMARY_WORDS }): Summary {
  const { words, day1LeaveBy, km = showKm, say = fillText, lang = 'en' } = options;
  const { route } = trip;
  const c = travel(trip);
  const german = lang === 'de';
  const count = german ? (value: number) => thousands(value).replaceAll(',', '.') : thousands;
  return {
    name: route.name,
    distance: W.appTripDistance(km(route.lengthKm)),
    climbing: route.ascentM === null ? say(words.appTripClimbingUnknown) : say(words.appTripClimbing, count(route.ascentM)),
    profile: profileOf(route),
    stages: route.stages.map((stage) => {
      const row = say(words.appTripDayRow, c.index(stage.day) + 1, km(stage.endKm - stage.startKm));
      const hours = (Math.round(stage.ridingHours * 10) / 10).toFixed(1);
      const time = german ? hours.replace('.', ',') : hours;
      const detail = stage.ascentM === null ? say(words.appTripDayDetail, time) : say(words.appTripDayDetailUp, time, count(shownAscentM(stage.ascentM)));
      if (stage.day !== 1 || !day1LeaveBy) return { text: row, detail };
      const leaveBy = german && day1LeaveBy.startsWith('about ') ? say('about %1', day1LeaveBy.slice(6)) : day1LeaveBy;
      return { text: `${row} · ${say(words.appTripDayLeaveBy, leaveBy)}`, detail };
    }),
    note: route.ascentM === null ? say(words.appTripByDistance) : null,
  };
}
