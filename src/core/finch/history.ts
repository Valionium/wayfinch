import type { TripRecap } from '../route/trip-recap.ts';
import type { Route } from '../types.ts';
import type { Budget } from '../route/trip-budget.ts';
import { addDaysIso } from '../answers/time.ts';
import { forecast, recentRides, rideEffort, type RideDay } from '../engines/personal-pace.ts';
import { BREAKS, effortBetween } from '../engines/pace.ts';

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

export function comparePace(route: Route, day: number, history: RideDay[], loaded: boolean, today: string, de: boolean) {
  return rideAdvice(route, day, history, loaded, today, de)?.answer ?? null;
}

// A null day asks about the whole route. Exclude an unfinished current
// day. Only aggregate values and a possible preview leave this function.
export function rideAdvice(route: Route, day: number | null, history: RideDay[], loaded: boolean, today: string, de: boolean) {
  const rides = recentRides(history, loaded, addDaysIso(today, -1));
  const stages = route.stages;
  if (!rides.length || !stages.length || (day !== null && !stages[day - 1])) return null;
  const t = (en: string, german: string) => de ? german : en;
  const mean = (key: 'km' | 'up' | 'minutes') => rides.reduce((sum, r) => sum + r[key], 0) / rides.length;
  const n = (v: number) => v.toLocaleString(de ? 'de' : 'en', { maximumFractionDigits: 1 });
  const lines = [rides.length + (loaded ? t(' × with luggage', ' × mit Gepäck') : t(' × without luggage', ' × ohne Gepäck')) +
    ' · Ø ' + n(mean('km')) + ' km · ' + Math.round(mean('up')) + ' m · ' + Math.round(mean('minutes')) + ' min'];
  const whole = day === null && stages.length > 1;
  if (day === null ? stages.some(s => s.ascentM == null) : stages[day - 1]!.ascentM == null) {
    lines.push(t('Ascent unknown. No personal time estimate.', 'Höhenmeter fehlen. Keine persönliche Zeitprognose.'));
    return { answer: lines.join('\n') };
  }
  const { minutes, days, range } = forecast(route, rides, loaded, today)!;
  // Match the times shown to the rider. A fractional second should not
  // single out one day of a trip planned with equally demanding stages.
  const longest = Math.round(Math.max(...days));
  const tied = days.flatMap((v, i) => Math.round(v) === longest ? [i + 1] : []);
  const focus = day ?? tied[0]!;
  const time = days[focus - 1]!;
  const { startKm, endKm, ascentM } = stages[focus - 1]!;
  const min = (value: number) => Math.round(value) + ' min';
  if (whole) {
    lines.push(t('Trip · ', 'Tour · ') + n(route.lengthKm) + ' km · ~' + min(minutes) + t(' at your pace', ' bei deinem Tempo'));
    lines.push(tied.length > 1 ? tied.length + t(' stages tied for most riding time', ' Etappen dauern etwa gleich lang') :
      t('Most demanding stage', 'Anspruchsvollste Etappe'));
  }
  lines.push(t('Stage ', 'Etappe ') + focus + ' · ' + n(endKm - startKm) + ' km · ' + Math.round(ascentM!) + ' m ↑ · ~' +
    min(time) + t(' at your pace, ~', ' bei deinem Tempo, ~') + min(time * BREAKS) + t(' with breaks (+15%).', ' mit Pausen (+15 %).'));
  if (range && minutes) lines.push(t('Riding time range · ', 'Spanne ohne Pausen · ') +
    Math.round(range[0] * time / minutes) + '–' + min(range[1] * time / minutes));
  const efforts = rides.map(rideEffort).sort((a, b) => a - b);
  const typical = (efforts[Math.floor(rides.length / 2)]! + efforts[Math.floor((rides.length - 1) / 2)]!) / 2;
  const effort = effortBetween(route, startKm, endKm);
  const extra = Math.round((effort / typical - 1) * 100);
  let less: number | undefined;
  let extraDays = 0;
  if (rides.length === 1) lines.push(t('Only one ride, a rough guide.', 'Nur ein Fahrtag, grober Anhaltspunkt.'));
  else lines.push(extra > 0 ? extra + t('% above your usual daily effort, including climbs.', ' % über deinem üblichen Tagespensum, Anstiege eingerechnet.') :
    t('Within your typical daily effort. Allow time for weather.', 'Im Rahmen deines üblichen Tagespensums. Plane Zeit für Wetter ein.'));
  // Use the profile up to the new endpoint. Scaling the distance alone
  // would miss a steep climb concentrated near the beginning or end.
  if (extra > 0 && rides.length > 1) {
    if (whole) {
      const count = Math.ceil(effortBetween(route, 0, route.lengthKm) / typical);
      extraDays = Math.max(0, count - days.length);
      lines.push(count > days.length ? t('At your usual effort, allow ', 'Plane eher ') +
        count + t(' riding days instead of ', ' Fahrtage statt ') + days.length + '.' :
        t('Spread the distance more evenly over ', 'Verteile die Strecke gleichmäßiger auf ') +
        days.length + t(' riding days.', ' Fahrtage.'));
    }
    let lo = startKm, hi = endKm;
    while (hi - lo > .01) {
      const mid = (hi + lo) / 2;
      if (effortBetween(route, startKm, mid) > typical) hi = mid;
      else lo = mid;
    }
    const cut = Math.round((endKm - lo) * 10) / 10;
    if (cut && cut < endKm - startKm) {
      less = cut;
      lines.push(t('Try about ', 'Vorschlag für diese Etappe · ') +
        n(endKm - startKm - cut) + t(' km on this stage. Check later stages.', ' km. Prüfe die Folgetage.'));
    }
  }
  const request = whole && less && (extraDays || focus < days.length) ?
    { day: focus, distanceKm: Math.round((endKm - startKm - less) * 10) / 10, extraDays } : undefined;
  return { answer: lines.join('\n'), day: focus, less, request };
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
