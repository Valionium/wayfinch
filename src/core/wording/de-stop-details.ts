import type { Answer } from '../types.ts';
import type { Translate } from './template.ts';

export type StopDetailPattern = [source: string, template: string, keepFirst?: boolean];

export function germanStopDetails(say: Translate, patterns: readonly StopDetailPattern[] = []) {
  const lines = patterns.map(([source, template, keepFirst]) => [new RegExp(source), template, keepFirst] as const);
  function translatedPattern(text: string): string | undefined {
    for (const [pattern, translation, keepFirst] of lines) {
      const match = pattern.exec(text);
      if (match) return say(translation, ...match.slice(1).map((value, i) => keepFirst && i === 0 ? value : value.replace(/^(\d+)\.(\d+)$/, '$1,$2')
        .replace(/^(\d{1,2}) ([A-Z][a-z]{2})$/, (_, day, month) => day + '. ' + say(month))
        .replace(/^the night of (.+)$/, 'die Nacht vom $1')
        .replace(/^tonight$/, 'heute Nacht').replace(/^tomorrow night$/, 'morgen Nacht')
        .replace(/ \(season (.+)\)$/, ' (Saison $1)')));
    }
  }

  const detailPart = (text: string): string => translatedPattern(text) ?? say(text);
  const detail = (text: string) => text.split(' · ').map(detailPart).join(' · ');

  const localize = (answer: Answer): Answer | undefined => {
    if (answer.topic === 'weather' && answer.detail) return { ...answer, detail: detail(answer.detail) };
    if (answer.topic !== 'food' && answer.topic !== 'sleep' && answer.topic !== 'daylight' && answer.topic !== 'help') return undefined;
    return {
      ...answer,
      title: answer.topic === 'help' ? detailPart(answer.title) : detail(answer.title),
      detail: answer.topic === 'help' ? answer.detail.split(/(?<=\.) (?=[A-Z])/).map(detailPart).join(' ') : detail(answer.detail),
      basis: answer.basis.map(detailPart),
      items: answer.items.map((item) => ({
        ...item,
        label: item.label.split(' · ').map((part, i) => answer.topic === 'help' && !i ? part : translatedPattern(part) ?? part).join(' · '),
        ...(item.links && answer.topic === 'help' && { links: item.links.map(link => ({ ...link, shown: detailPart(link.shown) })) }),
        ...(item.detail && { detail: item.detail.split(' · ').map((part) =>
          answer.topic !== 'help' && item.links?.some((link) => link.shown === part) ? part : detailPart(part)).join(' · ') }),
      })),
    };
  };
  return Object.assign(localize, { line: detail });
}
