import type { Place, Route, Stay, Trip } from '../types.ts';
import { buildSegmentIndex } from '../geo/index.ts';
import { matchPlaces } from '../route/matches.ts';
import { bedSearch } from '../engines/day-beds.ts';
import { chooseStops, withStops } from '../route/day-stops.ts';
import { sampleGrid } from '../route/grid.ts';
import { MAX_RIDING_DAYS, planStages, ridingDaysFor, type RidingPace } from '../route/stages.ts';
import { emptyBudget } from '../route/trip-budget.ts';
import { goodDate, addDaysIso } from '../answers/time.ts';

export type Wishes = { month?: number; days?: number; stay?: Stay; cheap?: boolean; arrive?: boolean };
type Preferences = RidingPace & Pick<Trip, 'stay' | 'campWaterL' | 'startTime'>;

// A preview has no storage identity. Only acceptance creates a journey id.
// Keep money in the same integer hundredths as the trip budget editor.
export function journeyPreview(route: Route, preferences: Preferences, request: Wishes & { date: string; back: string }, places: Place[]) {
  const { flatKph, pace, startTime, campWaterL } = preferences;
  const { date, arrive, back, cheap, stay = preferences.stay } = request;
  const recommended = ridingDaysFor(route, flatKph, pace);
  const count = request.days ?? recommended;
  if (!Number.isInteger(count) || count < 1 || count > MAX_RIDING_DAYS || !goodDate(date) || !goodDate(addDaysIso(date, count - 1)))
    throw RangeError('journey');

  const base = [...planStages(route, { flatKph, pace, nights: count - 1 })];
  places = places.filter(p => !['no', 'private'].includes(p.tags['access'] ?? ''));
  const matches = matchPlaces(places, route, buildSegmentIndex(route));
  const stops = chooseStops(route, base, places, matches, stay);
  const stages = withStops(route, base, stops, flatKph);
  const { choices } = bedSearch(places, matches, stay);
  const sources = new Map(places.map(p => [p.id, p]));
  const days = stages.map((s, i) => {
    const middle = (s.startKm + s.endKm) / 2;
    const supplies = matches.filter(m => m.km > s.startKm && m.km <= s.endKm)
      .sort((a, b) => Math.abs(a.km - middle) - Math.abs(b.km - middle));
    const find = (kind: 'water' | 'shop') => {
      const match = supplies.find(m => {
        const p = sources.get(m.placeId)!;
        return p.kind === kind && (kind === 'shop' || p.waterClass === 'A');
      });
      return match && { ...match, name: sources.get(match.placeId)!.name };
    };
    return { stage: s, date: addDaysIso(date, i), water: find('water'), shop: find('shop'),
      beds: i + 1 === count ? [] : choices(base[i]!, false).slice(0, 2) };
  });
  const trip: Trip = {
    departureDate: date, flatKph, pace, stay, startTime, campWaterL, stops,
    route: { ...route, stages, sampleGrid: sampleGrid(route, route.climbs, stages) },
    journey: { id: 'preview', days: days.map(({ beds }, i) => ({
      id: String(i + 1), ride: true, arriveBy: arrive && !i ? 'train' : undefined,
      returnBy: back === 'rail' && i + 1 === count ? 'train' : undefined,
      night: beds[0] && { placeId: beds[0].placeId, name: beds[0].name.slice(0, 160), by: 'auto', status: 'suggested',
        kind: beds[0].kind === 'campsite' ? 'camping' : 'accommodation' },
    })) },
  };
  const budget = emptyBudget();
  budget.plan.food = cheap ? 1500 : 2500;
  budget.plan.night = stay === 'camping' ? 1500 : stay === 'mixed' ? 3500 : 5500;
  return { trip, budget, days, recommended };
}
