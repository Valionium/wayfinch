// German wording for the progress-message renderer. Routing facts, rounding and link coordinates are shared with English.
import { formatHm, formatNearestHm, wallClock } from '../answers/time.ts';
import { shortIsoDay } from './en.ts';
import type { ProgressWording } from '../engines/share.ts';

const date = new Intl.DateTimeFormat('de-DE', { timeZone: 'UTC', weekday: 'short', day: 'numeric', month: 'short' });
function dateAt(at: Date, zone: string): string {
  const local = wallClock(at, zone);
  return date.format(new Date(Date.UTC(local.year, local.month - 1, local.day))).replace(/\s+/g, ' ');
}

const prefix = { at: 'bei', around: 'ungefähr bei', near: 'in der Nähe von' } as const;
const near = (town: string | null) => town === null ? '' : ' in der Nähe von ' + town;

export const germanProgress: ProgressWording = {
  stamp: (at, zone) => dateAt(at, zone) + ', ' + formatHm(at, zone) + ' Uhr',
  shortDay: (iso) => shortIsoDay(iso) ? dateAt(new Date(iso + 'T12:00:00Z'), 'UTC') : null,
  about: (at, zone) => 'gegen ' + formatNearestHm(at, zone) + ' Uhr',
  mapLabel: 'Karte',
  shareProgressMessage: (stamp, text) => stamp + ': ' + text,
  shareProgressStarting: (day, from, when) =>
    'Ich starte' + (day === null ? '' : ' am ' + day) + ' ' + from + (when === null ? '' : ' und fahre ' + when + ' los') + '.',
  shareProgressNearTown: (name, inner) => 'in der Nähe von ' + name + ' (' + inner + ')',
  shareProgressKmOfLength: (km, length) => 'bei km ' + km + ' von ' + length,
  shareProgressAtKm: (quality, km, length, tail) => prefix[quality] + ' km ' + km + ' von ' + length + tail,
  shareProgressTailApproximate: ' (ungefähre Position)',
  shareProgressTailOff: ', abseits meiner Route',
  shareProgressTailOffApproximate: ', abseits meiner Route (ungefähre Position)',
  shareProgressInnerApproximate: ', ungefähre Position',
  shareProgressInnerOff: ', abseits meiner Route',
  shareProgressInnerOffApproximate: ', abseits meiner Route, ungefähre Position',
  shareProgressWhere: (where, town) => 'Ich bin ' + where + (town === null ? '' : ', nahe ' + town) + '.',
  shareProgressPlanStop: (where, arrival) => 'Geplanter Stopp ' + where + (arrival === null ? '' : ', ' + arrival) + '.',
  shareProgressStopNear: (name, km) => 'in der Nähe von ' + name + ' (km ' + km + ')',
  shareProgressStopAt: (km) => 'bei km ' + km,
  shareProgressStopped: (where) => 'Ich übernachte ' + where + '.',
  shareProgressTomorrow: (where) => 'Morgen möchte ich ' + where + ' halten.',
  shareProgressReachedEnd: (town, km) => 'Ich bin am Ende meiner Route angekommen' + near(town) + ' (km ' + km + ').',
  shareProgressStoppedAtEnd: (town, km) => 'Ich übernachte am Ende meiner Route' + near(town) + ' (km ' + km + ').',
};
