// Run from the repository root with Node 24. No server, personal profile,
// model download or cloud endpoint. Supply a local, pinned GGUF to opt in.
import { createHash } from 'node:crypto';
import { createReadStream } from 'node:fs';
import { readFile, stat } from 'node:fs/promises';
import { freemem } from 'node:os';
import { resolve } from 'node:path';

export const models = {
  Standard: '74a4da8c9fdbcd15bd1f6d01d621410d31c6fc00986f5eb687824e7b93d7a9db',
  Plus: '6a1a2eb6d15622bf3c96857206351ba97e1af16c30d7a74ee38970e434e9407e',
  Desktop: '7485fe6f11af29433bc51cab58009521f205840f5b4ae3a32fa7f92e8534fdf5',
};

const samples = [
  ['help-4', 'How do I replan stages?', 'Wie kann ich Etappen neu planen?'],
  ['help-36', 'Where is the bag planner?', 'Wo ist der Gepäckplaner?'],
  ['help-37', 'Where is the packing list?', 'Wo ist die Packliste?'],
  ['help-10', 'How can I import a GPX?', 'Wie lade ich eine GPX Datei?'],
  ['help-19', 'Where is the journal?', 'Wo finde ich das Tagebuch?'],
] as const;

export function settings(args: string[]) {
  let browser: 'chromium' | 'firefox' | 'webkit' = 'chromium';
  let weights: string | undefined;
  for (let i = 0; i < args.length; i += 2) {
    const value = args[i + 1];
    if (args[i] === '--browser' && (value === 'chromium' || value === 'firefox' || value === 'webkit')) browser = value;
    else if (args[i] === '--weights' && value && !/^(?:--|[a-z][\w+.-]+:|[/\\]{2})/i.test(value)) weights = value;
    else throw Error('Expected [--browser chromium|firefox|webkit] [--weights local-file]');
  }
  return { browser, weights };
}

export function timings(values: number[]) {
  const sorted = [...values].sort((a, b) => a - b);
  const n = sorted.length;
  const rank = (p: number) => sorted[Math.ceil(n * p) - 1]!;
  return n ? { n, medianMs: rank(.5), p95Ms: rank(.95) } : null;
}

async function identify(path: string) {
  const info = await stat(path);
  if (!info.isFile()) throw Error('Expected a local GGUF file');
  const hash = createHash('sha256');
  for await (const chunk of createReadStream(path)) hash.update(chunk);
  const digest = hash.digest('hex');
  const mode = Object.entries(models).find(([, sha]) => sha === digest)?.[0];
  if (!mode) throw Error('GGUF SHA-256 does not match a pinned candidate');
  return { mode, bytes: info.size, sha256: digest };
}

type App = typeof import('../src/core/finch/help.ts') & typeof import('../src/ui/finch/model.ts');
export async function compare(args: string[]) {
  const options = settings(args);
  const weights = options.weights ? await identify(options.weights) : null;
  const { build } = await import('esbuild');
  const { outputFiles } = await build({
    stdin: { contents: "export {appHelp} from './src/core/finch/help.ts'; export * from './src/ui/finch/model.ts';",
      resolveDir: process.cwd() },
    bundle: true, write: false, format: 'esm', target: 'es2022', logLevel: 'error',
  });
  const dir = 'node_modules/@wllama/wllama/esm/';
  const wasm = await readFile(dir + 'wasm/wllama.wasm');
  const integrity = createHash('sha256').update(wasm).digest('base64');
  if (integrity !== 'RHm7rQDh2ItDTIRjE86sPke0+5YQfmkVRueOo9mfYvU=') throw Error('WASM SHA-256 mismatch');
  const origin = 'http://127.0.0.1:4173';
  const moduleUrl = origin + '/vendor/wllama-4.1.0/index.js';
  const appUrl = origin + '/app.js';
  const runtime = await readFile(dir + 'index.min.js');
  const browsers = await import('@playwright/test');
  const browser = await browsers[options.browser].launch();
  try {
    const context = await browser.newContext({ serviceWorkers: 'block' });
    const blocked: string[] = [];
    await context.route('**/*', route => {
      const url = route.request().url();
      if (url === origin + '/') return route.fulfill({ contentType: 'text/html', body: '<input type="file">' });
      if (url === appUrl) return route.fulfill({ contentType: 'text/javascript', body: outputFiles[0]!.text });
      if (url === moduleUrl) return route.fulfill({ contentType: 'text/javascript', body: runtime });
      if (url === origin + '/engine') return route.fulfill({ contentType: 'application/wasm', body: wasm });
      blocked.push(url);
      return route.abort();
    });
    const page = await context.newPage();
    await page.goto(origin);
    // Firefox enforces offline mode even before request interception. Load
    // all package assets first, as the real offline installation would.
    const binary = await page.evaluateHandle(async ({ appUrl, moduleUrl }) => {
      await import(appUrl);
      if (!(await import(moduleUrl)).Wllama) throw Error('Missing local runtime');
      return (await fetch('/engine')).blob();
    }, { appUrl, moduleUrl });
    await context.setOffline(true);
    const preflight = await page.evaluate(async ({ appUrl, binary, samples }) => {
      const { appHelp, grounded, canRewrite }: App = await import(appUrl);
      if (navigator.onLine) throw Error('Failed to isolate local runtime');
      const code = await binary.arrayBuffer();
      const start = performance.now();
      await WebAssembly.compile(code);
      const compileMs = performance.now() - start;
      if (grounded('Delete the trip.', 'Do not delete the trip.', false) ||
          grounded('Öffne Tour.', 'Öffne „Tour“ und „Karte“.', true) ||
          !grounded('Open Trip then Map.', 'Open “Trip”, then “Map”.', false)) throw Error('Unsafe answer handling');
      const cases = samples.flatMap(([id, en, german]) => [en, german].map((question, i) => {
        const de = i === 1;
        const t = performance.now();
        const result = appHelp(question, de, '');
        const basicMs = performance.now() - t;
        if (result?.id !== id) throw Error('Unexpected public help match for ' + question);
        const reference = result.answer;
        return { question, de, reference, basicMs, eligible: canRewrite(reference) };
      }));
      return { compileMs, cases };
    }, { appUrl, binary, samples });
    const base = { browser: options.browser, version: browser.version(), weights, wasmBytes: wasm.length,
      basic: timings(preflight.cases.map(c => c.basicMs)), ...preflight, battery: null };
    if (blocked.length) throw Error('Unexpected browser requests');
    if (!options.weights) return { ...base, inference: null };
    await page.setInputFiles('input', resolve(options.weights));
    const freeBefore = freemem();
    let minFree = freeBefore;
    const sampler = setInterval(() => { minFree = Math.min(minFree, freemem()); }, 250);
    try {
      const result = await page.evaluate(async ({ cases, appUrl, binary }) => {
        const { engine, phrase }: App = await import(appUrl);
        const file = document.querySelector('input')!.files![0]!;
        const url = URL.createObjectURL(binary);
        const llm = await engine(url);
        try {
          const start = performance.now();
          await llm.loadModel([file], { n_ctx: 1024, n_threads: 1 });
          const loadMs = performance.now() - start;
          const rows = [];
          for (const { question, de, reference, eligible } of cases) {
            if (!eligible) continue;
            const t = performance.now();
            const answer = await phrase(llm, question, reference, de, AbortSignal.timeout(120_000));
            rows.push({ question, answer, ms: performance.now() - t });
          }
          return { loadMs, rows };
        } finally {
          URL.revokeObjectURL(url);
          await llm.exit();
        }
      }, { cases: base.cases, appUrl, binary });
      if (blocked.length) throw Error('Unexpected browser requests');
      return { ...base, inference: { ...result, freeBefore, minFree,
        warm: timings(result.rows.map(row => row.ms)), accepted: result.rows.filter(row => row.answer).length } };
    } finally { clearInterval(sampler); }
  } finally { await browser.close(); }
}

if (import.meta.main) console.log(JSON.stringify(await compare(process.argv.slice(2)), null, 2));
