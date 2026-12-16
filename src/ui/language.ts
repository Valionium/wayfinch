import { signal } from '@preact/signals';
import { useEffect } from 'preact/hooks';
import type { ClimbingReadout } from '../core/engines/climbing.ts';
import type { Answer } from '../core/types.ts';
import type { WeatherRefreshWords } from '../core/wording/weather-refresh.ts';
import type { WeatherHeadlineWords } from '../core/engines/weather.ts';
import type { PositionReadout } from '../core/screen/screen.ts';
import type { W, shortMapDate } from '../core/wording/en.ts';
import type { Translate } from '../core/wording/template.ts';

export { fillText } from '../core/wording/template.ts';
export type { Translate } from '../core/wording/template.ts';
export const LANGUAGE_KEY = 'copilot:language:v1';
export type AppLanguage = 'en' | 'de';
export type LocalizedWords = { say: Translate; lang: AppLanguage };
export type TripCalendarWords = Pick<typeof W, 'appTripNoTrip' | 'appTripLineNoDate' | 'appTripLineStarts' | 'appTripLineDay' | 'appTripLineEnded'>;
export type AgeWords = Pick<typeof W, 'appTripJustNow' | 'routeAgeMin' | 'routeAgeHours' | 'routeAgeDays'>;
type SavedWords = AgeWords & Pick<typeof W, 'appTripPlaces' | 'appTripNoPlaces' | 'appTripMapDate' | 'appTripWeatherTo' | 'appTripWeatherEnded' | 'appTripNoWeather' | 'appTripFetched'>;

export type TripCalendar = { words: TripCalendarWords; day: (iso: string) => string | null };
export type SavedStatus = {
  words: SavedWords;
  mapDate: typeof shortMapDate;
  forecastDay: (iso: string, near: boolean) => string;
  number: (value: number) => string;
};

type GermanTripText = {
  say: Translate;
  headline: (answer: Answer) => string | undefined;
  care: Translate;
  positionLine: (readout: PositionReadout) => string;
  finder: Translate;
  tyre: Translate;
  weatherHeadline?: WeatherHeadlineWords;
  climbing: (answer: Answer, readout: ClimbingReadout | null) => Answer;
  weatherRefresh: WeatherRefreshWords;
  calendar: TripCalendar;
  saved: SavedStatus;
  details: (pace: string, speed: number, stay: string, start: string, date: string | null | undefined, nights: number | null) => string;
};
export const germanTripText = signal<GermanTripText | null>(null);

function savedLanguage(): AppLanguage {
  try { return localStorage.getItem(LANGUAGE_KEY) === 'de' ? 'de' : 'en'; }
  catch { return 'en'; }
}

export const language = signal<AppLanguage>(savedLanguage());

export function useGermanTripText() {
  const de = language.value === 'de';
  useEffect(() => { if (de) void import('./trip/gpx-words.ts').then((locale) => locale.loadGermanGpx()).catch(() => undefined); }, [de]);
  return de ? germanTripText.value : null;
}
if (typeof window !== 'undefined') window.addEventListener('copilot:deleted', () => { language.value = 'en'; });
