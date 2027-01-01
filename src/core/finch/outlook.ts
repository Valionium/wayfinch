import { addDaysIso, formatHm, instantAt, localIsoDate, roundedLeaveBy } from '../answers/time.ts';
import { sunAt } from '../engines/daylight-card.ts';
import { savedCovers } from '../engines/covers.ts';
import { foodStops } from '../engines/food.ts';
import { routeZoneAt, zoneOfPass } from '../engines/leaveby.ts';
import { usableFlatKph } from '../engines/pace.ts';
import { capacityOf, waterNow } from '../engines/water.ts';
import { firstGap, isStale } from '../engines/weather.ts';
import { hourAt, ridePoints } from '../engines/weather-windows.ts';
import { stateAt } from '../hours/check.ts';
import { goodStartTime } from '../route/journey-record.ts';
import { startOn, travel } from '../route/travel.ts';
import { buildScreen } from '../screen/screen.ts';
import type { ScreenInputs } from '../types.ts';
import { shifted } from './delay.ts';
import type { Question } from './talk.ts';

// A riding stage and a calendar day differ on a trip with rest days.
// Only accept an unambiguous date inside this trip.
export function period({ trip, now, routeZones }: ScreenInputs, q: Partial<Question> = {}) {
  const zone = routeZoneAt({ routeZones }, 0);
  const today = localIsoDate(now, zone);
  const days = travel(trip, today);
  const tomorrow = addDaysIso(today, 1);
  const number = q.stage;
  let date: string | null = q.tomorrow ? tomorrow : today;
  if (number != null) {
    date = number < 1 || number > days.count ? null : days.date(q.calendar ? number - 1 : days.index(number));
  }
  const on = typeof q.on === 'number' ? addDaysIso(today, q.on) : q.on;
  if (on) {
    const dates = Array.from({ length: days.count }, (_, i) => days.date(i)).filter(d => d?.endsWith(on));
    date = dates.length === 1 && (number == null || dates[0] === date) ? dates[0]! : null;
  }
  const stage = date && (!q.today || date === today) && (!q.tomorrow || date === tomorrow) ? travel(trip, date).stage : 0;
  return { today, tomorrow, date, stage, zone };
}

export function outlook(input: ScreenInputs, q: Question, de: boolean): string | undefined {
  const topic = q.subject ?? q.topic;
  const distance = topic === 'ride' && (q.on || q.stage != null);
  if (!distance && !['rain', 'water', 'shopping', 'leave', 'bottles', 'sunset', 'wind', 'offline'].includes(topic)) return;
  const t = (en: string, german: string) => de ? german : en;
  const n = (v: number) => v.toLocaleString(de ? 'de' : 'en', { maximumFractionDigits: 1 });
  const { today, tomorrow, date, stage, zone } = period(input, q);
  if (!date || !stage || date < today) return t('No upcoming riding stage for that day.', 'Keine geplante Etappe für diesen Tag.');
  const { trip, now } = input;
  const time = q.start ?? startOn(trip, date);
  if (distance) {
    const ride = trip.route.stages[stage - 1]!;
    return [date, t('Stage ', 'Etappe ') + stage, n(ride.endKm - ride.startKm) + ' km', time,
      ride.ascentM != null && n(Math.round(ride.ascentM)) + ' m ↑'].filter(Boolean).join(' · ');
  }
  if (!goodStartTime(time)) return t('Choose a start between 04:00 and 14:00.', 'Wähle einen Start zwischen 04:00 und 14:00 Uhr.');
  const preview = date !== today || !!q.start;
  // Simulate only the ride clock. The stored forecast ages against the actual
  // request time, not against tomorrow morning. Never carry today's GPS or
  // remaining water into a simulation.
  const { parts, screen: { ride, cards }, faults } = buildScreen({ ...input, planTomorrow: null,
    ...(preview && { trip: shifted(trip, { date, time }), now: instantAt(date, '03:00', zone),
      positions: [], dayStarts: [], waterLeft: null, routeEndDate: null }) });
  if (faults.length || ride.date !== date || ride.noRide || ride.pause || !usableFlatKph(trip.flatKph) ||
    !['before-ride', 'riding'].includes(ride.phase)) return t('Check the stage and date.', 'Prüfe Etappe und Datum.');
  const { startKm, stopKm } = ride;
  const { forecast, schedule, water, targets, refillLitres, lb } = parts;
  const endZone = routeZoneAt(input, stopKm);
  const midpoint = (trip.route.stages[stage - 1]!.startKm + stopKm) / 2;
  const from = q.part === 2 ? Math.max(midpoint, startKm) : startKm;
  const to = q.part === 1 ? midpoint : stopKm;
  const header = [date === tomorrow && t('Tomorrow', 'Morgen'), date, preview && time,
    q.part && (q.part === 1 ? t('First half', 'Erste Hälfte') : t('Second half', 'Zweite Hälfte'))].filter(Boolean).join(' · ');
  function answer(key: string) {
    if (key === 'sunset') {
      const set = sunAt(parts.leave, stopKm, date!).sunset;
      return t('Sunset at the finish', 'Sonnenuntergang am Ziel') + ' · ' + (set ? formatHm(set, endZone) : t('Unknown', 'Unbekannt'));
    }
    if (key === 'leave') {
      if (!lb?.unrounded || !lb.earliest || lb.unrounded < lb.earliest) return t('No confirmed departure window.', 'Kein bestätigtes Startfenster.');
      return t('Latest departure', 'Späteste Abfahrt') + ' · ' +
        formatHm(roundedLeaveBy(lb.unrounded, zone), zone) + '\n' + t('Check weather and opening hours.', 'Prüfe Wetter und Öffnungszeiten.');
    }
    if (key === 'shopping') {
      const { open, hoursOf } = foodStops(parts.food, true);
      const found = open.find(({ x }) => x.match.km >= from && x.match.km <= to &&
        (!q.supermarket || x.place.tags['shop'] === 'supermarket'));
      if (!found) return t('No shop with confirmed opening hours at arrival. No travel time available.',
        'Keine bestätigten Öffnungszeiten für einen Laden bei Ankunft. Keine Fahrzeit verfügbar.');
      const { x, arrival } = found, tz = zoneOfPass(x, parts.food);
      const until = stateAt(hoursOf(x.place.id), arrival).until;
      const minutes = Math.round((arrival.getTime() - ride.departure.getTime()) / 60_000);
      return [x.place.name || t('Shop', 'Laden'), 'km ' + n(x.match.km), '≈ ' + minutes + ' min', t('Arrival ≈ ', 'Ankunft ≈ ') + formatHm(arrival, tz),
        until && t('Open until ', 'Offen bis ') + formatHm(until, tz)].filter(Boolean).join(' · ');
    }
    if (key === 'water' || key === 'bottles') {
      const refill = targets?.s1;
      const unknown = t('I can’t confirm there is enough water.', 'Ich kann nicht bestätigen, dass das Wasser reicht.');
      if (refill?.kind !== 'place' || refill.km < from || refill.km > to || refill.back) {
        const missing = preview ? t('No data confirming a refill.', 'Keine Daten zu einer bestätigten Wasserstelle.') :
          t('No confirmed refill ahead.', 'Keine bestätigte Wasserstelle voraus.');
        return missing + (key === 'bottles' ? ' ' + unknown : '');
      }
      const left = waterNow(water), capacity = capacityOf(water);
      const enough = key !== 'bottles' ? '' : refillLitres === null || !left.confirmed || capacity === null ? unknown :
        left.litres < refillLitres || capacity < refillLitres ? t('Not enough.', 'Reicht nicht.') :
          cards.water.missing.length ? unknown : t('Enough for this section by the estimate.', 'Laut Schätzung reicht es bis dahin.');
      return [t('Mapped refill at km ', 'Verzeichnete Wasserstelle bei km ') + n(refill.km),
        refillLitres !== null && t('Estimate incl. reserve · ', 'Schätzung mit Reserve · ') + n(refillLitres) + ' l', enough].filter(Boolean).join('\n');
    }
    const wind = key === 'wind';
    const missing = wind ? t('Wind data missing.', 'Winddaten fehlen.') : t('A current, complete forecast is missing.', 'Eine aktuelle, vollständige Vorhersage fehlt.');
    const gap = !forecast || isStale(forecast, now) || firstGap(parts.weather) !== null || from >= to;
    if (key === 'offline') return [
      savedCovers(input, from, to) ? t('Places saved', 'Ortsdaten gespeichert') : t('Place coverage incomplete', 'Ortsdaten unvollständig'),
      gap ? missing : t('Forecast saved', 'Vorhersage gespeichert'),
      t('Check opening hours and files in Trip → Offline preparation.', 'Prüfe Öffnungszeiten und Dateien unter Tour → Offline-Vorbereitung.'),
    ].join('\n');
    if (gap || !forecast) return missing;
    if (wind) {
      const samples = ridePoints(forecast, schedule).filter(p => p.km >= from && p.km <= to)
        .map(p => hourAt(p.g.hours, p.t)?.windMs ?? NaN);
      return samples.length && samples.every(s => s >= 0 && Number.isFinite(s)) ?
        t('Wind up to ', 'Wind bis ') + n(Math.max(...samples) * 3.6) + ' km/h' : missing;
    }
    const wet = parts.windows.filter(w => w.toKm >= from && w.fromKm <= to);
    return wet.some(w => w.kind === 'thunder') ? t('Thunderstorm risk. Check Weather.', 'Gewitter möglich. Prüfe die Wetterkarte.') :
      wet.length ? t('Rain is possible on this section.', 'Auf diesem Abschnitt ist Regen möglich.') :
      t('No rain window shown. Conditions can change.', 'Kein Regenfenster angezeigt. Das kann sich ändern.');
  }
  return [header, answer(topic), q.also && answer(q.also)].filter(Boolean).join('\n');
}
