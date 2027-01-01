import type { ScreenInputs, Stage, Trip } from '../../core/types.ts';
import type { Replan } from '../../core/route/replan.ts';
import { candidatesNear } from '../../core/engines/day-beds.ts';
import { stamp } from '../../core/finch/delay.ts';
import { period } from '../../core/finch/outlook.ts';
import { stageFacts, uniqueStage } from '../../core/finch/ride.ts';
import type { Question } from '../../core/finch/talk.ts';
import { rideDates } from '../../core/route/travel.ts';
import { previewReplan } from '../../data/replan.ts';
import { inspect } from '../trip/inspect.ts';

export type Thread = { question: Question; guard?: string; split?: { day: number; option?: string; short: boolean; less?: number }; review?: () => void };

export function reviewPlan(guard: string, today: string, request: Replan) {
  return () => { inspect.value = { request, valid: (t: Trip) => stamp(t) === guard, today }; };
}

// Only keep the selected day and option between turns. Rebuild both previews
// from the current offline data. The same planner protects booked nights.
export async function suggestions(input: ScreenInputs, q: Question, last: Thread | undefined, de: boolean) {
  const { trip } = input;
  const t = (en: string, german: string) => de ? german : en;
  const what = q.subject;
  // “Less climbing on the first day” means the proposed first part,
  // even when we are splitting a much later stage of the trip.
  const flatter = what === 'flatter';
  const start = what === 'split' || what === 'shorten' || flatter;
  const short = start ? what !== 'split' : !!last?.split?.short;
  const less = start ? q.less : last?.split?.less;
  const direct = start && (q.stage != null || q.tomorrow || q.today || q.on);
  if ((!direct || last?.question.subject === 'personal') && last?.guard && last.guard !== stamp(trip))
    return { answer: t('The plan changed. Choose a stage again.', 'Der Plan hat sich geändert. Wähle die Etappe neu.') };
  const day = direct ? q.calendar || q.tomorrow || q.on || q.today ? period(input, q).stage : q.stage :
    last?.split?.day ?? uniqueStage(stageFacts(input), last?.question.stages);
  const old = day && trip.route.stages[day - 1];
  if (!day || !old || (!start && !last?.split))
    return { answer: flatter ? t('Which stage? Try “I want less climbing on stage 1”.', 'Welche Etappe? Zum Beispiel „Ich möchte weniger Höhenmeter auf Etappe 1“.') :
      t('Which stage? Try “Split stage 2”.', 'Welche Etappe? Zum Beispiel „Etappe 2 aufteilen“.') };
  const length = old.endKm - old.startKm;
  if (flatter && old.ascentM == null) return { answer: t('Ascent unknown', 'Höhenmeter fehlen') };
  const extraDays = !short || day === trip.route.stages.length ? 1 : 0;
  function summary(stage: Stage) {
    const km = (stage.endKm - stage.startKm).toLocaleString(de ? 'de' : 'en', { maximumFractionDigits: 1 });
    return km + ' km · ' + (stage.ascentM == null ? t('Ascent unknown', 'Höhenmeter fehlen') : Math.round(stage.ascentM) + ' m ↑') +
      ' · ' + Math.round(60 * stage.ridingHours) + ' min';
  }
  const options = [];
  for (const [option, share] of [['A', short ? .8 : .5], ['B', short ? .9 : .4]] as const) {
    const target = less ? length - (option === 'A' ? less : less / 2) : length * share;
    const plan = await previewReplan(input, { day, distanceKm: Math.round(target * 10) / 10, extraDays });
    if (typeof plan === 'string') continue;
    const stage = plan.trip.route.stages[day - 1]!;
    const up = stage.ascentM == null ? null : Math.round(stage.ascentM);
    const arrival = plan.comparison.after;
    const text = option + ' · ' + summary(stage) + (arrival ? t(' · arrival ~', ' · Ankunft ~') + arrival : '');
    options.push({ stage, up, text, option, request: plan.request });
  }
  const [a, b] = options;
  if (!a || !b || a.stage.endKm === b.stage.endKm)
    return { answer: t('No two feasible splits. Check day lengths and fixed nights.', 'Keine zwei passenden Aufteilungen. Prüfe Tagesstrecken und feste Nächte.') };
  const labels = [t('Option A', 'Variante A'), t('Option B', 'Variante B')];
  if (flatter && !options.some(o => o.up != null && o.up < Math.round(old.ascentM!)))
    return { answer: t('Neither option reduces the climb on this stage.', 'Keine der Varianten spart auf dieser Etappe Höhenmeter.') };
  const info = (flatter ? t('Same route and total ascent. Some climbing moves to later stages.\n',
    'Strecke und Gesamtanstieg bleiben gleich. Ein Teil der Anstiege verlagert sich auf spätere Etappen.\n') : '') +
    t('Stage ', 'Etappe ') + day + ' · ' + summary(old) + '\n' + (extraDays ?
    t('Preview only. Times at planned pace. One extra day, remaining stages redistributed.', 'Nur Vorschau. Zeiten mit Plantempo. Ein zusätzlicher Tag, weitere Etappen neu verteilt.') :
    t('Preview only. Times at planned pace. Same finish day, remaining stages redistributed.', 'Nur Vorschau. Zeiten mit Plantempo. Zieltag bleibt gleich, weitere Etappen neu verteilt.'));
  if (start) return { answer: [info, a.text, b.text].join('\n'), split: { day, short, less },
    choices: [t('Which has less climbing?', 'Welche hat weniger Höhenmeter?'), ...labels] };
  let option = what === 'camp' ? last?.split?.option : what;
  if (what === 'lower' && a.up != null && b.up != null && a.up !== b.up) option = a.up < b.up ? 'A' : 'B';
  const picked = options.find(o => o.option === option);
  if (!picked) return { answer: (what !== 'lower' ? '' : a.up == null || b.up == null ? t('Ascent unknown. ', 'Höhenmeter fehlen. ') :
    t('Same ascent. ', 'Gleiche Höhenmeter. ')) + t('Option A or B?', 'Variante A oder B?'), split: { day, short, less }, choices: labels };
  const split = { day, option, short, less };
  const review = reviewPlan(stamp(trip), period(input).today, picked.request);
  if (what !== 'camp') return { answer: info + '\n' + picked.text, split, review,
    choices: [t('Can I camp there?', 'Kann ich da zelten?'), labels[option === 'A' ? 1 : 0]!] };
  const sites = candidatesNear(picked.stage, input.places, input.matches, 'camping', {
    departureDate: trip.departureDate, hours: input.hours, dates: rideDates(trip),
  }).filter(c => c.kind === 'campsite').slice(0, 3);
  const answer = [picked.text, ...sites.map(c => c.name + ' · km ' + Math.round(c.km) + ' · ' + Math.round(c.offRouteM) +
    t(' m off route', ' m abseits')), sites.length ? t('Check opening and availability with the campsite.', 'Öffnung und freie Plätze beim Campingplatz prüfen.') :
    t('No matching campsite in saved places.', 'Kein passender Campingplatz in den gespeicherten Orten.')].join('\n');
  return { answer, split, review, choices: labels };
}
