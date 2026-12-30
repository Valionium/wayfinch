import { mentions } from './vocabulary.ts';
import type { Facts } from './ride.ts';
import type { experience } from './history.ts';
import { selection, stageAnswer, type Selection } from './stages.ts';

type Topic = 'help' | 'ride' | 'rain' | 'water' | 'bags' | 'plan' | 'history';
export type Question = { topic: Topic; tomorrow: boolean; details: boolean; stages?: Selection };

// Like the offline prototype, normalise German compounds and ignore filler.
// Unknown topics trigger a choice. A follow-up never repeats an action.
export function intent(input: string, last?: Question): Question {
  const q = input.toLowerCase().replace(/ß/g, 'ss').normalize('NFD').replace(/\p{M}/gu, '').replace(/[^a-z0-9:]+/g, ' ').trim();
  const details = /\b(mehr|details?|genauer|warum|more|explain|why)\b/.test(q);
  const tomorrow = /\b(morgen|tomorrow)\b/.test(q);
  const topic = (): Topic => {
    if (/letzt.*(tour|reise|fahrt)|ruckblick|last (ride|trip|tour)|recap|history/.test(q)) return 'history';
    if (mentions(q, 'weather')) return 'rain';
    if (mentions(q, 'bags') || /kit\b/.test(q)) return 'bags';
    if (mentions(q, 'water')) return 'water';
    if (/vergleich|anstrengend|compare/.test(q)) return 'history';
    if (mentions(q, 'plan')) return 'plan';
    if (mentions(q, 'ride') || /\bweit\b|\bkm\b|far\b|eta\b/.test(q)) return 'ride';
    if (/^(und |and |what about |wie sieht es )?(morgen|tomorrow|today|heute|mehr|warum|wieso|genauer|more|explain|why|details?)( details?| bitte| please| aus)?$/.test(q)) {
      if (last?.topic === 'plan' && /today|heute|morgen|tomorrow/.test(q)) return 'ride';
      return last?.topic ?? 'help';
    }
    return 'help';
  };
  const kind = topic();
  if (kind !== 'water' && kind !== 'rain' && kind !== 'bags') {
    const stages = selection(q, last?.topic === 'plan' ? last.stages ?? {} : undefined);
    if (stages) return { topic: 'plan', tomorrow: false, details, stages };
  }
  return { topic: kind, tomorrow: tomorrow || (!!last?.tomorrow && details && !/today|heute/.test(q)), details };
}

const bagNames: Record<string, [string, string]> = {
  bar: ['Handlebar', 'Lenker'], seat: ['Seat', 'Sattel'], top: ['Top tube', 'Oberrohr'], frame: ['Frame', 'Rahmen'],
  rack: ['Rack', 'Gepäckträger'], fork: ['Fork', 'Gabel'], pack: ['Backpack', 'Rucksack'],
};

export function reply(f: Facts, q: Question, de: boolean, previous?: ReturnType<typeof experience>) {
  const t = (en: string, german: string) => de ? german : en;
  const n = (v: number) => v.toLocaleString(de ? 'de' : 'en', { maximumFractionDigits: 1 });
  const { day, bags } = f;
  const when = q.tomorrow ? t('Tomorrow', 'Morgen') : t('Today', 'Heute');
  const label = (d: { km: number; up: number | null }) => n(d.km) + ' km' + (d.up === null ? '' : ' · ' + n(Math.round(d.up)) + ' m ↑');
  if (q.topic === 'history') {
    if (!previous) return t('I need a saved past trip with ridden kilometres in the journal.', 'Dafür brauche ich eine vergangene, gespeicherte Tour mit gefahrenen Kilometern im Tagebuch.');
    const { date, days, average, delta } = previous;
    const target = q.tomorrow ? f.next : f.stages.find(s => s.date === f.today) ?? f.stages[0];
    return [t('Last ride · ', 'Letzter Fahrtag · ') + date, label(previous) + ' · ' + days + ' × Ø ' + n(average) + ' km',
      delta !== null ? t('Matched days vs plan · ', 'Vergleichbare Tage zum Plan · ') + (delta > 0 ? '+' : '') + n(delta) + ' km' : '',
      target && target.km > average ? t('Allow extra time for the longer stage.', 'Plane für die längere Etappe mehr Zeit ein.') + ' (' + n(target.km) + ' km)' :
        t('Distance alone can’t explain fatigue.', 'Die Distanz allein erklärt keine Erschöpfung.')].filter(Boolean).join('\n');
  }
  if (q.topic === 'plan') return stageAnswer(f.stages, q.stages ?? {}, de, n);
  if (q.topic === 'bags') {
    if (!bags) return t('Check your kit in Trip → Bags first.', 'Prüfe zuerst deine Packliste unter Tour → Taschen.');
    const volume = bags.kitL != null && bags.mountedL != null && q.details
      ? n(bags.kitL) + t(' l of gear · ', ' l Gepäck · ') + n(bags.mountedL) +
        t(' l mounted. Fit and access also matter.\n', ' l montiert. Auch Passform und Erreichbarkeit zählen.\n') : '';
    return (bags.estimated ? t('Estimate · ', 'Schätzung · ') : '') + bags.count + (bags.count === 1 ? t(' bag', ' Tasche') : t(' bags', ' Taschen')) + ' · ' + n(bags.kg) + ' kg\n' + volume + (bags.over
      ? t('Some kit is still unplaced. Check Bags first.', 'Es ist noch Gepäck ohne Platz. Prüfe zuerst deine Taschen.')
      : bags.alternative ? t('Try this smaller set and check the fit', 'Teste diese kleinere Auswahl und prüfe die Befestigung') + ' · ' +
        bags.alternative.map(x => bagNames[x]?.[+de] ?? x).join(', ')
      : t('I can’t confirm a smaller set. Check the kit in Bags.', 'Weniger Taschen kann ich nicht bestätigen. Prüfe die Packliste unter Taschen.'));
  }
  if (q.topic === 'help') return t('Do you mean the stage, rain, water or bags?', 'Meinst du die Etappe, Regen, Wasser oder Taschen?');
  const stage = q.tomorrow ? f.next : day;
  if (!stage) return when + t(' · No active riding stage. Try “All stages”.', ' · Keine aktive Etappe. Frag nach „Alle Etappen“.');
  if (!day || q.tomorrow) return when + ' · ' + label(stage) + ' · ' + f.start + ' · ' + Math.round(60 * stage.hours) + ' min' +
    (q.topic === 'ride' ? '' : t('\nI only have ride conditions for today.', '\nDie Hinweise unterwegs gelten nur für heute.'));
  if (q.topic === 'water') return (day.refill === null
    ? t('No confirmed refill ahead.', 'Keine bestätigte Wasserstelle voraus.')
    : t('Mapped refill at km ', 'Verzeichnete Wasserstelle bei km ') + n(day.refill)) +
    (day.water === 'fine' ? '' : t(' Check Water before relying on it.', ' Prüfe die Wasserkarte, bevor du dich darauf verlässt.'));
  const stale = day.age !== null && day.age > 30;
  const eta = day.arrival && !stale ? t('Stage finish around ', 'Etappenziel gegen ') + day.arrival : '';
  const position = day.age === null ? t('Plan', 'Plan') : t('Position · ', 'Position · ') + day.age + t(' min ago', ' Min. alt');
  const weather = day.weather === 'thunder' ? t('Thunderstorm risk. Check Weather.', 'Gewitter möglich. Prüfe die Wetterkarte.')
    : day.weather === 'clear' ? t('No rain window shown on the stage. Conditions can change.', 'Kein Regenfenster auf der Etappe angezeigt. Das kann sich ändern.')
    : !day.weather ? t('I need a fresh, complete forecast.', 'Mir fehlt eine aktuelle, vollständige Vorhersage.')
    : day.weather === 'check' ? t('Check Weather before setting off.', 'Prüfe vor der Abfahrt die Wetterkarte.')
    : day.rain ? t('Rain on the route possible from around ', 'Auf der Strecke ist Regen möglich ab etwa ') + day.rain
    : t('Rain on the route is possible. Check Weather.', 'Unterwegs ist Regen möglich. Prüfe die Wetterkarte.');
  return [position + ' · ' + label(day), stale ? t('Update position first.', 'Aktualisiere zuerst die Position.') : eta,
    !stale && day.minutes && (q.details || q.topic === 'ride') ? Math.floor(day.minutes / 60) + ' h ' + day.minutes % 60 + t(' min riding', ' Min. Fahrzeit') : '',
    q.topic === 'rain' || q.details ? weather : '', q.details && day.up === null ? t('Ascent unknown.', 'Höhenmeter fehlen.') : ''].filter(Boolean).join('\n');
}
