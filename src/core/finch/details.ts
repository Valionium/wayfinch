import type { ScreenInputs, Trip } from '../types.ts';
import { quantity, type CargoRow } from '../packing/departure.ts';
import { kitNamesDE } from '../wording/de-kit.ts';
import { costsOf, type Budget } from '../route/trip-budget.ts';
import { rideRange, type BatteryPlan } from '../route/ebike.ts';
import { calendarOf, journeyOf } from '../route/journey.ts';
import { travel } from '../route/travel.ts';
import type { Group } from '../route/group.ts';
import { period } from './outlook.ts';
import type { Question } from './talk.ts';

export function budgetAnswer(input: ScreenInputs, b: Budget, de: boolean) {
  const t = (en: string, german: string) => de ? german : en;
  const { today } = period(input);
  const calendar = travel(input.trip, today);
  const { budget, spent } = costsOf(b, calendar.count);
  if (budget === null) return t('No daily budget saved. Set one in Trip → Trip costs.', 'Das Budget fehlt. Lege unter Tour → Reisekosten ein Tagesbudget fest.');
  const money = (c: number) => (c / 100).toLocaleString(de ? 'de' : 'en', { minimumFractionDigits: 2 }) + ' ' + b.plan.currency;
  const left = budget - spent;
  const days = calendar.count - Math.max(0, calendar.current);
  if (left < 0) return t('Over budget by ', 'Budget überschritten um ') + money(-left);
  const total = t('Left after recorded expenses · ', 'Übrig nach erfassten Ausgaben · ') + money(left);
  return days > 0 && calendar.start ? total + '\n' + days + t(' days remaining · ', ' verbleibende Tage · ') +
    money(Math.floor(left / days)) + t(' per day, before future costs.', ' pro Tag, vor künftigen Kosten.') : total;
}

export function batteryAnswer(input: ScreenInputs, q: Question, plan: BatteryPlan | null, de: boolean) {
  const t = (en: string, german: string) => de ? german : en;
  if (!plan) return t('No battery plan. Enter battery and charge in Trip.', 'Der Akkuplan fehlt. Trage unter Tour Akku und Ladestand ein.');
  const { route } = input.trip;
  const { stage } = period(input, q);
  const index = q.tomorrow || q.today || q.on || q.stage != null ? stage : route.stages.length;
  const end = route.stages[index - 1];
  if (!end) return t('No matching stage.', 'Keine passende Etappe.');
  const { low, fallback, days } = rideRange(route, plan);
  const charge = days[index - 1];
  return [fallback ? t('Estimate without a complete height profile', 'Schätzung ohne vollständiges Höhenprofil') : t('Battery estimate', 'Akkuschätzung'),
    low !== null && low <= end.endKm ? t('Reserve reached · charge before km ', 'Reserve erreicht · lade vor km ') + Math.floor(low) +
      t('. No charging station verified.', '. Keine Ladestation bestätigt.') : '',
    charge != null && t('Stage ', 'Etappe ') + index + ' · ' + Math.floor(charge) + '%'].filter(Boolean).join('\n');
}

export function todayNights(trip: Trip, de: boolean) {
  const t = (en: string, german: string) => de ? german : en;
  const { nights } = calendarOf(journeyOf(trip));
  const open = nights.flatMap(({ choice: n, date, afterStage }, i) => {
    if (n?.kind === 'private' || n?.kind === 'in-transit') return [];
    const confirmed = n && (n.status === 'planned' || n.status === 'booked' && date && n.bookedFor === date);
    return confirmed && (n.name || n.placeId) && !trip.stops?.days[afterStage - 1]?.closed ? [] : [i + 1 + (date ? ' · ' + date : '')];
  });
  return open.length ? [t('Nights to check', 'Offene Übernachtungen'), open.join(', ')].join('\n') :
    t('No open nights in the plan. Verify reservations separately.', 'Keine offenen Nächte im Plan. Prüfe Buchungen separat.');
}

export function whoCarries(group: Group | null, de: boolean) {
  const t = (en: string, german: string) => de ? german : en;
  return group?.items.map(i => i.name + ' · ' + (i.by === null ? t('Unassigned', 'Nicht zugeteilt') : group.riders[i.by]!.name)).join('\n') ||
    t('No shared items saved.', 'Keine gemeinsame Ausrüstung gespeichert.');
}

const locations: Record<string, string[]> = {
  bar: ['Handlebar', 'Lenker'], seat: ['Seat', 'Sattel'], top: ['Top tube', 'Oberrohr'], frame: ['Frame', 'Rahmen'],
  rack: ['Rack', 'Gepäckträger'], fork: ['Fork', 'Gabel'], pack: ['Backpack', 'Rucksack'], bottle: ['Bottle', 'Flasche'],
  deck: ['On top', 'Obenauf'], pocket: ['Pocket', 'Am Körper'], out: ['Unplaced', 'ohne Platz'], other: ['Unknown', 'Unbekannt'],
};
const synonyms: Record<string, string> = {
  stove: 'kocher|gas|stove', patch: 'patch kit|patches|flickzeug', rain: 'regenjacke|rain jacket|raincoat', change: 'wechselshirt|spare shirt',
  base1: 'wechselshirt|spare shirt', quilt: 'schlafsack|sleeping bag', bank: 'powerbank|power bank', pump: 'pumpe|pump',
};

// The lookup sees only the manifest, not custom gear notes, photos or the
// rider's other saved setups. A partial tick cannot hide an outstanding unit.
export function findGear(rows: CargoRow[], list: Parameters<typeof quantity>[0] & { skipped: string[] }, raw: string, de: boolean, brief = false) {
  const t = (en: string, german: string) => de ? german : en;
  const norm = (word: string) => word.toLowerCase().replace(/[^\p{L}\p{N}]+/gu, ' ').trim();
  const search = ' ' + norm(raw) + ' ';
  const found: string[] = [];
  for (const r of rows) {
    if (list.skipped.includes(r.row)) continue;
    const label = de && kitNamesDE[r.id] || r.name;
    if (raw) {
      const keys = [r.name, kitNamesDE[r.id], ...(synonyms[r.id] || synonyms[r.row] || '').split('|')];
      if (keys.some(k => k && norm(k) && search.includes(' ' + norm(k) + ' '))) found.push(label + ' · ' +
        r.pos.split(',').map(p => locations[p]?.[+de] || p).join(', '));
    } else {
      const left = r.count - quantity(list, r);
      if (left) found[brief && r.row.startsWith('own-') ? 'unshift' : 'push'](left + ' × ' + label);
    }
  }
  if (brief && found.length > 4) found.splice(4, found.length, '+ ' + (found.length - 4) + t(' more', ' weitere'));
  return found.join('\n') || (raw ? t('No saved location found for this item. Check Bags.', 'Kein gespeicherter Packort für diesen Gegenstand. Prüfe deine Taschen.') :
    rows.length ? t('All listed items checked off.', 'Alle aufgeführten Teile abgehakt.') :
      t('No saved packing progress. Open the packing list.', 'Kein Packstatus gespeichert. Öffne deine Packliste.'));
}
