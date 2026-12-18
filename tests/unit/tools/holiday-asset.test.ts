import { readFileSync } from 'node:fs';
import { runInNewContext } from 'node:vm';
import { expect, test } from 'vitest';
import { packCalendar } from '../../../tools/holiday-asset.ts';

test('[PERF-JS-LAZY] the smaller calendar restores all holiday definitions byte for byte', () => {
  const source = readFileSync(new URL('../../../node_modules/opening_hours/build/opening_hours.esm.mjs', import.meta.url), 'utf8');
  // Evaluate only the pinned package's calendar declarations, never a rider's input.
  const table = (s: string) => {
    const declarations = s.slice(s.indexOf('const '), s.indexOf('var data$1 ='));
    return runInNewContext(declarations + '\nJSON.stringify(holiday_definitions)') as string;
  };
  const expected = table(source);
  const actual = table(packCalendar(source));
  expect(Object.keys(JSON.parse(expected))).toContain('de');
  expect(actual).toBe(expected);
});

test('[PERF-JS-LAZY] compact weekday and month spellings preserve every token and its ordered interpretations', () => {
  const source = readFileSync(new URL('../../../node_modules/opening_hours/build/opening_hours.esm.mjs', import.meta.url), 'utf8');
  const tokens = (s: string) => {
    const data = s.slice(s.indexOf('var crossLocale ='), s.indexOf('var regionLangs ='));
    return { data, table: JSON.parse(runInNewContext(data + '\nJSON.stringify(crossLocale)') as string) };
  };
  const before = tokens(source);
  const after = tokens(packCalendar(source));
  expect(after.table).toEqual(before.table);
  expect(after.data.length).toBeLessThan(before.data.length);
});
