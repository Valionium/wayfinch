import { mentions } from './vocabulary.ts';
import { continues } from './query.ts';
import type { Facts } from './ride.ts';

type Metric = 'km' | 'minutes' | 'up';
export type Selection = { metric?: Metric; low?: boolean; numbers?: number[] };

// Match the question against the planned riding stages, never the positions,
// pauses or journal. A bare superlative can refer back to a plan question.
export function selection(q: string, last?: Selection): Selection | undefined {
  if (mentions(q, 'other')) return;
  if (last && continues('reverse', q)) {
    if (last.metric) return { ...last, low: !last.low };
    if (last.numbers?.length === 2) return { numbers: [...last.numbers].reverse() };
  }
  if (last?.numbers?.length === 2) {
    const swap = /^(?:and |und |compare |vergleiche )?(\d+) (?:mit|und|and|with|vs) (\d+)$/.exec(q);
    if (swap) return { numbers: [+swap[1]!, +swap[2]!] };
  }
  const stage = mentions(q, 'stage') || /\b(days?|tag|leg|abschnitt)\b/.test(q);
  const pair = /(?:etappen?|fahrtag|tag|stages?|days?) (?:nr |number )?(\d+)\b(?: (?:und|mit|and|with|vs|to|gegen) (?:etappe |stage |tag |day )?(\d+)\b)?/.exec(q)
    ?? /\b(\d+) (?:und|mit|and|with) (\d+) (?:etappen?|stages?|tage?|days?)\b/.exec(q);
  const first = pair?.[1] ?? /(\d+)(?:st|nd|rd|th)? (?:etappe|stage)\b/.exec(q)?.[1];
  if (first) return { numbers: pair?.[2] ? [+first, +pair[2]] : [+first] };
  const climb = mentions(q, 'ascent');
  const quantity = /meist|wenigst|most|least|fewest/.test(q);
  if (!stage && !last && !(climb && quantity) && !mentions(q, 'distance')) return;
  const low = mentions(q, 'low');
  if (low || mentions(q, 'high')) {
    const metric = climb ? 'up' : mentions(q, 'time') ? 'minutes' : undefined;
    const follow = quantity && !mentions(q, 'distance') ? last?.metric : undefined;
    return { low, metric: metric ?? follow ?? 'km' };
  }
  if (stage && /vergleich|compare/.test(q)) return {};
  if (last && /^(mehr details|genauer|more details?|details?)$/.test(q)) return last;
}

type Stage = Facts['stages'][number];
const rounded = (stages: Stage[]) => stages.map(s => ({ ...s, km: Math.round(s.km * 10) / 10,
  minutes: Math.round(s.hours * 60), up: s.up === null ? null : Math.round(s.up) }));

function ranked(rows: ReturnType<typeof rounded>, metric: Metric, low?: boolean) {
  if (metric === 'up' && rows.some(s => s.up === null)) return [];
  const best = (low ? Math.min : Math.max)(...rows.map(s => s[metric]!));
  return rows.filter(s => s[metric] === best);
}

export function uniqueStage(stages: Stage[], selection?: Selection) {
  if (!selection) return;
  const { numbers, metric, low } = selection;
  const chosen = numbers ?? (metric && ranked(rounded(stages), metric, low).map(s => s.number));
  return chosen?.length === 1 ? chosen[0] : undefined;
}
const titles: Record<Metric, { high: [string, string]; low: [string, string] }> = {
  minutes: { high: ['Longest planned riding time', 'Längste geplante Fahrzeit'], low: ['Shortest planned riding time', 'Kürzeste geplante Fahrzeit'] },
  up: { high: ['Most climbing', 'Meiste Höhenmeter'], low: ['Least climbing', 'Wenigste Höhenmeter'] },
  km: { high: ['Longest distance', 'Längste Strecke'], low: ['Shortest distance', 'Kürzeste Strecke'] },
};

export function stageAnswer(stages: Stage[], { metric, low, numbers }: Selection, de: boolean, n: (v: number) => string) {
  const t = (en: string, german: string) => de ? german : en;
  if (!stages.length) return t('No planned stages.', 'Keine Etappen geplant.');
  const unknown = t('Ascent unknown.', 'Höhenmeter fehlen.');
  // Rank and subtract what the rider sees, at 0.1 km, whole metres and minutes.
  const rows = rounded(stages);
  let title = t('Planned riding time', 'Geplante Fahrzeit');
  let chosen = rows;
  if (numbers) {
    if (numbers.some(i => i < 1 || i > rows.length)) return t('Choose a stage from ', 'Wähle eine Etappe von ') + '1–' + rows.length + '.';
    if (numbers[0] === numbers[1]) return t('Choose two different stages.', 'Wähle zwei verschiedene Etappen.');
    chosen = numbers.map(i => rows[i - 1]!);
  } else if (metric) {
    chosen = ranked(rows, metric, low);
    if (!chosen.length) return unknown + ' ' + t('I can’t rank the stages.', 'Kein vollständiger Vergleich möglich.');
    title = t(...titles[metric][low ? 'low' : 'high']);
  }
  const lines = chosen.map(s => [
    t('Stage ', 'Etappe ') + s.number, s.date, n(s.km) + ' km', s.up === null ? unknown : n(s.up) + ' m ↑',
    [s.minutes >= 60 && Math.floor(s.minutes / 60) + ' h', (s.minutes % 60 || s.minutes < 60) && s.minutes % 60 + ' min'].filter(Boolean).join(' '),
  ].filter(Boolean).join(' · '));
  const [a, b] = chosen;
  if (numbers && a && b) {
    const signed = (v: number) => (v > 0 ? '+' : '') + n(v);
    lines.push([b.number + ' − ' + a.number, signed(b.km - a.km) + ' km', a.up !== null && b.up !== null && signed(b.up - a.up) + ' m ↑',
      signed(b.minutes - a.minutes) + ' min'].filter(Boolean).join(' · '));
  }
  return [title, ...lines].join('\n');
}
