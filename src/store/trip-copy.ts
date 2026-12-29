import type { Trip } from '../core/types.ts';
import { validJourney } from '../core/route/journey-record.ts';
import { DEFAULT_SETTINGS, tripProblem } from './rules.ts';
import { type Checklist, validChecklist } from './packing-list.ts';
import { tripOf } from './trip-record.ts';
import { stopsOf } from './trip-stops.ts';
import { PROPOSAL_LIMIT, proposalText, readProposal } from './proposal.ts';
import { checkedBattery } from './trip-battery.ts';
import { checkedFood } from './trip-meals.ts';

type Options = { meals?: ReturnType<typeof checkedFood>; battery?: ReturnType<typeof checkedBattery> };
const bytes = (s: string) => new TextEncoder().encode(s);

// Reuse the GPX-equivalent proposal representation, never the active database
// or a full backup. Neither current position nor offline status is portable.
export function copyText(source: Trip, list: Checklist, at: string, personal: boolean, options: Options = {}) {
  const trip = tripOf(source);
  const route = JSON.parse(proposalText(trip, trip.route.name.slice(0, 100), ''));
  const { days } = trip.journey ?? {};
  const checklist = validChecklist(list);
  if (!checklist) throw Error();
  if (!personal) {
    for (const { night } of days ?? []) if (night) {
      delete night.name;
      delete night.contact;
      delete night.note;
    }
    for (const s of trip.stops?.days ?? []) s.name = s.town = null;
    for (const item of checklist.extra) item.name = '•';
    for (const item of checklist.manifest?.rows ?? []) if (item.id.startsWith('x_') || item.row.startsWith('own-')) item.name = '•';
  }
  for (const s of trip.stops?.days ?? []) { delete s.closed; delete s.was; }
  const km = trip.route.lengthKm;
  const text = JSON.stringify({ app: 'wayfinch', kind: 'private-trip', v: 1, at, personal,
    route, days, stay: trip.stay, campWaterL: trip.campWaterL, checklist,
    stops: trip.stops && { ...trip.stops, routeId: undefined },
    gpxStops: personal ? trip.route.gpxStops : undefined,
    meals: options.meals && checkedFood(options.meals, km), battery: options.battery && checkedBattery(options.battery, km) });
  if (bytes(text).length > PROPOSAL_LIMIT) throw Error();
  return text;
}

export async function previewCopy(text: string) {
  if (text.length > PROPOSAL_LIMIT || bytes(text).length > PROPOSAL_LIMIT) throw Error();
  const p = JSON.parse(text);
  if (p?.app !== 'wayfinch' || p.kind !== 'private-trip' || p.v !== 1 || typeof p.personal !== 'boolean'
    || typeof p.at !== 'string' || new Date(p.at).toISOString() !== p.at || p.route?.group !== undefined) throw Error();
  const { trip } = await readProposal(JSON.stringify(p.route), DEFAULT_SETTINGS);
  const { route } = trip;
  trip.stay = p.stay;
  trip.campWaterL = p.campWaterL;
  trip.journey = { id: 'preview', days: p.days };
  if (!validJourney(trip, route.stages.length)) throw Error();
  if (p.gpxStops !== undefined) route.gpxStops = p.gpxStops;
  if (p.stops !== undefined) {
    const stops = stopsOf({ route, stops: { ...p.stops, routeId: route.id } });
    if (!stops || stops.days.length > 30 || stops.days.some((s, i) => s.km < 0 || s.km > route.lengthKm ||
      (s.placeId?.length ?? 0) > 200 || s.km < (stops.days[i - 1]?.km ?? 0))) throw Error();
    trip.stops = stops;
  }
  const checklist = validChecklist(p.checklist);
  if (!checklist || tripProblem(trip)) throw Error();
  const meals = p.meals === undefined ? undefined : checkedFood(p.meals, route.lengthKm);
  const battery = p.battery === undefined ? undefined : checkedBattery(p.battery, route.lengthKm);
  // Canonical data is the identity. A download timestamp isn't an edit.
  const canonical = copyText(trip, checklist, '', p.personal, { meals, battery });
  const digest = new Uint8Array(await crypto.subtle.digest('SHA-256', bytes(canonical)));
  trip.journey.id = 'copy-' + Array.from(digest, b => b.toString(16).padStart(2, '0')).join('');
  const clean = JSON.parse(canonical);
  trip.journey.days = clean.days;
  trip.route.gpxStops = clean.gpxStops;
  if (clean.stops) trip.stops = { ...clean.stops, routeId: route.id };
  return { trip: tripOf(trip), checklist: clean.checklist as Checklist, meals, battery, at: p.at as string, personal: p.personal as boolean };
}

export type TripCopy = Awaited<ReturnType<typeof previewCopy>>;
