import { stagesEndingAt } from '../core/route/day-stops.ts';
import { GPX_MAX_BYTES, GPX_MAX_POINTS, GPX_MAX_SECTIONS, type RawPoint } from '../core/route/gpx.ts';
import { sampleGrid } from '../core/route/grid.ts';
import { buildRoute } from '../core/route/profile.ts';
import { isSectionBreak } from '../core/route/sections.ts';
import type { Trip } from '../core/types.ts';
import type { Group } from '../core/route/group.ts';
import { checkedGroup } from './trip-group.ts';
import { goodDate, settingProblem, tripProblem, type Settings } from './rules.ts';

export const PROPOSAL_LIMIT = GPX_MAX_BYTES;
export type Proposal = { trip: Trip; note: string; group?: Group };

// A deliberate allowlist. No stored route name, stop names, journals, packing,
// budget, device or rider record goes into a proposal.
export function proposalText(trip: Trip, title: string, note: string, group?: Group): string {
  const { route, startTime, departureDate, flatKph, pace } = trip;
  if (!title.trim() || title.length > 100 || note.length > 500 || !route.stages.length || tripProblem(trip)) throw Error();
  const text = JSON.stringify({
    app: 'wayfinch', kind: 'trip-proposal', v: 1, title: title.trim(), note: note.trim(), startTime, departureDate, flatKph, pace,
    ...(group ? { group: checkedGroup(group) } : {}),
    ends: route.stages.slice(0, -1).map((s) => s.endKm),
    points: route.points.map((p, i, list) => {
      const prev = list[i - 1];
      const gap = prev && isSectionBreak(prev, p);
      return gap ? [p.lat, p.lon, p.ele, true] : [p.lat, p.lon, p.ele];
    }),
  });
  if (new TextEncoder().encode(text).length > PROPOSAL_LIMIT) throw Error();
  return text;
}

// Treat a proposal like an unknown GPX. Recompute the route, hash, climbs,
// stage hours and forecast grid. A file cannot set the recipient's preferences.
export async function readProposal(text: string, settings: Settings): Promise<Proposal> {
  if (text.length > PROPOSAL_LIMIT) throw Error();
  const p = JSON.parse(text);
  if (p?.app !== 'wayfinch' || p.kind !== 'trip-proposal' || p.v !== 1 || typeof p.title !== 'string' ||
      !p.title.trim() || p.title.length > 100 || typeof p.note !== 'string' || p.note.length > 500 ||
      settingProblem('startTime', p.startTime) || settingProblem('flatKph', p.flatKph) ||
      (p.pace !== undefined && settingProblem('pace', p.pace)) ||
      (p.departureDate !== null && !goodDate(p.departureDate)) ||
      !Array.isArray(p.points) || p.points.length < 2 || p.points.length > GPX_MAX_POINTS ||
      !Array.isArray(p.ends) || settingProblem('nights', p.ends.length)) throw Error();
  const points: RawPoint[] = [];
  let segments = 1;
  for (const row of p.points) {
    if (!Array.isArray(row) || !(row.length === 3 || (row.length === 4 && row[3] === true))) throw Error();
    const [lat, lon, ele, gap] = row;
    if (!Number.isFinite(lat) || Math.abs(lat) > 90 || !Number.isFinite(lon) || Math.abs(lon) > 180 ||
        (ele !== null && (!Number.isFinite(ele) || ele < -500 || ele > 10000)) ||
        (gap && (!points.length || ++segments > GPX_MAX_SECTIONS))) throw Error();
    points.push({ lat, lon, ele, ...(gap ? { break: true as const } : {}) });
  }
  const route = await buildRoute(points, p.title.trim(), 'gpx');
  if (!(route.lengthKm > 0) || !Number.isFinite(route.lengthKm)) throw Error();
  let last = 0;
  for (const end of p.ends) {
    if (!Number.isFinite(end) || end <= last || end >= route.lengthKm) throw Error();
    last = end;
  }
  route.stages = stagesEndingAt(route, p.ends, p.flatKph);
  if (route.stages.length !== p.ends.length + 1) throw Error();
  route.sampleGrid = sampleGrid(route, route.climbs, route.stages);
  const trip: Trip = { route, departureDate: p.departureDate, startTime: p.startTime, flatKph: p.flatKph,
    pace: p.pace ?? settings.pace, stay: settings.stay, campWaterL: settings.campWaterL };
  if (tripProblem(trip)) throw Error();
  return { trip, note: p.note.trim(), ...(p.group !== undefined ? { group: checkedGroup(p.group) } : {}) };
}
