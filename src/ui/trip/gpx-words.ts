import { signal } from '@preact/signals';
import { useEffect } from 'preact/hooks';
import type { GpxErrorReason } from '../../core/route/gpx.ts';
import { TR } from '../../core/wording/en-trip.ts';
import { AB } from '../../core/wording/en-plan.ts';
import { shortIsoDay, showKm, W } from '../../core/wording/en.ts';
import { appAbHelp, TF } from '../../core/wording/en-trip-fields.ts';
import { germanStopDetails, type StopDetailPattern } from '../../core/wording/de-stop-details.ts';
import { germanClimbingCard } from '../../core/wording/de-climbing-card.ts';
import { germanWeatherRefresh } from '../../core/wording/de-weather-refresh.ts';
import { germanWeatherHeadline } from '../../core/wording/de-weather-headline.ts';
import { fillText, germanTripText, language } from '../language.ts';
import type { Translate } from '../language.ts';

export const englishGpx = {
  ...TR,
  ...TF,
  appAbHelp,
  appAbPlan: AB.appAbPlan,
  appAbWhatIsSent: AB.appAbWhatIsSent,
  appAbChange: (label: string) => `${TR.appAbChange} ${label.toLowerCase()}`,
  closeHelp: W.appAheadClose,
  appTripCheckingGpx: 'Checking the GPX file…',
  appTripCheckedPoints: 'Points checked',
  appTripCalculatingGpx: 'Calculating distance and elevation…',
  appTripSavingRoute: 'Saving the route…',
  appTripGpxKomootRegion: 'The start region must be unlocked in Komoot.',
  appTripGpxKomootHelp: 'Komoot export help',
  android: 'Look in Downloads. If the GPX picker hides your file, browse all files below.',
  browse: 'Browse all files',
};

export type RouteEntryWords = typeof englishGpx;
type GpxErrors = Record<GpxErrorReason, string>;
type TripStrings = Record<string, string>;
type Locale = Partial<Record<keyof RouteEntryWords, string>> & { errors: GpxErrors; preparation?: TripStrings; details?: TripStrings; overview?: TripStrings; status?: TripStrings; data?: TripStrings; tools?: TripStrings; care?: TripStrings; finder?: TripStrings; tyre?: TripStrings; weatherHeadline?: TripStrings; emergency?: TripStrings; stopDetails?: StopDetailPattern[] };

const germanDate = {
  weekday: new Intl.DateTimeFormat('de-DE', { weekday: 'long', timeZone: 'UTC' }),
  short: new Intl.DateTimeFormat('de-DE', { weekday: 'short', day: 'numeric', month: 'short', timeZone: 'UTC' }),
  date: new Intl.DateTimeFormat('de-DE', { day: 'numeric', month: 'short', timeZone: 'UTC' }),
};
const germanNumber = new Intl.NumberFormat('de-DE');
export const germanGpx = signal<{ words: RouteEntryWords; errors: GpxErrors; tripText: Translate } | null>(null);

export function useGermanTrip() {
  const de = language.value === 'de';
  useEffect(() => { if (de) void loadGermanGpx(); }, [de]);
  return de ? germanGpx.value : null;
}

let loading = false;
export async function loadGermanGpx(): Promise<void> {
  if (loading || germanGpx.value) return;
  loading = true;
  try {
    const response = await fetch('/locales/de-gpx.json');
    if (!response.ok) return;
    const { errors, preparation, details, overview, status, data, tools, care, finder, tyre, weatherHeadline, stopDetails: stopDetailPatterns, emergency, ...locale } = await response.json() as Locale;
    const translated = Object.fromEntries(Object.entries(locale).map(([key, value]) => {
      return [key, typeof englishGpx[key as keyof RouteEntryWords] === 'function'
        ? (...values: (string | number)[]) => fillText(value, ...values)
        : value];
    }));
    const lookup = (text: string): string | undefined => data?.[text] ?? tools?.[text] ?? status?.[text] ?? overview?.[text] ?? details?.[text] ?? preparation?.[text];
    const tripText: Translate = (text, ...values) => fillText(lookup(text) ?? text, ...values);
    const number = (value: string | number): string => String(value).replace('.', ',');
    const forecastDay = (iso: string, near: boolean): string => (near ? germanDate.weekday : germanDate.short).format(new Date(iso));
    const weather = weatherHeadline && germanWeatherHeadline(weatherHeadline);
    const stopDetails = germanStopDetails(tripText, stopDetailPatterns);
    const mapDate = (source: string | null | undefined) => {
      const iso = source?.slice(0, 10) ?? '';
      return shortIsoDay(iso) ? germanDate.date.format(new Date(iso)) : null;
    };
    // Format typed emergency facts directly. Never parse names, coordinates or numbers out of prose.
    const words = { ...W, ...Object.fromEntries(Object.entries(emergency ?? {}).map(([key, text]) =>
      [key, typeof W[key as keyof typeof W] === 'function' ? (...args: (string | number)[]) =>
        fillText(text, ...args.map((v, i) => i === 0 && /^emergency(Manual|RouteKm|Rescue(OnRoute|Ahead|Back))$/.test(key) ? number(v) : v)) : text])) };
    germanGpx.value = { words: { ...englishGpx, ...translated }, errors, tripText };
    germanTripText.value = {
      say: tripText,
      emergency: { words, mapDate, say: (text, ...values) =>
        tripText(text, ...(text === W.emergencyKilometres('%1') ? values.map(number) : values)) },
      stop: stopDetails,
      line: stopDetails.line,
      headline: (name, view) => {
        if (name === 'weather' && weather) return view.weatherHeadline(weather);
        if (name === 'water') return view.waterHeadline({ say: tripText, number, date: (iso) => forecastDay(iso, false) });
        if (name === 'daylight' && view.daylightHeadline) return view.daylightHeadline(tripText, number);
        const answer = view.screen.cards[name];
        const [template, ...values] = answer.localizedTitle ?? [answer.title];
        const text = lookup(template);
        return text && fillText(text, ...values.map((value) =>
          value instanceof Date ? germanDate.short.format(value) : typeof value === 'number' ? number(value) : value));
      },
      routeDone: ({ route, journey }) => {
        const days = journey?.days?.length ?? Math.max(1, route.stages.length);
        const up = route.ascentM === null ? tripText('climbing unknown') : tripText('%1 m up', germanNumber.format(Math.round(route.ascentM)));
        return tripText('%1 km · %2 · %3', number(showKm(route.lengthKm)), up, tripText(days === 1 ? '1 day' : '%1 days', days));
      },
      card: (name, view) => name === 'climbing'
        ? germanClimbingCard(view.screen.cards.climbing, view.climbReadout, tripText, (day) => germanDate.short.format(new Date(day)))
        : stopDetails(view.screen.cards[name]),
      tyre: (text, ...values) => fillText(tyre?.[text] ?? text, ...values),
      care: (text, ...values) => fillText(care?.[text] ?? tools?.[text] ?? text, ...values),
      weatherRefresh: germanWeatherRefresh(tripText, (day) => germanDate.short.format(new Date(day))),
      positionLine: (readout) => readout({
        routePositionKm: (km, length) => tripText('km %1 of %2', km, length),
        routePositionNear: (town) => tripText('near %1', town),
        routePositionManual: tripText(W.routePositionManual),
        routePositionOff: (km) => tripText('%1 km off route', km),
        routeAccuracyM: W.routeAccuracyM,
        routeAccuracyKm: W.routeAccuracyKm,
        routeAccuracyUnknown: tripText(W.routeAccuracyUnknown),
        routeAccuracyApproximate: (shown) => tripText('%1, approximate', shown),
        routeAsOf: (time, age) => tripText('as of %1, %2', time, age),
        routeAgeMin: (minutes) => tripText('%1 min ago', minutes),
        routeAgeHours: (hours) => tripText('%1 h ago', hours),
        routeAgeDays: (days) => tripText('%1 days ago', days),
      }, (km) => germanNumber.format(Number(showKm(km)))),
      finder: (text, ...values) => fillText(finder?.[text] ?? text, ...values),
      calendar: {
        day: (iso) => shortIsoDay(iso) ? germanDate.short.format(new Date(iso)) : null,
        words: {
          appTripNoTrip: tripText(W.appTripNoTrip),
          appTripLineNoDate: tripText(W.appTripLineNoDate),
          appTripLineStarts: (day, apart) => tripText(apart === 0 ? 'Starts today' : apart === 1 ? 'Starts tomorrow, %1' : 'Starts %1, in %2 days', day, apart),
          appTripLineDay: (day, days) => tripText('Day %1 of %2', day, days),
          appTripLineEnded: (day) => tripText('Ended on %1', day),
        },
      },
      saved: {
        number: (value) => germanNumber.format(value),
        mapDate,
        forecastDay,
        words: {
          appTripPlaces: (count) => tripText(count === '1' ? '%1 place' : '%1 places', count),
          appTripNoPlaces: tripText(W.appTripNoPlaces),
          appTripMapDate: (day, fromSource) => tripText(fromSource ? 'map data of %1' : 'map data from %1', day),
          appTripWeatherTo: (day) => tripText('weather to %1', day),
          appTripWeatherEnded: (day) => tripText('forecast ended %1', day),
          appTripNoWeather: tripText(W.appTripNoWeather),
          appTripFetched: (age) => tripText('fetched %1', age),
          appTripJustNow: tripText(W.appTripJustNow),
          routeAgeMin: (minutes) => tripText('%1 min ago', minutes),
          routeAgeHours: (hours) => tripText('%1 h ago', hours),
          routeAgeDays: (days) => tripText('%1 days ago', days),
        },
      },
      details: (pace, speed, stay, start, date, nights) => {
        const words = tripText('%1 · %2 km/h · %3 · start %4', tripText(pace), speed, tripText(stay), start);
        if (date === undefined) return words;
        const day = date && shortIsoDay(date)
          ? germanDate.date.format(new Date(date))
          : tripText(W.appTripLineNoDate);
        const duration = nights ? tripText(nights === 1 ? '%1 night' : '%1 nights', nights) : tripText('day ride');
        return `${day} · ${duration} · ${words}`;
      },
    };
  } catch {
    // Fall back to the built-in words if the locale file is unavailable.
  } finally {
    loading = false;
  }
}
