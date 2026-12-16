// What Get ready offline saved, in one line: the Get ready step's folded line and its body both show it.
import { W } from '../../core/wording/en.ts';
import type { SavedStatus } from '../language.ts';
import { agoText, packDate, thousands } from './model.ts';
import { forecastDay } from './services.ts';
import type { TripSnapshot } from './services.ts';

/** "1,214 places, weather to Friday, updated 2 h ago": only what is stored. */
export function savedLine(snap: TripSnapshot, locale?: SavedStatus): string | null {
  const { prepared, places, forecastTo, forecastFetchedAt, zone, now } = snap;
  if (!prepared && places === 0 && forecastTo === null) return null;
  const words = locale?.words ?? W;
  const pack = packDate(prepared?.build, locale?.mapDate);
  const placesText = places > 0 ? `${words.appTripPlaces((locale?.number ?? thousands)(places))}${pack ? ` (${words.appTripMapDate(pack.date, pack.fromSource)})` : ''}` : words.appTripNoPlaces;
  // The forecast is read against now: one that has ended says so, and its time is its own fetch time.
  let weather = words.appTripNoWeather;
  if (forecastTo) {
    const day = forecastDay(forecastTo, now, zone, locale?.forecastDay);
    weather = forecastTo.getTime() > now.getTime() ? words.appTripWeatherTo(day) : words.appTripWeatherEnded(day);
    if (forecastFetchedAt) weather += ` (${words.appTripFetched(agoText(forecastFetchedAt, now, words))})`;
  }
  return [placesText, weather].join(', ');
}
