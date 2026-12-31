import { execFileSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { runInNewContext } from 'node:vm';
import { build } from 'vite';
import { expect, test } from 'vitest';
import { wordKeys } from '../../../tools/word-keys.ts';

test('[PERF-JS-FIRST] shell wording is inert, bound to the entry and safe across dynamic screen imports', async () => {
  const root = mkdtempSync(join(tmpdir(), 'wf-shell-words-'));
  try {
    const books = join(root, 'src/core/wording');
    mkdirSync(books, { recursive: true });
    const text = '</script><img src=x onerror=alert(1)> & "1"';
    writeFileSync(join(books, 'en.ts'), `
export const W = {
  rideHere: ${JSON.stringify(text)},
  rideUnused: 'never render this',
  bikeHintTitle: 'Design your bike',
  rideWindow: (from: string, to: string) => \`From \${from} to \${to} km\`,
  rideReverse: (from: string, to: string) => \`Back from \${to} to \${from}\`,
  rideDetails: (name = 'home') => \`Around \${name}\`,
  rideDisplay: (n: number) => n + ' km',
  rideOther: 'While riding',
  rideFallback: 'by name',
};
`);
    writeFileSync(join(root, 'index.html'), '<html><head><meta charset="utf-8"><script type="module" src="/src/main.ts"></script></head><body></body></html>');
    writeFileSync(join(root, 'src/main.ts'), `
import { W } from './core/wording/en.ts';
const key = 'rideFallback';
globalThis.result = [W.rideHere, W.bikeHintTitle, W.rideDisplay(72), W[key]];
globalThis.result.push(W.rideWindow('10', '21'), W.rideReverse('10', '21'), W.rideDetails());
globalThis.nextScreen = () => import('./other.ts');
`);
    writeFileSync(join(root, 'src/other.ts'), "import { W } from './core/wording/en.ts'; export const label = W.rideOther;");
    const out = join(root, 'dist');
    await build({ root, configFile: false, logLevel: 'silent', plugins: [wordKeys(true)],
      build: { minify: false, modulePreload: false, rolldownOptions: { output: { entryFileNames: 'app.js' } } } });
    const html = readFileSync(join(out, 'index.html'), 'utf8');
    const script = readFileSync(join(out, 'app.js'), 'utf8');
    const match = /<script type="application\/json" id="([^"]+)">([^<]+)<\/script>/.exec(html);
    expect(match).toBeTruthy();
    expect(html.indexOf('<meta charset')).toBeLessThan(html.indexOf('<script type="application/json"'));
    expect(JSON.parse(match![2]!)).toEqual([text, ['From ', ' to ', ' km'], 'While riding']);
    expect(html + script).not.toContain('never render this');
    expect(html).not.toContain('<img');
    expect(script).not.toContain('onerror');
    expect(script).toContain('Design your bike');
    expect(script).toContain(match![1]!);
    // Run the two real ES modules together, outside the test worker's global scope.
    const stdout = execFileSync(process.execPath, ['--input-type=module', '-e', `
      globalThis.document = {
        createElement: () => ({}), // Vite's feature detection for module preloads
        getElementById: id => id === ${JSON.stringify(match![1])} ? { textContent: ${JSON.stringify(match![2])} } : null,
      };
      await import('./app.js');
      console.log(JSON.stringify([...globalThis.result, (await globalThis.nextScreen()).label]));
    `], { cwd: out, encoding: 'utf8' });
    expect(JSON.parse(stdout)).toEqual([text, 'Design your bike', '72 km', 'by name',
      'From 10 to 21 km', 'Back from 21 to 10', 'Around home', 'While riding']);
  } finally { rmSync(root, { recursive: true, force: true }); }
});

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
