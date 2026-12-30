import type { ScreenInputs } from '../../core/types.ts';
import { candidatesNear } from '../../core/engines/day-beds.ts';
import { stamp } from '../../core/finch/delay.ts';
import { period } from '../../core/finch/outlook.ts';
import { stageFacts } from '../../core/finch/ride.ts';
import { uniqueStage } from '../../core/finch/stages.ts';
import type { Question } from '../../core/finch/talk.ts';
import { rideDates } from '../../core/route/travel.ts';
import { previewReplan } from '../../data/replan.ts';

export type Thread = { question: Question; guard?: string; split?: { day: number; option?: string } };

// Only keep the selected day and option between turns. Rebuild both previews
// from the current offline data. The same planner protects booked nights.
export async function suggestions(input: ScreenInputs, q: Question, last: Thread | undefined, de: boolean) {
  const { trip } = input;
  const t = (en: string, german: string) => de ? german : en;
  const what = q.subject;
  // “Less climbing on the first day” means the proposed first part,
  // even when we are splitting a much later stage of the trip.
  const direct = what === 'split' && (q.stage != null || q.tomorrow || q.today || q.on);
  if (!direct && last?.guard && last.guard !== stamp(trip))
    return { answer: t('The plan changed. Choose a stage again.', 'Der Plan hat sich geändert. Wähle die Etappe neu.') };
  const day = direct ? q.calendar || q.tomorrow || q.on || q.today ? period(input, q).stage : q.stage :
    last?.split?.day ?? uniqueStage(stageFacts(input), last?.question.stages);
  const old = day && trip.route.stages[day - 1];
  if (!day || !old || (what !== 'split' && !last?.split))
    return { answer: t('Which stage? Try “Split stage 2”.', 'Welche Etappe? Zum Beispiel „Etappe 2 aufteilen“.') };
  const length = old.endKm - old.startKm;
  const options = [];
  for (const [option, share] of [['A', .5], ['B', .4]] as const) {
    const plan = await previewReplan(input, { day, distanceKm: Math.round(length * share * 10) / 10, extraDays: 1 });
    if (typeof plan === 'string') continue;
    const stage = plan.trip.route.stages[day - 1]!;
    const up = stage.ascentM == null ? null : Math.round(stage.ascentM);
    const km = (stage.endKm - stage.startKm).toLocaleString(de ? 'de' : 'en', { maximumFractionDigits: 1 });
    const text = option + ' · ' + km + ' km · ' + (up == null ? t('Ascent unknown', 'Höhenmeter fehlen') : up + ' m ↑') +
      ' · ' + Math.round(60 * stage.ridingHours) + ' min';
    options.push({ stage, up, text, option });
  }
  const [a, b] = options;
  if (!a || !b || a.stage.endKm === b.stage.endKm)
    return { answer: t('No two feasible splits. Check day lengths and fixed nights.', 'Keine zwei passenden Aufteilungen. Prüfe Tagesstrecken und feste Nächte.') };
  const labels = [t('Option A', 'Variante A'), t('Option B', 'Variante B')];
  const info = t('Stage ', 'Etappe ') + day + t(' · Preview only. One extra day, remaining stages redistributed.',
    ' · Nur Vorschau. Ein zusätzlicher Tag, weitere Etappen neu verteilt.');
  if (what === 'split') return { answer: [info, a.text, b.text].join('\n'), split: { day },
    choices: [t('Which has less climbing?', 'Welche hat weniger Höhenmeter?'), ...labels] };
  let option = what === 'camp' ? last?.split?.option : what;
  if (what === 'lower' && a.up != null && b.up != null && a.up !== b.up) option = a.up < b.up ? 'A' : 'B';
  const picked = options.find(o => o.option === option);
  if (!picked) return { answer: (what !== 'lower' ? '' : a.up == null || b.up == null ? t('Ascent unknown. ', 'Höhenmeter fehlen. ') :
    t('Same ascent. ', 'Gleiche Höhenmeter. ')) + t('Option A or B?', 'Variante A oder B?'), split: { day }, choices: labels };
  const split = { day, option };
  if (what !== 'camp') return { answer: info + '\n' + picked.text, split, choices: [t('Can I camp there?', 'Kann ich da zelten?')] };
  const sites = candidatesNear(picked.stage, input.places, input.matches, 'camping', {
    departureDate: trip.departureDate, hours: input.hours, dates: rideDates(trip),
  }).filter(c => c.kind === 'campsite').slice(0, 3);
  const answer = [picked.text, ...sites.map(c => c.name + ' · km ' + Math.round(c.km) + ' · ' + Math.round(c.offRouteM) +
    t(' m off route', ' m abseits')), sites.length ? t('Check opening and availability with the campsite.', 'Öffnung und freie Plätze beim Campingplatz prüfen.') :
    t('No matching campsite in saved places.', 'Kein passender Campingplatz in den gespeicherten Orten.')].join('\n');
  return { answer, split, choices: labels };
}
