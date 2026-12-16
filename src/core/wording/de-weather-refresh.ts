import { W } from './en.ts';
import type { Translate } from './template.ts';
import type { WeatherRefreshWords } from './weather-refresh.ts';

export function germanWeatherRefresh(say: Translate, date: (iso: string) => string): WeatherRefreshWords {
  const saved = (stamp: string | null): string => stamp ? say('Forecast fetched %1.', stamp) : say('No forecast saved.');
  const outcome = (text: string) => (stamp: string | null) => `${say(text)} ${saved(stamp)}`;
  return {
    savedAt: (day, time) => day ? `am ${date(day)} um ${time} Uhr` : `um ${time} Uhr`,
    weatherNoSignal: outcome('No signal.'),
    weatherNoAnswer: outcome("The weather service didn't answer."),
    weatherNewest: (run, next) => `${run ? say('You have the newest forecast (model run %1).', run) : say('You have the newest forecast.')}${next ? ' ' + say('Next run expected about %1.', next) : ''}`,
    weatherSpaced: (stamp, again) => `${saved(stamp)} ${say(stamp ? 'It can update again at %1.' : 'It can try again at %1.', again)}`,
    weatherNotKept: outcome("This phone didn't keep the new forecast. Check the phone's free storage."),
    weatherIncomplete: outcome("The weather service's answer was incomplete."),
    weatherNotPrepared: say(W.weatherNotPrepared),
    weatherOtherWindow: say(W.weatherOtherWindow),
    weatherRouteChanged: say(W.weatherRouteChanged),
    weatherNewerSaved: say(W.weatherNewerSaved),
    appStoreNotKept: say("This browser could not save the forecast. Check the phone's free storage."),
    appAheadWeatherUpdated: say(W.appAheadWeatherUpdated),
  };
}
