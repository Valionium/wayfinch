import { expect, test } from 'vitest';
import { phrases } from '../../../tools/trip-words.ts';

test('[PERF-JS-LAZY] only text literals of direct translations enter the planning catalog. Keep numbers, interpolation and markup', () => {
  const code = `const title = 'Unrelated title';
    // say('an ignored comment')
    const a = <p data-label="Unrelated label">{say(ok ? 'Breakfast %1' : 'Lunch %1 people', 5)}</p>;
    other.say('A different object'); say(variable); say("Plain words here", "Keep this argument");`;
  const found = phrases('test.tsx', code);
  expect(found.map(v => v.text)).toEqual(['Plain words here', 'Lunch %1 people', 'Breakfast %1']);
  for (const use of found) expect(code.slice(use.start + 1, use.end - 1)).toBe(use.text);
});
