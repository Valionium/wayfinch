import { readFileSync } from 'node:fs';
import { runInNewContext } from 'node:vm';
import { expect, test } from 'vitest';
import { packCalendar, appDiagnostics, packHours, hoursForApp } from '../../../tools/holiday-asset.ts';
import OpeningHours from 'opening_hours';
import { getTimes } from 'suncalc';

test('[PERF-JS-LAZY] the offline parser preserves normalised rules and intervals for route stops', () => {
  const source = readFileSync(new URL('../../../node_modules/opening_hours/build/opening_hours.esm.mjs', import.meta.url), 'utf8');
  let dictionary = '';
  const packed = packHours(hoursForApp(source), rows => { dictionary = rows; return '/dictionary'; });
  expect(packed).not.toContain('this.isEqualTo =');
  // The token vocabulary and tag presets share the same offline request.
  for (const word of ['collection_times', 'specified as automatic', 'calcday']) expect(dictionary).toContain(word);
  expect(packed).not.toContain('specified as automatic');
  const layers = (s: string) => JSON.parse(runInNewContext(s.replace(/^import .*$/m, '').replace(/export \{ (\w+) as default \};/,
    '$1.spellings?.fill(dictionary); JSON.stringify([resolver_layers.canonical,resolver_layers.universal])'),
    { getTimes, Date, dictionary }) as string);
  expect(layers(packed)).toEqual(layers(source));
  expect(packed).not.toContain('monday: "Mo"');
  const Offline = runInNewContext(packed.replace(/^import .*$/m, '').replace(/export \{ (\w+) as default \};/,
    '$1.spellings.fill(dictionary); $1'), { getTimes, Date, dictionary }) as typeof OpeningHours;
  for (const value of ['yes', 'no', 'automatic', 'limited']) {
    const formatted = (Ctor: typeof OpeningHours) => new Ctor(value, null,
      { tag_key: 'lit', map_value: true, mode: undefined, warnings_severity: undefined, locale: undefined }).prettifyValue();
    expect(formatted(Offline)).toBe(formatted(OpeningHours));
  }
  for (const tag of ['24/7', 'PH off', 'Sa-Su sunrise-sunset', 'unknown', 'Mo-Fr 8-18', 'Mo 22:00-01:00', 'Mo 08:00+', 'Di 13:15-16:30', 'Mo-Fr 09.00-17.00; PH off', 'Mo garbage', 'invalid']) {
    function check(Parser: typeof OpeningHours) {
      try {
        const o = new Parser(tag, { lat: 49, lon: 8, address: { country_code: 'de', state: 'Bayern' } });
        const d = new Date('2026-06-08T11:00:00Z');
        const rules = [0, 1, 2].map(rule_index => o.prettifyValue({ rule_index }));
        return JSON.stringify([o.getState(d), o.getUnknown(d), o.getMatchingRule(d), o.getOpenIntervals(d, new Date('2026-06-16T12:00Z')), o.prettifyValue(), rules]);
      } catch { return null; }
    }
    expect(check(Offline), tag).toEqual(check(OpeningHours));
    if (tag === '24/7' || tag === 'Mo-Fr 8-18') expect(check(Offline)).toBeTruthy();
  }
});

test('[PERF-JS-LAZY] only trim unused parser message translations, leaving both app languages and every input spelling intact', () => {
  const source = readFileSync(new URL('../../../node_modules/opening_hours/build/opening_hours.esm.mjs', import.meta.url), 'utf8');
  const messages = (s: string) => JSON.parse(runInNewContext(
    s.slice(s.indexOf('var data ='), s.indexOf('function interpolate(')) + '\nJSON.stringify(data)') as string) as Record<string, unknown>;
  const result = appDiagnostics(source);
  const { en, de } = messages(source);
  expect(messages(result)).toEqual({ en, de });
  expect(result.slice(0, result.indexOf('var data ='))).toBe(source.slice(0, source.indexOf('var data =')));
  expect(result.slice(result.indexOf('function interpolate('))).toBe(source.slice(source.indexOf('function interpolate(')));
});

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

test('[PERF-JS-LAZY] compact date ranges also round-trip across New Year without confusing offsets or longer lists', () => {
  const rows = [[12, 24, 1, 5], [2, 29, 2, 29], [8, 1, 12, 31], [12, 31, 1, 1, 4, 1, 4, 7], -2];
  const source = `const de = ${JSON.stringify(rows)};
    var holiday_definitions = {de};
    var crossLocale = { day: [{lang:'en', meaning:'Mo', type:'weekday'}] };
    var regionLangs = {};`;
  const packed = packCalendar(source);
  expect(runInNewContext(packed + '\nJSON.stringify(de)')).toBe(JSON.stringify(rows));
  expect(packed).not.toContain('[12,24,1,5]');
  // A short closure in December should cost just as little as one in January.
  const short = (month: number) => packCalendar(source.replace(JSON.stringify(rows), JSON.stringify([[month, 24, month, 25]])));
  expect(short(12).length).toBe(short(1).length);
  expect(() => packCalendar(source.replace(',-2]', ',-32000]'))).toThrow(/Reserved/);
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

test('[PERF-JS-LAZY] the offline dictionary restores every spelling and reading from its own data file', () => {
  const source = readFileSync(new URL('../../../node_modules/opening_hours/build/opening_hours.esm.mjs', import.meta.url), 'utf8');
  let dictionary = '';
  const split = packCalendar(source, (rows) => { dictionary = rows; return '/dictionary'; });
  const read = (s: string) => JSON.parse(runInNewContext(
    s.slice(s.indexOf('const '), s.indexOf('var data$1 =')) +
    s.slice(s.indexOf('var crossLocale ='), s.indexOf('var regionLangs =')) +
    '\nindex.spellings?.fill(dictionary); JSON.stringify([crossLocale, holiday_definitions])', { dictionary, index: {} }) as string) as unknown;
  expect(dictionary).not.toBe('');
  expect(split).toContain('/dictionary');
  expect(split).not.toContain(dictionary);
  expect(dictionary).toContain('Weihnachten');
  expect(read(split)).toEqual(read(source));
});

test('[PERF-JS-LAZY] the production dictionary restores both message tables and every calendar in place', () => {
  const source = readFileSync(new URL('../../../node_modules/opening_hours/build/opening_hours.esm.mjs', import.meta.url), 'utf8');
  let dictionary = '';
  const split = packHours(source, (rows) => { dictionary = rows; return '/dictionary'; });
  const read = (s: string) => JSON.parse(runInNewContext(
    s.slice(s.indexOf('const '), s.indexOf('function interpolate(')) +
    s.slice(s.indexOf('var crossLocale ='), s.indexOf('var resolver_layers =')) +
    '\nindex.spellings?.fill(dictionary); JSON.stringify([data.en, data.de, holiday_definitions, crossLocale, regionLangs, data$1])',
    { dictionary, index: {} }) as string) as unknown;
  expect(read(split)).toEqual(read(source));
  expect(dictionary).toContain('assuming ok for ko');
  expect(split).not.toContain('assuming ok for ko');
  expect(split.length).toBeLessThan(packCalendar(appDiagnostics(source), () => '/dictionary').length);
});
