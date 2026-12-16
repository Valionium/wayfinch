// Formats the route summary inside the lazy Trip details view. The stages are
// the stored ones, shared with En route, forecast preparation and the leave-by estimate.
import { shownAscentM } from '../../core/route/stages.ts';
import type { Trip } from '../../core/types.ts';
import { showKm, W } from '../../core/wording/en.ts';
import { TRIP_SUMMARY_WORDS as words } from '../../core/wording/en-trip-summary.ts';
import { fillText, type Translate } from '../../core/wording/template.ts';
import type { AppLanguage } from '../language.ts';
import { profileOf, thousands, type Profile } from './model.ts';

export type Summary = {
  name: string; distance: string; climbing: string; profile: Profile | null;
  stages: { text: string; detail: string }[]; note: string | null;
};

export function summaryOf(trip: Trip, options: { day1LeaveBy: string | null; km?: typeof showKm; say?: Translate; lang?: AppLanguage }): Summary {
  const { day1LeaveBy, km = showKm, say = fillText, lang = 'en' } = options;
  const { route } = trip;
  const count = (value: number): string => {
    const shown = thousands(value);
    return lang === 'de' ? shown.replaceAll(',', '.') : shown;
  };
  return {
    name: route.name,
    distance: W.appTripDistance(km(route.lengthKm)),
    climbing: route.ascentM === null ? say(words.appTripClimbingUnknown) : say(words.appTripClimbing, count(route.ascentM)),
    profile: profileOf(route),
    stages: route.stages.map((stage) => {
      const row = say(words.appTripDayRow, stage.day, km(stage.endKm - stage.startKm));
      const hours = (Math.round(stage.ridingHours * 10) / 10).toFixed(1);
      const time = lang === 'de' ? hours.replace('.', ',') : hours;
      const detail = stage.ascentM === null ? say(words.appTripDayDetail, time) : say(words.appTripDayDetailUp, time, count(shownAscentM(stage.ascentM)));
      if (stage.day !== 1 || !day1LeaveBy) return { text: row, detail };
      const leaveBy = lang === 'de' && day1LeaveBy.startsWith('about ') ? say('about %1', day1LeaveBy.slice(6)) : day1LeaveBy;
      return { text: `${row} · ${say(words.appTripDayLeaveBy, leaveBy)}`, detail };
    }),
    note: route.ascentM === null ? say(words.appTripByDistance) : null,
  };
}
