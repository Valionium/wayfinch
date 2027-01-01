import type { ScreenInputs } from '../../core/types.ts';
import { batteryAnswer, budgetAnswer, findGear, todayNights, whoCarries } from '../../core/finch/details.ts';
import { period } from '../../core/finch/outlook.ts';
import { rideAdvice, spending } from '../../core/finch/history.ts';
import { stamp } from '../../core/finch/delay.ts';
import { readTimes } from '../../store/ride-times.ts';
import type { Question } from '../../core/finch/talk.ts';
import { travel } from '../../core/route/travel.ts';
import { readBudget, validBudget } from '../../store/trip-budget.ts';
import { readBattery, readGroup, readRecap, listTours } from '../../store/trip-library.ts';
import { readBike } from '../../store/loadcheck-read.ts';
import { readLog, due, localDay } from '../../store/service-log.ts';
import { readChecklist } from '../../store/packing-list.ts';
import { reviewPlan } from './split.ts';
export { suggestions } from './split.ts';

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

// Read only the feature being asked about. Names and counts go straight to
// this answer. Do not retain source records or pass them to the language model.
export async function details(input: ScreenInputs, q: Question, raw: string, de: boolean): Promise<string | undefined> {
  const { trip, now } = input;
  const t = (en: string, german: string) => de ? german : en;
  switch (q.subject) {
    case 'pastCost': {
      const { today } = period(input);
      const [a, b] = (await listTours()).map(tour => ({ tour, ...travel(tour.plan) }))
        .filter(row => row.end && row.end < today).sort((a, b) => b.end!.localeCompare(a.end!));
      const budget = a && a.end !== b?.end ? validBudget(a.tour.budget) : undefined;
      return spending(budget ?? undefined, a?.count ?? 0, await readBudget(trip), de);
    }
    case 'budget': return budgetAnswer(input, await readBudget(trip), de);
    case 'battery': return batteryAnswer(input, q, await readBattery(trip), de);
    case 'group': return whoCarries(await readGroup(trip), de);
    case 'nights': return todayNights(trip, de);
    case 'progress': {
      const { today } = period(input, q);
      const rows = (await readRecap(trip)).rows.filter(r => r.date <= today && r.km != null && r.planned != null);
      const delta = rows.reduce((v, r) => v + Math.round(10 * r.km!) - Math.round(10 * r.planned!), 0) / 10;
      return rows.length ? t('Journal vs plan · ', 'Tagebuch zum Plan · ') + rows.length + t(' days · ', ' Tage · ') +
        delta.toLocaleString(de ? 'de' : 'en', { signDisplay: 'exceptZero' }) + ' km' :
        t('No matching journal distances yet.', 'Im Tagebuch fehlen vergleichbare Strecken.');
    }
    case 'service': {
      const bike = readBike(), log = bike && await readLog(bike.id);
      if (!log?.tasks.length) return t('No maintenance intervals saved for this bike.', 'Keine Wartungsintervalle für dieses Rad gespeichert.');
      const today = localDay(now);
      return log.tasks.map(task => due(task, log.km, today) ? task.name + t(' · Due now', ' · Jetzt fällig') :
        due(task, log.km + trip.route.lengthKm, travel(trip).end || today) ? task.name + t(' · By trip end', ' · Bis Reiseende') : '')
        .filter(Boolean).join('\n') || t('No saved interval due.', 'Kein gespeichertes Intervall fällig.');
    }
    case 'departure':
    case 'remaining':
    case 'item': {
      const list = await readChecklist(trip);
      const item = q.subject === 'item';
      const brief = q.subject === 'departure';
      let packing;
      if (list.manifest) packing = t('Copied load · ', 'Übernommenes Gepäck · ') + findGear(list.manifest.rows, list, item ? raw : '', de, brief);
      else {
        const { makePreview } = await import('../trip/kit-request.ts');
        const p = await makePreview(trip, now);
        const saved = p.saved || !item && (p.checklist.checked.length || p.checklist.pieces?.length || p.checklist.extra.length);
        const rows = saved ? (await import('../trip/manifest.ts')).manifest(p).rows : [];
        packing = findGear(rows, p.checklist, item ? raw : '', de, brief);
      }
      if (!brief) return packing;
      const { inspection } = await import('../trip/departure.tsx');
      const { tasks, key } = inspection(trip, readBike(), localDay(now), de);
      const ticks = localStorage.getItem(key) || '';
      const open = tasks.filter((_, i) => !ticks.includes(String(i)));
      return [t('Bike checks today · ', 'Radcheck heute · ') + (open.join(', ') || t('All checked off', 'Alles abgehakt')),
        todayNights(trip, de), t('Pack & leave', 'Packen & starten'), packing].join('\n');
    }
  }
}
