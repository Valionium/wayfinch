import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { runInNewContext } from 'node:vm';
import { build } from 'vite';
import { expect, test } from 'vitest';
import { wordKeys } from '../../../tools/word-keys.ts';

test('[PERF-JS-FIRST] direct labels can be removed separately without changing shared or dynamic wording', async () => {
  const root = mkdtempSync(join(tmpdir(), 'wf-words-'));
  try {
    const books = join(root, 'src/core/wording');
    mkdirSync(books, { recursive: true });
    writeFileSync(join(books, 'en.ts'), `
const unit = 'km';
export const W = {
  rideHere: 'here',
  rideOther: 'only used by the other screen',
  rideDistance: (n: number) => n + ' ' + unit,
  rideShared: 'dynamic',
  rideAlso: 'translated',
  rideAnother: 'duplicate name',
};
export const sentence = () => W.rideHere;
`);
    writeFileSync(join(books, 'en-stop.ts'), `
export const ST = {
  rideAnother: 'same key on a different screen',
};
`);
    const main = join(root, 'src/main.ts');
    writeFileSync(main, `
import { W, sentence } from './core/wording/en.ts';
import { ST } from './core/wording/en-stop.ts';
const key = 'rideShared';
const get = (words: typeof W) => words.rideAlso;
globalThis.result = [sentence(), W.rideDistance(12), W[key], get(W), W.rideAnother, ST.rideAnother];
`);
    await build({ root, configFile: false, logLevel: 'silent', plugins: [wordKeys()],
      build: { minify: false, rolldownOptions: { input: main, output: { entryFileNames: 'app.js' } } } });
    const output = readFileSync(join(root, 'dist/app.js'), 'utf8');
    expect(runInNewContext(output + '\nresult')).toEqual(['here', '12 km', 'dynamic', 'translated', 'duplicate name', 'same key on a different screen']);
    expect(output).not.toContain('only used by the other screen');
  } finally { rmSync(root, { recursive: true, force: true }); }
});
