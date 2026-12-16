import type { Answer } from '../types.ts';
import type { Translate } from './template.ts';

export function germanStopDetails(say: Translate, patterns: readonly [string, string][] = []) {
  const lines = patterns.map(([source, template]) => [new RegExp(source), template] as const);
  function detailPart(text: string): string {
    for (const [pattern, translation] of lines) {
      const match = pattern.exec(text);
      if (match) return say(translation, match[1]!.replace(/^(\d+)\.(\d+)$/, '$1,$2')
        .replace(/^the night of (.+)$/, 'die Nacht vom $1')
        .replace(/^tonight$/, 'heute Nacht').replace(/^tomorrow night$/, 'morgen Nacht')
        .replace(/ \(season (.+)\)$/, ' (Saison $1)'));
    }
    return say(text);
  }

  return (answer: Answer): Answer | undefined => {
    if (answer.topic !== 'food' && answer.topic !== 'sleep') return undefined;
    return {
      ...answer,
      detail: detailPart(answer.detail),
      basis: answer.basis.map(detailPart),
      items: answer.items.map((item) => ({
        ...item,
        ...(item.detail && { detail: item.detail.split(' · ').map((part) =>
          item.links?.some((link) => link.shown === part) ? part : detailPart(part)).join(' · ') }),
      })),
    };
  };
}
