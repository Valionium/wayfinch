import { signal } from '@preact/signals';
import { useEffect } from 'preact/hooks';
import type { GpxErrorReason } from '../../core/route/gpx.ts';
import { TR } from '../../core/wording/en-trip.ts';
import { AB } from '../../core/wording/en-plan.ts';
import { W } from '../../core/wording/en.ts';
import { appAbHelp, TF } from '../../core/wording/en-trip-fields.ts';
import { language } from '../language.ts';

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
type PreparationStrings = Record<string, string>;
type Locale = Partial<Record<keyof RouteEntryWords, string>> & { errors: GpxErrors; preparation: PreparationStrings };
export const germanGpx = signal<{ words: RouteEntryWords; errors: GpxErrors; prepareText: (text: string) => string } | null>(null);

export function useGermanTrip() {
  const de = language.value === 'de';
  useEffect(() => { if (de) void loadGermanGpx(); }, [de]);
  return de ? germanGpx.value : null;
}

let loading = false;
async function loadGermanGpx(): Promise<void> {
  if (loading || germanGpx.value) return;
  loading = true;
  try {
    const response = await fetch('/locales/de-gpx.json');
    if (!response.ok) return;
    const { errors, preparation, ...locale } = await response.json() as Locale;
    const translated = Object.fromEntries(Object.entries(locale).map(([key, value]) => {
      return [key, typeof englishGpx[key as keyof RouteEntryWords] === 'function'
        ? (...args: string[]) => value.replace(/%([1-3])/g, (_, i) => args[Number(i) - 1] ?? '')
        : value];
    }));
    germanGpx.value = {
      words: { ...englishGpx, ...translated },
      errors,
      prepareText: (text) => preparation?.[text] ?? text,
    };
  } catch {
    // Fall back to the built-in words if the locale file is unavailable.
  } finally {
    loading = false;
  }
}
