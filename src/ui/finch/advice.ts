import type { ScreenInputs, Trip } from '../../core/types.ts';
import type { Replan } from '../../core/route/replan.ts';
import type { Question } from '../../core/finch/talk.ts';
import { period } from '../../core/finch/outlook.ts';
import { rideAdvice } from '../../core/finch/history.ts';
import { stamp } from '../../core/finch/delay.ts';
import { readTimes } from '../../store/ride-times.ts';
import { travel } from '../../core/route/travel.ts';
import { inspect } from '../trip/inspect.ts';

export function reviewPlan(guard: string, today: string, request: Replan) {
  return () => { inspect.value = { request, valid: (t: Trip) => stamp(t) === guard, today }; };
}

export async function personal(input: ScreenInputs, q: Question, de: boolean, loaded?: boolean, consent?: string) {
  const { trip } = input;
  const t = (en: string, german: string) => de ? german : en;
  const { today, stage } = period(input, q);
  const day = q.today || q.tomorrow || q.on ? stage : q.calendar ? travel(trip).at(q.stage! - 1) : q.stage ?? null;
  const guard = stamp(trip);
  const key = today + '/' + day + '/' + guard;
  if (loaded !== undefined && key !== consent)
    return { answer: t('The plan or day changed. Ask again.', 'Plan oder Tag hat sich geändert. Bitte frage erneut.') };
  if (day !== null && !trip.route.stages[day - 1])
    return { answer: t('Which riding stage do you mean? Try “Is stage 1 realistic for me?”',
      'Welche Radetappe meinst du? Frag zum Beispiel „Schaffe ich Etappe 1?“') };
  if (loaded === undefined) return { consent: key, answer: (day ? t('Stage ', 'Etappe ') + day : t('Whole trip', 'Gesamte Tour')) +
    t(' · Compare with up to 12 past rides from Personal riding time on this device for this question only?',
      ' · Nur für diese Frage mit bis zu 12 früheren Fahrten aus der persönlichen Fahrzeitprognose auf diesem Gerät vergleichen?') };
  const result = rideAdvice(trip.route, day, await readTimes(), loaded, today, de);
  if (!result) return {
    answer: t('No matching past rides. In Trip → Personal riding time, log a completed day before today with the same luggage setting.',
      'Keine passenden früheren Fahrten. Trage unter Tour → Persönliche Fahrzeitprognose einen früheren Fahrtag mit derselben Gepäckauswahl ein.'),
    choices: [t('Personal pace', 'Persönliches Tempo')],
  };
  const { answer, day: focus, less, request } = result;
  if (!focus) return { answer };
  const shorten = de ? 'Etappe ' + focus + ' verkürzen' + (less ? ' · ' + String(less).replace('.', ',') + ' km weniger' : '') :
    'Shorten stage ' + focus + (less ? ' by ' + less + ' km' : '');
  const alternative = day === null && trip.route.stages.length > 1 ?
    de ? 'Etappe ' + focus + ' aufteilen' : 'Split stage ' + focus :
    t('What did my last trip cost?', 'Was hat meine letzte Tour gekostet?');
  const plan = travel(trip, today);
  const review = request && plan.index(focus) >= plan.current && plan.count + request.extraDays <= 31 ?
    reviewPlan(guard, today, request) : undefined;
  return { answer, guard, review, choices: [shorten, alternative] };
}
