import { sets } from './sets.ts';

export type Language = 'de' | 'en';
export type Prompt = {
  id: string;
  category: string;
  lang: Language;
  question: string;
  goal: string;
  previous?: string;
  lead?: string;
};

function expand(): Prompt[] {
  const cases: Prompt[] = [];
  for (const [category, rows] of Object.entries(sets)) for (const [index, row] of rows.entries()) {
    for (const lang of ['de', 'en'] as const) {
      const [starts, variants] = row[lang];
      for (const [i, start] of starts.split('|').entries()) for (const [j, variant] of variants.split('|').entries()) {
        const id = [category, index + 1, lang, i + 1, j + 1].join('-');
        if (row.lead) {
          cases.push({ id, category, lang, goal: row.goal, previous: start, lead: row.lead, question: variant });
        } else {
          if (start.split('~').length !== 2) throw Error('Bad prompt ' + id);
          cases.push({ id, category, lang, goal: row.goal, question: start.replace('~', variant) });
        }
      }
    }
  }
  return cases;
}

export const cases = expand();
