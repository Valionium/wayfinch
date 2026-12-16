import { signal } from '@preact/signals';
import { useEffect } from 'preact/hooks';
import type { GpxErrorReason } from '../../core/route/gpx.ts';
import { TR } from '../../core/wording/en-trip.ts';
import { AB } from '../../core/wording/en-plan.ts';
import { shortIsoDay, W } from '../../core/wording/en.ts';
import { appAbHelp, TF } from '../../core/wording/en-trip-fields.ts';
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
  appTripGpxKomootRegion: 'The start region must be unlocked in Komoot.',
  appTripGpxKomootHelp: 'Komoot export help',
  android: 'Look in Downloads. If the GPX picker hides your file, browse all files below.',
  browse: 'Browse all files',
};

export type RouteEntryWords = typeof englishGpx;
type GpxErrors = Record<GpxErrorReason, string>;
type TripStrings = Record<string, string>;
type Locale = Partial<Record<keyof RouteEntryWords, string>> & { errors: GpxErrors; preparation?: TripStrings; details?: TripStrings; overview?: TripStrings };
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
    const { errors, preparation, details, overview, ...locale } = await response.json() as Locale;
    const translated = Object.fromEntries(Object.entries(locale).map(([key, value]) => {
      return [key, typeof englishGpx[key as keyof RouteEntryWords] === 'function'
        ? (...values: (string | number)[]) => fillText(value, ...values)
        : value];
    }));
    const tripText: Translate = (text, ...values) => fillText(overview?.[text] ?? details?.[text] ?? preparation?.[text] ?? text, ...values);
    germanGpx.value = { words: { ...englishGpx, ...translated }, errors, tripText };
    germanTripText.value = {
      say: tripText,
      details: (pace, speed, stay, start, date, nights) => {
        const words = tripText('%1 · %2 km/h · %3 · start %4', tripText(pace), speed, tripText(stay), start);
        if (date === undefined) return words;
        const day = date && shortIsoDay(date)
          ? new Intl.DateTimeFormat('de-DE', { day: 'numeric', month: 'short', timeZone: 'UTC' }).format(new Date(date))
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
