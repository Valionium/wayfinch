// A place to sleep near each day's end, for Trip's days (owner, 9 Nov 2026: the days were split into equal thirds "without
// looking for towns or hotels where you could stop"). The days stay the stage model's: stage ends are the equal-effort split
// points, the same as in the bag planner (spec §6.2, Stages), and every card reads them. This only names, for each day but the
// last, the saved sleep place that suits the end best, and the town by it; with none near, the nearest town, or nothing.
import { addDaysIso } from '../answers/time.ts';
import { haversineKm } from '../geo/haversine.ts';
import type { Km, Place, PlaceHours, RouteMatch, Route, Stay } from '../types.ts';
import { nightOf } from './sleep.ts';
import { hoursIndex } from './place-index.ts';
import { W } from '../wording/en.ts';

/** At most this far before or after a day's planned end, along the route. */
export const BED_WINDOW_KM = 10;
const MIN_WINDOW_KM = 3;
const WINDOW_SHARE = 0.1;
/** A town counts as the bed's when it lies this close. */
const TOWN_NEAR_KM = 3;
/** A detour is ridden like the route, there and onwards (spec §6.2, Arrival at a place: 1.3 × offRouteM one way). */
const DETOUR_FACTOR = 1.3;

export type DayBed = {
  day: number; endKm: Km; last: boolean;
  /** The sleep place that suits the end best, or null when none lies in the window. */
  bed: BedChoice | null;
  /** Without a bed: the town nearest the end in the window, if any. */
  town: { name: string; km: Km } | null;
};

/** Campsites, lodging and huts: never a lean-to, a basic hut or a weather shelter (spec §6.8). */
const BED_KINDS = new Set<Place['kind']>(['campsite', 'lodging', 'hut']);
const LODGING_WORDS = new Map<string, string>([
  ['hostel', W.sleepWordHostel], ['guest_house', W.sleepWordGuestHouse], ['hotel', W.sleepWordHotel], ['motel', W.sleepWordMotel],
]);
const named = (p: Place): string | null => (typeof p.name === 'string' && p.name.trim() !== '' ? p.name.trim() : null);
function nameOf(p: Place): string {
  const own = named(p);
  if (own) return own;
  if (p.kind === 'campsite') return W.sleepWordCampsite;
  if (p.kind === 'hut') return W.sleepWordHut;
  return LODGING_WORDS.get(p.tags['tourism'] ?? '') ?? W.sleepWordLodging;
}

/** 0 for the kind the trip's stay asks for first, 1 otherwise; a mixed stay takes any. */
function stayRank(kind: Place['kind'], stay: Stay): number {
  if (stay === 'camping') return kind === 'campsite' ? 0 : 1;
  if (stay === 'accommodation') return kind === 'campsite' ? 1 : 0;
  return 0;
}

export const windowKm = (dayKm: Km): Km => Math.min(BED_WINDOW_KM, Math.max(MIN_WINDOW_KM, dayKm * WINDOW_SHARE));

/**
 * The night each day ends on, to judge its beds as the Sleep card judges them (review of PR 98, I1): a place closed that night,
 * for the season or by its prepared hours, is no place to end the day. Unknown stays allowed, as on the card. No date: no judging.
 */
export type Nights = { departureDate: string | null; hours: PlaceHours[]; dates?: (string | null)[] };
const NO_NIGHTS: Nights = { departureDate: null, hours: [] };

/** A sleep place near a day's planned end, as the rider may choose it. */
export type BedChoice = { placeId: string; name: string; km: Km; offRouteM: number; kind: Place['kind']; town: string | null };

type Pass = { place: Place; km: Km; offRouteM: number };
function passesOf(places: Place[], matches: RouteMatch[]): { beds: Pass[]; towns: Pass[] } {
  const byId = new Map(places.map((p) => [p.id, p]));
  const beds: Pass[] = [], towns: Pass[] = [];
  for (const m of matches) {
    const place = byId.get(m.placeId);
    if (!place) continue;
    if (BED_KINDS.has(place.kind)) beds.push({ place, km: m.km, offRouteM: m.offRouteM });
    else if (place.kind === 'settlement' && named(place) !== null) towns.push({ place, km: m.km, offRouteM: m.offRouteM });
  }
  return { beds, towns };
}
const byId = (a: Place, b: Place): number => (a.id < b.id ? -1 : a.id > b.id ? 1 : 0);
const costAt = (endKm: Km) => (x: { km: Km; offRouteM: number }): number => Math.abs(x.km - endKm) + (DETOUR_FACTOR * x.offRouteM) / 1000;

/** Whether a place is closed on the night day `day` ends, as the Sleep card judges it. No date: never. */
export function closedThatNight(place: Place, day: number, nights: Nights): boolean {
  return !openOn(nights, day)(place);
}

/** Open that night, or not known to be closed. */
function openOn(nights: Nights, day: number): (place: Place) => boolean {
  if (nights.departureDate === null) return () => true;
  const hoursOf = hoursIndex(nights);
  const date = nights.dates?.[day - 1] ?? addDaysIso(nights.departureDate, day - 1);
  return (place) => nightOf(place, hoursOf(place.id), date, place.timeZone).state !== 'closed';
}

type End = { day: number; startKm: Km; endKm: Km };

// Build the pass lists once for the whole plan. Only the picker needs a town for every candidate.
export function bedSearch(places: Place[], matches: RouteMatch[], stay: Stay, nights: Nights = NO_NIGHTS) {
  const { beds, towns } = passesOf(places, matches);
  const choices = (s: End, firstOnly: boolean): BedChoice[] => {
    const w = windowKm(s.endKm - s.startKm);
    const cost = costAt(s.endKm);
    const open = openOn(nights, s.day);
    const ranked = beds.filter(x => Math.abs(x.km - s.endKm) <= w + 1e-9 && open(x.place))
      .sort((a, b) => stayRank(a.place.kind, stay) - stayRank(b.place.kind, stay) || cost(a) - cost(b) || byId(a.place, b.place));
    return (firstOnly ? ranked.slice(0, 1) : ranked).map((x) => {
      let near: Place | undefined;
      let best = TOWN_NEAR_KM;
      for (const t of towns) {
        const distance = haversineKm(t.place, x.place);
        if (distance <= best && (distance < best || !near || byId(t.place, near) < 0) && named(t.place) !== named(x.place)) {
          near = t.place;
          best = distance;
        }
      }
      return { placeId: x.place.id, name: nameOf(x.place), km: x.km, offRouteM: x.offRouteM, kind: x.place.kind, town: near ? named(near) : null };
    });
  };
  return { towns, choices };
}

/** The sleep places near a day's planned end that are not closed that night, best first: the trip's stay first, then nearest. */
export function candidatesNear(s: End, places: Place[], matches: RouteMatch[], stay: Stay, nights: Nights = NO_NIGHTS): BedChoice[] {
  return bedSearch(places, matches, stay, nights).choices(s, false);
}

export function dayBeds(route: Route, places: Place[], matches: RouteMatch[], stay: Stay, nights: Nights = NO_NIGHTS): DayBed[] {
  const { towns, choices } = bedSearch(places, matches, stay, nights);
  const last = route.stages.length;
  return route.stages.map((s) => {
    const base = { day: s.day, endKm: s.endKm, last: s.day === last };
    if (s.day === last) return { ...base, bed: null, town: null };
    const best = choices(s, true)[0];
    if (best) return { ...base, bed: best, town: null };
    const w = windowKm(s.endKm - s.startKm);
    const cost = costAt(s.endKm);
    const town = towns.filter((x) => Math.abs(x.km - s.endKm) <= w + 1e-9).sort((a, b) => cost(a) - cost(b) || byId(a.place, b.place))[0];
    return { ...base, bed: null, town: town ? { name: named(town.place)!, km: town.km } : null };
  });
}
