import type { TripRecap } from '../route/trip-recap.ts';
import type { Route } from '../types.ts';
import type { Budget } from '../route/trip-budget.ts';
import { addDaysIso } from '../answers/time.ts';
import { forecast, recentRides, type RideDay } from '../engines/personal-pace.ts';

export function spending(old: Budget | undefined, days: number, current: Budget, de: boolean) {
  const t = (en: string, german: string) => de ? german : en;
  if (!old?.expenses.length || !days)
    return t('No recorded expenses for a unique last saved trip.', 'Keine eindeutig zugeordneten Ausgaben zur letzten gespeicherten Tour.');
  const cents = old.expenses.reduce((a, e) => a + e.amount, 0);
  const money = (x: number, budget = old) => (Math.round(x) / 100).toLocaleString(de ? 'de' : 'en', { minimumFractionDigits: 2 }) + ' ' + budget.plan.currency;
  return t('Last saved trip · recorded ', 'Letzte gespeicherte Tour · erfasst ') + money(cents) + ' / ' + days +
    t(' travel days · Ø ', ' Reisetage · Ø ') + money(cents / days) +
    (current.plan.limit == null ? '' : t('\nCurrent daily limit · ', '\nAktuelles Tageslimit · ') + money(current.plan.limit, current));
}

// Exclude an unfinished current day even if it is already in Personal pace.
// Only summary numbers leave this function, never dates or journal entries.
export function comparePace(route: Route, day: number, history: RideDay[], loaded: boolean, today: string, de: boolean) {
  const stage = route.stages[day - 1];
  const rides = recentRides(history, loaded, addDaysIso(today, -1));
  if (!stage || !rides.length) return null;
  const t = (en: string, german: string) => de ? german : en;
  const km = stage.endKm - stage.startKm;
  const mean = (key: 'km' | 'up' | 'minutes') => rides.reduce((sum, r) => sum + r[key], 0) / rides.length;
  const n = (v: number) => v.toLocaleString(de ? 'de' : 'en', { maximumFractionDigits: 1 });
  const up = stage.ascentM;
  const time = up == null ? null : forecast(route, rides, loaded, today)!.days[day - 1]!;
  const longer = km > mean('km') || up !== null && up > mean('up');
  return [rides.length + (loaded ? t(' × with luggage', ' × mit Gepäck') : t(' × without luggage', ' × ohne Gepäck')) +
    ' · Ø ' + n(mean('km')) + ' km · ' + Math.round(mean('up')) + ' m · ' + Math.round(mean('minutes')) + ' min',
  t('Stage ', 'Etappe ') + day + ' · ' + n(km) + ' km · ' + (time == null ? t('Ascent unknown, no time estimate.', 'Höhenmeter fehlen, keine Zeitprognose.') :
    Math.round(up!) + ' m ↑ · ~' + Math.round(time) + t(' min riding, excluding breaks.', ' min Fahrzeit ohne Pausen.')),
  rides.length === 1 && t('Only one ride, a rough guide.', 'Nur ein Fahrtag, grober Anhaltspunkt.'),
  longer ? t('More distance or ascent than usual. Consider a shorter stage.', 'Mehr Strecke oder Anstieg als im Schnitt. Prüfe eine kürzere Variante.') :
    t('Allow extra time for weather and stops.', 'Plane Zeit für Wetter und Stopps ein.')].filter(Boolean).join('\n');
}

// Select by the last ride, never the last edit or the creation date of a copy.
// Only dates matched by the recap contribute to the comparison.
export function experience(recaps: TripRecap[], today: string) {
  let latest = '';
  let result = null;
  for (const { rows } of recaps) {
    const rides = rows.filter(r => r.date < today && r.km !== null && r.km > 0);
    const date = rides.at(-1)?.date;
    if (!date || date <= latest) continue;
    latest = date;
    const matched = rides.filter(r => r.planned !== null);
    const tenths = rides.reduce((sum, r) => sum + Math.round(10 * r.km!), 0);
    result = {
      date, days: rides.length, km: tenths / 10, average: Math.round(tenths / rides.length) / 10,
      up: rides.every(r => r.up !== null) ? rides.reduce((sum, r) => sum + r.up!, 0) : null,
      delta: matched.length ? matched.reduce((sum, r) => sum + Math.round(10 * (r.km! - r.planned!)), 0) / 10 : null,
    };
  }
  return result;
}
