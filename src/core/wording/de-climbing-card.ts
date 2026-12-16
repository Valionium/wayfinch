import { formatNearestHm, localIsoDate } from '../answers/time.ts';
import type { ClimbingReadout } from '../engines/climbing.ts';
import type { Answer } from '../types.ts';
import { W } from './en.ts';
import type { Translate } from './template.ts';

const decimal = (value: string): string => value.replace('.', ',');

export function germanClimbingCard(answer: Answer, values: ClimbingReadout | null, say: Translate, date: (iso: string) => string): Answer {
  const basis = answer.basis.map((line) => say(line));
  if (!values) return { ...answer, title: say(answer.title), basis };
  const title = values.atEnd ? say(W.climbLeftToEnd('%1'), values.toEnd)
    : say(W.climbLeft('%1', '%2', '%3'), values.toStop, decimal(values.stopKm), values.toEnd);
  const next = values.next;
  if (!next) return { ...answer, title, detail: say(answer.detail), basis };

  const time = next.at ? say('about %1', formatNearestHm(next.at, next.tz)) : '';
  const shown = next.later && next.at ? say('%1, %2', date(localIsoDate(next.at, next.tz)), time) : time;
  const top = shown ? say(W.climbTop('%1'), shown) : '';
  const detail = say(W.climbNextDetail('%1', '%2', '%3', '%4'), decimal(next.length), next.gain, decimal(next.average), decimal(next.steepest));
  const items = answer.items.map((item) => ({ ...item, label: say(W.climbNext('%1'), decimal(next.start)), detail: top ? `${detail} · ${top}` : detail }));
  return { ...answer, title, items, basis };
}
