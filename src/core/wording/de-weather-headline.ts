import { formatNearestHm, wallClock } from '../answers/time.ts';
import { showKm } from './en.ts';
import { fillText } from './template.ts';
import type { WeatherHeadlineWords } from '../engines/weather.ts';

const dayName = new Intl.DateTimeFormat('de-DE', { timeZone: 'UTC', weekday: 'long' });
const shortDate = new Intl.DateTimeFormat('de-DE', { timeZone: 'UTC', day: 'numeric', month: 'short' });
function day(at: Date, zone: string): Date {
  const local = wallClock(at, zone);
  return new Date(Date.UTC(local.year, local.month - 1, local.day));
}
const km = (distance: number): string => showKm(distance).replace('.', ',');

export function germanWeatherHeadline(words: Record<string, string>): WeatherHeadlineWords {
  const say = (key: string, ...args: string[]) => fillText(words[key]!, ...args);
  const format = (key: string) => (...args: string[]) => say(key, ...args);
  const rainTime = format('about');
  return {
    weekday: (at, zone) => dayName.format(day(at, zone)),
    shortDay: (at, zone) => shortDate.format(day(at, zone)),
    rainTime,
    about: (at, zone) => rainTime(formatNearestHm(at, zone)),
    km,
    rainKm: (a, b) => km(a) === km(b) ? say('placeAt', km(a)) : say('range', km(a), km(b)),
    rainLikely: format('rainLikely'),
    rainPossible: format('rainPossible'),
    rainShowersLikely: format('showersLikely'),
    rainShowersPossible: format('showersPossible'),
    rainHeavy: format('rainHeavy'),
    rainDayPart: format('rainDayPart'),
    rainPartNight: words.night!,
    rainPartMorning: words.morning!,
    rainPartAfternoon: words.afternoon!,
    rainPartEvening: words.evening!,
    rainHours: format('hours'),
    rainFrom: format('rainFrom'),
    rainOnAndOff: words.onAndOff!,
    rainDryAgain: format('dryAgain'),
    weatherCantForecastExact: words.uncertainty!,
    weatherThunder: format('thunder'),
    weatherThunderNight: (distance, when, hours) => say('thunderNight', distance, when, hours ? ', ' + hours : ''),
    weatherTonight: words.tonight!,
    weatherStormNow: words.now!,
    weatherLaterToday: words.later!,
    weatherOnTheNightOf: format('nightOf'),
    weatherRainHere: words.rainHere!,
    weatherRainHereUntil: format('rainHereUntil'),
    weatherGustsTitle: format('gusts'),
    weatherLow: format('low'),
    weatherSummary: (ride, temps) => say('summary', ride) + (temps ? ' · ' + temps : ''),
    weatherTemps: (low, high) => low === high ? say('tempsSingle', low) : say('tempsRange', low, high),
    weatherRideToday: words.todayRide!,
    weatherRideTomorrow: words.tomorrowRide!,
    weatherRideDayOne: words.firstRide!,
    weatherRideRest: words.restRide!,
    weatherCantWorkOut: words.cant!,
    weatherSetDate: words.setDate!,
    weatherUnknown: words.unknown!,
    weatherSeasonalFromKm: format('seasonalFrom'),
    weatherSeasonalTitle: format('seasonal'),
    weatherNoForecastFrom: format('noForecastFrom'),
    weatherNoForecastFor: format('noForecastFor'),
  };
}
