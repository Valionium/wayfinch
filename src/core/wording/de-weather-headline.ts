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
  const rainTime = (time: string) => say('about', time);
  return {
    weekday: (at, zone) => dayName.format(day(at, zone)),
    shortDay: (at, zone) => shortDate.format(day(at, zone)),
    rainTime,
    about: (at, zone) => rainTime(formatNearestHm(at, zone)),
    km,
    rainKm: (a, b) => km(a) === km(b) ? say('placeAt', km(a)) : say('range', km(a), km(b)),
    rainLikely: (when) => say('rainLikely', when),
    rainPossible: (where, when) => say('rainPossible', where, when),
    rainShowersLikely: (where, when) => say('showersLikely', where, when),
    rainShowersPossible: (where, when) => say('showersPossible', where, when),
    rainHeavy: (where, when) => say('rainHeavy', where, when),
    rainDayPart: (weekday, part) => say('rainDayPart', weekday, part),
    rainPartNight: say('night'),
    rainPartMorning: say('morning'),
    rainPartAfternoon: say('afternoon'),
    rainPartEvening: say('evening'),
    rainHours: (from, to) => say('hours', from, to),
    rainFrom: (when) => say('rainFrom', when),
    rainOnAndOff: say('onAndOff'),
    rainDryAgain: (when) => say('dryAgain', when),
    weatherCantForecastExact: say('uncertainty'),
    weatherThunder: (where, when) => say('thunder', where, when),
    weatherThunderNight: (distance, when, hours) => say('thunderNight', distance, when, hours ? ', ' + hours : ''),
    weatherTonight: say('tonight'),
    weatherStormNow: say('now'),
    weatherLaterToday: say('later'),
    weatherOnTheNightOf: (date) => say('nightOf', date),
    weatherRainHere: say('rainHere'),
    weatherRainHereUntil: (when) => say('rainHereUntil', when),
    weatherGustsTitle: (speed, distance, when) => say('gusts', speed, distance, when),
    weatherLow: (temperature, distance) => say('low', temperature, distance),
    weatherSummary: (ride, temps) => say('summary', ride) + (temps ? ' · ' + temps : ''),
    weatherTemps: (low, high) => low === high ? say('tempsSingle', low) : say('tempsRange', low, high),
    weatherRideToday: say('todayRide'),
    weatherRideTomorrow: say('tomorrowRide'),
    weatherRideDayOne: say('firstRide'),
    weatherRideRest: say('restRide'),
    weatherCantWorkOut: say('cant'),
    weatherSetDate: say('setDate'),
    weatherUnknown: say('unknown'),
    weatherSeasonalFromKm: (distance) => say('seasonalFrom', distance),
    weatherSeasonalTitle: (from, high, low, days) => say('seasonal', from, high, low, days),
    weatherNoForecastFrom: (distance) => say('noForecastFrom', distance),
    weatherNoForecastFor: (ride) => say('noForecastFor', ride),
  };
}
