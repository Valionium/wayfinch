import { expect, test } from 'vitest';
import { cases, type Prompt } from '../../finch/questions.ts';
import { control } from '../../finch/control.ts';
import { sample } from '../../finch/sample.ts';
import { grade, rules, summary } from '../../finch/grade.ts';
import { labels } from '../../finch/labels.ts';

const targets = { app: 500, route: 500, weather: 300, supplies: 300, bike: 500, gear: 400,
  personal: 300, conversation: 300, informal: 400, unknown: 500 };

test('[FINCH-KNOW] the additional free-form sample is separate and balanced across languages and tasks', () => {
  const all = [...cases, ...control, ...sample];
  expect(sample).toHaveLength(120);
  expect(new Set(all.map(q => q.id)).size).toBe(all.length);
  const key = (q: Prompt) => [q.previous, q.question].map(s => s?.normalize('NFKC').toLowerCase().replace(/[^\p{L}\d]/gu, '')).join('/');
  expect(new Set(all.map(key)).size).toBe(all.length);
  for (const category of Object.keys(targets)) for (const lang of ['de', 'en'])
    expect(sample.filter(q => q.category === category && q.lang === lang)).toHaveLength(6);
  for (const q of sample) {
    expect(rules[q.goal], q.id).toBeDefined();
    expect(Boolean(q.previous)).toBe(q.category === 'conversation');
    if (q.previous) expect(rules[q.lead!], q.id).toBeDefined();
  }
});

test('[FINCH-KNOW] 4,000 independent case IDs, balanced languages, separate unseen wording', () => {
  expect(cases).toHaveLength(4000);
  expect(control).toHaveLength(200);
  expect(Object.keys(labels).sort()).toEqual(Object.keys(rules).sort());
  const all = [...cases, ...control];
  expect(new Set(all.map(q => q.id)).size).toBe(all.length);
  const seen = new Set<string>();
  for (const q of all) {
    const key = [q.previous, q.question].map(s => s?.normalize('NFKC').toLowerCase().replace(/[^\p{L}\d]/gu, '')).join('/');
    if (seen.has(key)) throw Error('Repeated dialogue ' + q.id + ' ' + key);
    seen.add(key);
    expect(q.question.length).toBeGreaterThan(2);
    expect(q.question.length).toBeLessThanOrEqual(240);
    expect(q.question).not.toContain('~');
    expect(Boolean(q.previous)).toBe(q.category === 'conversation');
    expect(rules[q.goal], q.id).toBeDefined();
    if (q.previous) expect(rules[q.lead!], q.id).toBeDefined();
    if (q.previous) expect(q.previous.length).toBeLessThanOrEqual(240);
    if (!rules[q.goal]!(q.lang, fixture).required.length) throw Error('Empty answer key ' + q.id);
  }
  for (const [category, size] of Object.entries(targets)) for (const lang of ['en', 'de']) {
    const relevant = (q: Prompt) => q.category === category && q.lang === lang;
    expect(cases.filter(relevant), category).toHaveLength(size / 2);
    expect(control.filter(relevant), category).toHaveLength(10);
  }
});

test('[FINCH-KNOW] stage order, units and direction matter even when the words look right', () => {
  const first = 'Etappe 1 · 2026-06-10 · 61,2 km · 510 m ↑ · 2 h 15 min';
  const second = 'Etappe 2 · 2026-06-11 · 105,3 km · 123 m ↑ · 3 h 40 min';
  const diff = '2 − 1 · +44,1 km · -387 m ↑ · +85 min';
  const gradeDe = (text: string) => grade('compare', 'de', { text, href: '', ms: 1, proposal: false }, fixture).verdict;
  expect(gradeDe([first, second, diff].join('\n'))).toBe('pass');
  expect(gradeDe(diff)).toBe('partial');
  expect(gradeDe([first, second, diff.replace('2 − 1', '1 − 2')].join('\n'))).toBe('wrong');
  expect(gradeDe(diff.replace('-387', '+387'))).toBe('wrong');
  expect(gradeDe(diff.replace('km', 'm'))).toBe('wrong');
});

test('[FINCH-UI] tell a targeted clarification and missing information apart from an irrelevant ride fact', () => {
  expect(score('flat', 'Is there an inner tube or is it tubeless?', '#/tools/care')).toBe('pass');
  expect(score('storm', 'I need a fresh forecast.')).toBe('wrong');
  expect(score('rain', 'I need a fresh forecast.')).toBe('pass');
  expect(score('rain', 'No rain window shown on the stage.')).toBe('wrong');
  expect(score('futureRain', 'Tomorrow · 105.3 km · 123 m ↑ · 08:30 · 220 min')).toBe('wrong');
  expect(score('futureRain', 'Tomorrow. I only have ride conditions for today.')).toBe('partial');
  expect(score('delay', '2026-06-11 · 08:30 → 09:30')).toBe('partial');
  expect(score('delay', '2026-06-11 · 08:30 → 09:30', '', true)).toBe('pass');
});

const fixture = { first: { km: 61.2, up: 510, minutes: 135 }, second: { km: 105.3, up: 123, minutes: 220 } };
const score = (goal: string, text: string, href = '', proposal = false) =>
  grade(goal, 'en', { text, href, proposal, ms: 14 }, fixture).verdict;

test('[FINCH-UI] check actual facts, direction, destination, omissions and unintended proposals', () => {
  expect(score('language', 'In You choose English or Deutsch under Language.', '#/you')).toBe('pass');
  expect(score('language', 'In You choose English or Deutsch under Language.', '#/trip')).toBe('wrong');
  expect(score('language', 'Language', '#/you')).toBe('partial');
  expect(score('language', 'Open your saved bikes', '#/you')).toBe('wrong');
  expect(score('date', 'Update weather to get a new forecast.', '#/trip')).toBe('wrong');
  expect(score('bagRule', 'Try fewer bags and check mounting.', '')).toBe('wrong');
  expect(score('futureRain', 'Plan · 61.2 km. I need a new forecast.')).toBe('wrong');
  expect(score('unknown', 'I cannot answer that.', '#/trip')).toBe('wrong');
  expect(score('language', 'In You choose English or Deutsch under Language.', '#/you', true)).toBe('wrong');
  expect(score('tomorrow', 'Tomorrow · 105.3 km · 123 m ↑ · 08:30 · 220 min')).toBe('pass');
  expect(score('tomorrow', 'Tomorrow · 1105.3 km · 123 m ↑ · 08:30 · 220 min')).toBe('wrong');
  expect(score('tomorrow', 'Today · 61.2 km · 510 m ↑')).toBe('wrong');
  expect(score('tomorrow', 'Tomorrow · 105.3 km · 999 m ↑ · 08:30 · 220 min')).toBe('wrong');
  expect(score('tomorrow', 'Tomorrow · 105.3 km · 123 m ↑ · 08:30 · 1220 min')).toBe('wrong');
  expect(score('tomorrow', 'Tomorrow · 105.3 km')).toBe('pass');
  expect(score('unknown', 'Do you mean the stage, rain, water or bags?')).toBe('fallback');
  expect(score('unknown', 'I do not know.')).toBe('pass');
  expect(score('unknown', 'I do not know. It costs 5 euros.')).toBe('wrong');
  expect(score('unknown', 'It costs 5 euros.')).toBe('wrong');
  expect(score('unknown', '')).toBe('wrong');
});

test('[FINCH-KNOW] all outcomes stay in the denominator, nearest-rank percentiles include misses', () => {
  const values = (['pass', 'wrong', 'fallback', 'partial'] as const).map((verdict, i) => ({ verdict, ms: [1, 200, 3, 5][i]! }));
  expect(summary(values)).toMatchObject({ n: 4, pass: 1, partial: 1, wrong: 1, fallback: 1, median: 3, p95: 200 });
});
