import type { ScreenInputs } from '../../core/types.ts';
import { batteryAnswer, budgetAnswer, findGear, todayNights, whoCarries } from '../../core/finch/details.ts';
import { period } from '../../core/finch/outlook.ts';
import type { Question } from '../../core/finch/talk.ts';
import { travel } from '../../core/route/travel.ts';
import { readBudget } from '../../store/trip-budget.ts';
import { readBattery, readGroup, readRecap } from '../../store/trip-library.ts';
import { readBike } from '../../store/loadcheck-read.ts';
import { readLog, due, localDay } from '../../store/service-log.ts';
import { readChecklist } from '../../store/packing-list.ts';
export { suggestions } from './split.ts';

// Read only the feature being asked about. Names and counts go straight to
// this answer. Do not retain source records or pass them to the language model.
export async function details(input: ScreenInputs, q: Question, raw: string, de: boolean) {
  const { trip, now } = input;
  const t = (en: string, german: string) => de ? german : en;
  switch (q.subject) {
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
    case 'remaining':
    case 'item': {
      const list = await readChecklist(trip);
      const item = q.subject === 'item';
      if (list.manifest) return t('Copied load · ', 'Übernommenes Gepäck · ') + findGear(list.manifest.rows, list, item ? raw : '', de);
      const { makePreview } = await import('../trip/kit-request.ts');
      const p = await makePreview(trip, now);
      const saved = p.saved || !item && (p.checklist.checked.length || p.checklist.pieces?.length || p.checklist.extra.length);
      const rows = saved ? (await import('../trip/manifest.ts')).manifest(p).rows : [];
      return findGear(rows, p.checklist, item ? raw : '', de);
    }
  }
}
