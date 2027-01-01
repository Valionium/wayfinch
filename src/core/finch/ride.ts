import { addDaysIso, formatHm, formatRainOnset, localIsoDate } from '../answers/time.ts';
import { routeZoneAt } from '../engines/leaveby.ts';
import { climbingBetween, usableFlatKph } from '../engines/pace.ts';
import { startOn, travel } from '../route/travel.ts';
import { buildScreen } from '../screen/screen.ts';
import type { ScreenInputs } from '../types.ts';
import type { Selection } from './stages.ts';

export type Bags = { count: number; kg: number; kitL?: number; mountedL?: number; over: boolean; alternative?: string[]; estimated?: boolean };
export type Facts = ReturnType<typeof rideFacts>;

// Use the same schedule, coverage and weather windows as En route. Neither raw
// coordinates nor user text nor any source records belong in the conversation.
export function stageFacts({ trip }: ScreenInputs) {
  const calendar = travel(trip);
  return trip.route.stages.map(s => ({
    date: calendar.date(calendar.index(s.day)), number: s.day,
    km: s.endKm - s.startKm, up: s.ascentM, hours: s.ridingHours,
  }));
}

// Compare the values shown to the rider. Follow-ups and stage answers
// share the same rounding and ties without loading the query grammar again.
export const rounded = (stages: ReturnType<typeof stageFacts>) => stages.map(s => ({ ...s, km: Math.round(s.km * 10) / 10,
  minutes: Math.round(s.hours * 60), up: s.up === null ? null : Math.round(s.up) }));

export function ranked(rows: ReturnType<typeof rounded>, metric: NonNullable<Selection['metric']>, low?: boolean) {
  if (metric === 'up' && rows.some(s => s.up === null)) return [];
  const best = (low ? Math.min : Math.max)(...rows.map(s => s[metric]!));
  return rows.filter(s => s[metric] === best);
}

export function selectedStages(stages: ReturnType<typeof stageFacts>, selection: Selection) {
  const { numbers, metric, low } = selection;
  return numbers ?? (metric ? ranked(rounded(stages), metric, low).map(s => s.number) : stages.map(s => s.number));
}

export function uniqueStage(stages: ReturnType<typeof stageFacts>, selection?: Selection) {
  if (!selection || !selection.numbers && !selection.metric) return;
  const chosen = selectedStages(stages, selection);
  return chosen.length === 1 ? chosen[0] : undefined;
}

export function rideFacts(input: ScreenInputs, bags: Bags | null) {
  const { trip, now } = input;
  const { route } = trip;
  const today = localIsoDate(now, routeZoneAt(input, 0));
  const stages = stageFacts(input);
  const tomorrow = addDaysIso(today, 1);
  const next = stages.find(d => d.date === tomorrow);
  const plan = { today, km: route.lengthKm, usual: trip.startTime, start: startOn(trip, tomorrow), next, stages, bags };
  const { screen, parts, faults } = buildScreen({ ...input, planTomorrow: null });
  const { cards, ride: r } = screen;
  const { schedule, position, targets, forecast, windows } = parts;
  const stage = stages.find(s => s.date === today);
  if (!stage || faults.length || r.pause || r.noRide || r.date !== today ||
    !(r.stopKm > r.startKm) || !['before-ride', 'riding'].includes(r.phase)) return { ...plan, day: null };
  const end = schedule.atKm(r.stopKm);
  const zone = routeZoneAt(input, r.stopKm);
  const fix = position && localIsoDate(position.at, routeZoneAt(input, 0)) === today ? position.at : null;
  const live = !!fix;
  const arrival = usableFlatKph(trip.flatKph) && end >= now && (r.phase !== 'riding' || live) && localIsoDate(end, zone) === today
    ? formatHm(end, zone) : null;
  const water = targets?.s1;
  const ahead = windows.filter(w => w.toKm >= r.startKm && w.fromKm <= r.stopKm);
  const wet = ahead.find(w => w.kind === 'thunder') ?? ahead[0];
  const w = cards.weather;
  const weather = !forecast || w.freshness.stale ? null : wet ? wet.kind :
    w.status === 'unknown' || w.missing.length ? null : w.status === 'fine' ? 'clear' as const : 'check' as const;
  return { ...plan, day: {
    ...stage, live, arrival, weather, km: r.stopKm - r.startKm + schedule.startLegKm,
    minutes: arrival ? Math.round(schedule.ridingMinTo(r.stopKm)) : null,
    rain: weather === 'rain' && wet?.detail === '30min' && wet.onset && wet.onset >= now
      ? formatRainOnset(wet.onset, routeZoneAt(input, wet.fromKm), time => time) : null,
    age: fix ? Math.floor((now.getTime() - fix.getTime()) / 60000) : null,
    up: climbingBetween(route)?.(r.startKm, r.stopKm) ?? null,
    refill: water?.kind === 'place' && water.km >= r.startKm && water.km <= r.stopKm ? water.km : null,
    water: cards.water.status, light: cards.daylight.status, food: cards.food.status,
  } };
}
