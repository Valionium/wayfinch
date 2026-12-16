import type { W } from './en.ts';

export type WeatherRefreshWords = Pick<typeof W,
  'weatherNoSignal' | 'weatherNoAnswer' | 'weatherNewest' | 'weatherSpaced' | 'weatherNotKept' | 'weatherIncomplete'
  | 'weatherNotPrepared' | 'weatherOtherWindow' | 'weatherRouteChanged' | 'weatherNewerSaved'
  | 'appStoreNotKept' | 'appAheadWeatherUpdated'> & { savedAt?: (day: string | null, time: string) => string };
