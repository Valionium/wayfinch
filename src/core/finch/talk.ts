import { mentions } from './vocabulary.ts';
import { choiceNumber, continues, purpose, scope, spellingOf } from './query.ts';
import type { Facts } from './ride.ts';
import type { experience } from './history.ts';
import { selection, stageAnswer, type Selection } from './stages.ts';

type Topic = 'help' | 'ride' | 'rain' | 'water' | 'bags' | 'plan' | 'history' | 'unsupported';
export type Question = { topic: Topic; tomorrow: boolean; today?: boolean; details: boolean; stages?: Selection;
  less?: number; supermarket?: boolean; pick?: 'dates' | number[]; relative?: boolean;
  stage?: number | null; calendar?: boolean; part?: number | null; start?: string; on?: string | number; guide?: string; subject?: string; also?: 'water' | 'wind' };

// Only these read-only facts may share a selected time and section. Never
// copy an edit, personal consent or app navigation into another question.
function condition(q: Question) {
  return /^(rain|water|wind|sunset|shopping|bottles|offline|leave)$/.test(q.subject ?? q.topic);
}

// Like the offline prototype, normalise German compounds and ignore filler.
// Unknown topics trigger a choice. A follow-up never repeats an action.
export function intent(input: string, last?: Question): Question {
  const text = spellingOf(input.toLowerCase().replace(/ß/g, 'ss').normalize('NFD').replace(/\p{M}/gu, '').replace(/[^a-z0-9:]+/g, ' ').trim());
  const parsed = scope(text);
  const { q } = parsed;
  if (Array.isArray(last?.pick)) {
    const stage = choiceNumber(q);
    if (stage != null) return last.pick.includes(stage) || !last.pick.length
      ? { ...last, pick: undefined, stage } : { ...last };
  }
  const result = interpret(input, text, parsed, last);
  if (!condition(result)) return result;
  const today = /\b(heute|today)\b/.test(q);
  if ((result.tomorrow && today) || (result.on === 2 && (today || result.tomorrow))) {
    result.today = today;
    result.pick = 'dates';
  }
  const labelled = q.replace(/\b(\d+) (?:(?:etappe|stage|tag|day) )?(oder|und|or|and) (?:(?:auf der|am|on the) )?(\d+) (etappen?|stages?|tage?|days?)\b/, '$4 $1 $2 $3');
  const pair = /\b(etappen?|stages?|tage?|days?) (\d+) (?:oder|und|or|and) (?:(?:etappe|stage|tag|day) )?(\d+)\b(?!:| (?:km|uhr|lit|bottles?|flaschen|hours?))/.exec(labelled);
  if (pair && pair[2] !== pair[3]) {
    result.pick = [Number(pair[2]), Number(pair[3])];
    result.calendar = /^(tag|day)/.test(pair[1]!);
  }
  if (/\b(rain|regen|regnet|regnen|schauer|showers|niederschlag)\b/.test(q) && /\b(and|und)\b/.test(q) &&
      (result.subject === 'wind' || result.topic === 'rain' && /\b(wind|windet|windig|windy|gegenwind|seitenwind|headwind|crosswind)\b/.test(q))) {
    result.topic = 'rain';
    result.subject = undefined;
    result.also = 'wind';
  }
  if (last && continues('condition', q)) {
    if (last.stages) result.relative = true;
    else if (condition(last) || last.topic === 'ride') {
      const { stage, calendar, today, tomorrow, start, part, on, pick } = last;
      return { ...result, stage, calendar, today, tomorrow, start, part, on, pick };
    }
  }
  return result;
}

function interpret(input: string, text: string, parsed: ReturnType<typeof scope>, last?: Question): Question {
  const { q, ...period } = parsed;
  const details = /\b(mehr|details?|genauer|warum|more|explain|why)\b/.test(q);
  const tomorrow = /\b(morgen|tomorrow|morgige[nr]?|next stage|next leg|next day|nachsten tag|nachsten etappe|nachsten tagesstrecke)\b/.test(q);
  const route = purpose(text);
  // An unspecified leg or a pair is not a request about the whole trip.
  if (route === '+personal' && (/\d (und|and) ((stage|etappe) )?\d/.test(q) ||
    !period.stage && !tomorrow && !period.on && !/\b(today|heute|heutige[nr]?)\b/.test(q) && /\b(die etappe|this stage|the stage)\b/.test(q)))
    period.stage = 0;
  let less: number | undefined;
  if (route === '+shorten' && /\d ?(km|kilomet)/.test(text)) {
    const amounts = [...input.matchAll(/\b(\d+(?:[.,]\d+)?)\s*(km|kilometers?|kilometres?)\b/gi)];
    less = Number(amounts[0]?.[1]?.replace(',', '.'));
    if (amounts.length !== 1 || !less || !/\b(um|by) \d|(?:km|kilometers?|kilometres?) (weniger|less)\b/.test(text))
      return { topic: 'unsupported', details, tomorrow };
  }
  if (route) return { details, tomorrow, today: /\b(today|heute|heutige[nr]?)\b/.test(q), ...period,
    less, supermarket: route === '+shopping' && /supermarke?t/.test(q),
    topic: route === 'unsupported' ? 'unsupported' : route === '+water' ? 'water' : 'help',
    guide: route.startsWith('@') ? route.slice(1) : undefined,
    subject: route.startsWith('+') ? route.slice(1) : undefined };
  if (last && (['rain', 'water', 'ride'].includes(last.topic) ||
      /^(battery|shopping|sunset|leave|wind|offline|bottles|personal)$/.test(last.subject ?? ''))) {
    if (condition(last) && /^(mehr|more|details?|mehr details|more details?|genauer)( bitte| please)?$/.test(q))
      return { ...last, details: true };
    if (continues('day', q)) return { ...period, details, tomorrow, today: /\b(heute|today)\b/.test(q),
      ...(last.pick && { start: last.start, part: last.part }),
      topic: last.topic, subject: last.subject, also: last.also, supermarket: last.supermarket };
    if (period.start && last.subject !== 'personal' && continues('time', q)) return { ...last, start: period.start };
    if (period.part && condition(last) && continues('half', q)) return { ...last, part: period.part };
  }
  const topic = (): Topic => {
    if (mentions(q, 'history')) return 'history';
    if (mentions(q, 'weather') || /\b((?:bleibt es|bleibe ich|wird es|ist es) .*?trocken|(?:look|be|stay) dry)\b/.test(q)) return 'rain';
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
  if (kind === 'ride' && (period.calendar || period.on) && (mentions(q, 'distance') || /\b(weit|far|lang|long)\b/.test(q)))
    return { ...period, topic: kind, tomorrow, details };
  if (kind === 'history' && mentions(q, 'history')) return { topic: kind, tomorrow, details };
  if (kind !== 'water' && kind !== 'rain' && kind !== 'bags') {
    const stages = selection(q, last?.topic === 'plan' ? last.stages ?? {} : undefined);
    if (stages) return { topic: 'plan', tomorrow: false, details, stages };
  }
  return { topic: kind, tomorrow: tomorrow || (!!last?.tomorrow && details && !/today|heute/.test(q)), details,
    ...period, also: kind === 'rain' && mentions(q, 'water') && /\b(und|and)\b/.test(q) ? 'water' : undefined };
}

const bagNames: Record<string, [string, string]> = {
  bar: ['Handlebar', 'Lenker'], seat: ['Seat', 'Sattel'], top: ['Top tube', 'Oberrohr'], frame: ['Frame', 'Rahmen'],
  rack: ['Rack', 'Gepäckträger'], fork: ['Fork', 'Gabel'], pack: ['Backpack', 'Rucksack'],
};

export function unavailable(de: boolean) {
  return de ? 'Das kann ich nicht beantworten.' : 'I can’t answer that.';
}

export function reply(f: Facts, q: Question, de: boolean, previous?: ReturnType<typeof experience>): string {
  const t = (en: string, german: string) => de ? german : en;
  if (q.topic === 'unsupported' || q.subject) return unavailable(de);
  if (q.also) return [reply(f, { ...q, also: undefined }, de), q.also === 'wind'
    ? t('Wind data missing.', 'Winddaten fehlen.') : reply(f, { ...q, topic: q.also, also: undefined }, de)].join('\n');
  if (q.topic === 'rain' || q.topic === 'water') {
    const target = q.stage != null ? f.stages[q.stage - 1] : undefined;
    if (q.start || q.part || q.tomorrow || (q.on && (typeof q.on === 'number' || !f.today.endsWith(q.on))) || (q.stage != null && target?.date !== f.today)) {
      const missing = q.topic === 'rain' ? t('No forecast available', 'Keine Wetterdaten verfügbar') : t('No refill data available', 'Keine Wasserdaten verfügbar');
      return missing + ' · ' + (q.tomorrow ? t('Tomorrow', 'Morgen') : target?.date ?? t('Requested section', 'Gewünschter Abschnitt'));
    }
  }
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
