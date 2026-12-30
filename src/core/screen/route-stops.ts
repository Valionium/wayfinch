// The stops on Trip's height profile (guided Trip design §6): Ahead's strip icon rule run for each day of the stage plan, on the
// morning of that day at its start, and the days joined, so every icon on the profile is one Ahead's strip would show that day.
// Pure: the inputs are the very ScreenInputs Ahead reads, and the clock is theirs.
import { instantAt, localIsoDate } from '../answers/time.ts';
import { zoneLookupOf } from '../engines/tripday.ts';
import { startOn, travel } from '../route/travel.ts';
import type { ScreenInputs } from '../types.ts';
import { buildScreen } from './screen.ts';
import type { StripIcon } from './screen.ts';
import { tourCheck, type TourCheck } from './tour-check.ts';
import { observe, type Review } from './plan-changes.ts';

/** A strip icon with the name of the place it stands for, when that place has one. */
export type RouteStop = StripIcon & { label: string | null; spot?: { lat: number; lon: number; name: string | null } };

const HOUR_MS = 3_600_000;

export type Report = (check: TourCheck | null, review?: Review) => void;
/** For a day plan, keep the full itinerary and its dates, but check only that day's morning. */
export function routeStops(i: ScreenInputs, report?: Report, onlyDay?: number): RouteStop[] {
  const { trip } = i;
  const zone = zoneLookupOf(i.routeZones);
  const first = trip.departureDate ?? localIsoDate(i.now, zone(0).timeZone);
  const calendar = travel({ ...trip, departureDate: first });
  const stages = trip.route.stages.length > 0 ? trip.route.stages : [{ startKm: 0 }];
  const out: RouteStop[] = [];
  const byId = new Map(i.places.map((p) => [p.id, p]));
  const check = report && trip.departureDate ? tourCheck(i.now) : null;
  const review: Review | undefined = check && onlyDay === undefined ? { inputs: i, days: [], schedules: [] } : undefined;
  // The name of the place the icon stands for: matched at its very kilometre, and named by the card the icon opens at that
  // kilometre. Two places at one kilometre (both clamped to a bend's corner) each keep their own name (review of PR 73, I5).
  const names = new Map(i.places.filter((p) => typeof p.name === 'string' && p.name.trim() !== '').map((p) => [p.id, p.name!.trim()]));
  const nameAt = (km: number, said: string): string | null => {
    for (const m of i.matches) {
      const name = Math.abs(m.km - km) < 1e-6 ? names.get(m.placeId) : undefined;
      if (name !== undefined && said.includes(name)) return name;
    }
    return null;
  };
  stages.forEach((stage, k) => {
    if (onlyDay !== undefined && k + 1 !== onlyDay) return;
    const date = calendar.date(calendar.index(k + 1))!;
    // The morning of that day, an hour before the daily start, with no position: the day the stage plan gives, from its start.
    const now = new Date(instantAt(date, startOn(trip, date), zone(stage.startKm).timeZone).getTime() - HOUR_MS);
    const { screen, parts } = buildScreen({
      ...i, trip: { ...trip, departureDate: first }, now, positions: [], dayStarts: [], planTomorrow: null, routeEndDate: null,
    });
    check?.consider(k + 1, date, parts.leave, parts.lb);
    if (review) observe(review, k, parts);
    for (const icon of screen.strip.icons) {
      if (out.some((o) => o.kind === icon.kind && o.km === icon.km)) continue;
      const card = screen.cards[icon.opens as keyof typeof screen.cards];
      const at = (stamp: { km?: number } | null): boolean => typeof stamp?.km === 'number' && Math.abs(stamp.km - icon.km) < 1e-6;
      const said = card ? [...(at(card.stamp) ? [card.title, card.detail] : []), ...card.items.filter((x) => at(x.stamp)).flatMap((x) => [x.label, x.detail ?? ''])].join(' | ') : '';
      // Only offer the exact place behind a recommendation. Two nearby places can share a kilometre.
      const target = icon.kind === 'water' ? [parts.targets?.s1, parts.targets?.s2]
        .find((t) => t?.kind === 'place' && t.km === icon.km) : null;
      const idea = icon.kind === 'food' && parts.ideas ? [parts.ideas.title, ...parts.ideas.timeline, parts.ideas.nearestOpen]
        .find((s) => s?.km === icon.km && s.placeId) : null;
      const site = target?.kind === 'place' ? target.place : idea?.placeId ? byId.get(idea.placeId) : null;
      const spot = site ? { lat: site.lat, lon: site.lon, name: site.name?.trim() || null } : undefined;
      out.push({ ...icon, label: nameAt(icon.km, said), spot });
    }
  });
  const result = check?.result() ?? null;
  if (review?.days.length === stages.length) report?.(result, review);
  else report?.(result);
  return out.sort((a, b) => a.km - b.km);
}
