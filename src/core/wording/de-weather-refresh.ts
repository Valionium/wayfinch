import { W } from './en.ts';
import type { Translate } from './template.ts';
import type { WeatherRefreshWords } from './weather-refresh.ts';

export function germanWeatherRefresh(say: Translate, date: (iso: string) => string): WeatherRefreshWords {
  const saved = (stamp: string | null): string => stamp ? say('Forecast fetched %1.', stamp) : say('No forecast saved.');
  return {
    savedAt: (day, time) => day ? `am ${date(day)} um ${time} Uhr` : `um ${time} Uhr`,
    weatherNoSignal: (stamp) => `${say('No signal.')} ${saved(stamp)}`,
    weatherNoAnswer: (stamp) => `${say("The weather service didn't answer.")} ${saved(stamp)}`,
    weatherNewest: (run, next) => `${run ? say('You have the newest forecast (model run %1).', run) : say('You have the newest forecast.')}${next ? ' ' + say('Next run expected about %1.', next) : ''}`,
    weatherSpaced: (stamp, again) => `${saved(stamp)} ${say(stamp ? 'It can update again at %1.' : 'It can try again at %1.', again)}`,
    weatherNotKept: (stamp) => `${say("This phone didn't keep the new forecast. Check the phone's free storage.")} ${saved(stamp)}`,
    weatherIncomplete: (stamp) => `${say("The weather service's answer was incomplete.")} ${saved(stamp)}`,
    weatherNotPrepared: say(W.weatherNotPrepared),
    weatherOtherWindow: say(W.weatherOtherWindow),
    weatherRouteChanged: say(W.weatherRouteChanged),
    weatherNewerSaved: say(W.weatherNewerSaved),
    appStoreNotKept: say("This browser could not save the forecast. Check the phone's free storage."),
    appAheadWeatherUpdated: say(W.appAheadWeatherUpdated),
  };
}
