import { expect, test } from 'vitest';
import { screenWords } from '../../../tools/screen-words.ts';
import { PATTERN_LIST } from '../../../src/core/bike/paint.ts';
import { createHash } from 'node:crypto';
import { runInNewContext } from 'node:vm';
import { readFileSync } from 'node:fs';

function compile(code: string, file = '/src/core/finch/talk.ts') {
  const built: { source: string; fileName: string }[] = [];
  const ctx = { emitFile: (item: typeof built[number]) => built.push(item) };
  const plugin = screenWords() as unknown as {
    transform: (code: string, id: string) => string | undefined;
    renderChunk: (code: string, chunk: { name: string }) => string | undefined;
  };
  const transformed = plugin.transform(code, file) ?? code;
  const output = plugin.renderChunk.call(ctx, transformed, { name: 'panel' }) ?? transformed;
  return { built, output };
}

test('[PERF-JS-LAZY] Bike passport setup uses the same offline bilingual catalogue as the records', () => {
  const file = 'src/tools/care/passport.tsx';
  const { built, output } = compile(readFileSync(file, 'utf8'), '/' + file);
  expect(built).toHaveLength(1);
  expect(built[0]!.source).toContain('break-after:avoid');
  expect(output).not.toContain('break-after:avoid');
  for (const label of ['Your bike passport', 'Pässe ohne Fahrradprofil', 'Keep your frame number', 'Sichere Rahmennummer']) {
    expect(built[0]!.source.includes(label), label).toBe(true);
    expect(output.includes(label), label).toBe(false);
  }
});

test('[PERF-JS-LAZY] trip review and replanning translations stay in their offline screen catalogue', () => {
  for (const [view, label] of [['review', 'Review gear after this trip'], ['replan', 'Load Finch preview']] as const) {
    const file = 'src/ui/trip/' + view + '.tsx';
    const { built, output } = compile(readFileSync(file, 'utf8'), '/' + file);
    expect(built).toHaveLength(1);
    expect(built[0]!.source).toContain(label);
    expect(output).not.toContain(label);
  }
});

test('[AH-CALL-CONFIRM] the day brief has no delayed catalogue request while the rider opens Share progress', () => {
  const file = 'src/ui/ahead/day-brief.tsx';
  const source = readFileSync(file, 'utf8');
  expect(compile(source, '/' + file).built).toEqual([]);
});

test('[PERF-JS-LAZY] static language patterns use their own integrity-checked screen data and keep flags and escaping', async () => {
  const code = String.raw`const words = 'today tomorrow this evening';
    const match = input => [/\b(morgen|tomorrow|nächster tag|a\/b)\b/iu.test(input),
      /^when (can|will) i (get there|leave)[?]$/.test(input), words];`;
  const { output, built } = compile(code);
  expect(built).toHaveLength(1);
  const { source, fileName } = built[0]!;
  expect(source).toContain('nächster tag');
  expect(output).not.toContain('nächster tag');
  expect(output).not.toContain('__screenPattern');
  expect(output).toContain(fileName);
  expect(output).toContain('sha256-' + createHash('sha256').update(source).digest('base64'));
  const original = runInNewContext(code + '\nmatch');
  const actual = await runInNewContext('(async()=>{' + output.slice(output.indexOf(';\n') + 1) + '\nreturn match})()',
    { __read: async () => JSON.parse(source) });
  for (const q of ['Morgen', 'tomorrow', 'NÄCHSTER TAG', 'Morgens', 'a/b', 'a-b', 'When can i leave?', 'when will i get there?']) {
    expect(actual(q)).toEqual(original(q));
    expect(actual(q)).toEqual(original(q));
  }
});

test('[PERF-JS-LAZY] selectors, short and stateful expressions stay local and unrelated modules are unchanged', () => {
  const code = String.raw`const matches = () => [/today/i, /tomorrow|today|another morning/gi,
    /tomorrow|today|another morning/y, new RegExp(userInput), /[A-Z]+/];`;
  const { output, built } = compile(code);
  expect(output).toBe(code);
  expect(built).toEqual([]);
  const other = 'const check = /the same pattern also outside the vocabulary/i;';
  expect(compile(other, '/src/ui/ahead/ahead.tsx').output).toBe(other);
});

test('[PERF-JS-LAZY] drawing dimensions remain numbers in the offline catalogue and computed values are refused', () => {
  const file = '/src/core/parts/view.ts';
  const { built, output } = compile("const TYPICAL = { road: { rim: 622, mm: 28, bars: 'drop' } };", file);
  expect(built).toHaveLength(1);
  expect(JSON.parse(JSON.parse(built[0]!.source)[0])).toEqual({ road: { rim: 622, mm: 28, bars: 'drop' } });
  expect(output).not.toContain('622');
  expect(() => compile('const TYPICAL = { road: { rim: getRim() } };', file)).toThrow();
});

test('[BK-PAINT-LAZY] every pattern keeps its name with the renderer while the descriptions use the offline catalogue', () => {
  const file = 'src/core/wording/en-paint.ts';
  const { output, built } = compile(readFileSync(file, 'utf8'), '/' + file);
  expect(built).toHaveLength(1);
  // Consecutive labels can occupy a single dictionary entry in the catalogue.
  const entries: string[] = JSON.parse(built[0]!.source);
  const labels = entries.flatMap(line => line.startsWith('{') ? Object.values(JSON.parse(line)) : [line]);
  for (const { name, note } of PATTERN_LIST) {
    expect(output).toContain("'" + name + "'");
    expect(output).not.toContain(note);
    expect(labels).toContain(note);
  }
});

test('[PERF-JS-LAZY] private wording for tools shares its existing offline screen asset', () => {
  for (const [page, text] of [
    ['finder', 'Wide tyres smooth the bumps.'],
    ['care', 'brakes-lever-test'],
    ['trip-summary', 'leave by %1'],
    ['works', 'You pull the brake lever.'],
  ] as const) {
    const file = 'src/core/wording/en-' + page + '.ts';
    const { output, built } = compile(readFileSync(file, 'utf8'), '/' + file);
    expect(built, page).toHaveLength(1);
    expect(output.includes(text), text).toBe(false);
    expect(built[0]!.source.includes(text), text).toBe(true);
    expect(output).toContain(built[0]!.fileName);
    if (page === 'trip-summary') {
      expect(JSON.parse(built[0]!.source)).toContain('Climbing is unknown, so the days are split by distance.');
    }
    if (page === 'care') {
      expect(output).toContain('Test both brakes');
      expect(output).toContain('Rinse the bike and dry it');
      expect(output).toContain('Lube the chain, after every wash');
      expect(output).toContain('brakes are critical; a mistake can cause a crash');
    }
  }
});
