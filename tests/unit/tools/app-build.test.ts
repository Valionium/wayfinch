import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { existsSync, mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, relative, sep } from 'node:path';
import { fileURLToPath } from 'node:url';
import { afterAll, beforeAll, describe, expect, onTestFinished, test, vi } from 'vitest';
import { parseAst, type Plugin } from 'vite';
import { layouts } from '../../../src/ui/element.ts';
import { STEP_PARTS } from '../../../src/core/parts/links.ts';
import { EDGES } from '../../../src/core/parts/learn.ts';
import { WORK_STEPS } from '../../../src/core/parts/works.ts';
import { STEP_PICTURES } from '../../../src/core/care/pictures.ts';
import { GUIDE } from '../../../src/core/parts/guide.ts';
import { ROAD_CARD_INDEX, CARRY } from '../../../src/core/wording/en-care.ts';
import { buildDist, runVite } from '../../../tools/build.mjs';
import { gzipBytes, measure, sizeReport } from '../../../tools/size-budget.mjs';

const REPO = fileURLToPath(new URL('../../../', import.meta.url));
const sha256 = (b: Buffer | string) => createHash('sha256').update(b).digest('hex');
const tmpRoot = mkdtempSync(join(tmpdir(), 'wf-app-build-'));
afterAll(() => rmSync(tmpRoot, { recursive: true, force: true }));

// Keep only the shared build for the suite. Deleting all full builds in
// one final hook can exhaust its time limit on Windows.
function testBuildDir(name: string) {
  const dir = join(tmpRoot, name);
  onTestFinished(() => rmSync(dir, { recursive: true, force: true }));
  return dir;
}

const files = (dir: string): string[] =>
  readdirSync(dir, { withFileTypes: true, recursive: true })
    .filter((e) => e.isFile())
    .map((e) => relative(dir, join(e.parentPath, e.name)).split(sep).join('/'))
    .sort();
const text = (dir: string, f: string) => readFileSync(join(dir, f), 'utf8');
const buildJson = (dir: string) => JSON.parse(text(dir, 'build.json')) as { files: Record<string, string> };

// What the headers file said before the app existed (sub-project 4, group 2). The off build must keep saying exactly this.
const OFF_HEADERS = [
  '/offline-worker.js\n  Cache-Control: no-cache\n',
  '/\n  Cache-Control: no-cache\n',
  '/build.json\n  Cache-Control: no-cache\n',
  '/assets/*\n  Cache-Control: public, max-age=31536000, immutable\n',
  '/vendor/leaflet-1.9.4/*\n  Cache-Control: public, max-age=31536000, immutable\n',
  '/*\n  Referrer-Policy: strict-origin-when-cross-origin\n',
].join('');

test('[APP-SWITCH-OFF] with the switch off no Vite step runs, and the build is what it was before the app: the page, the worker, the headers, build.json', async () => {
  const vite = vi.fn(() => Promise.resolve());
  const out = testBuildDir('off');
  await buildDist({ out, launch: false, vite });
  expect(vite).not.toHaveBeenCalled();
  expect(files(out)).toEqual(['_headers', 'build.json', 'index.html', 'offline-worker.js']);
  // nothing of public/ beyond the page itself: no manifest, no icons, no fonts
  expect(existsSync(join(out, 'manifest.webmanifest'))).toBe(false);
  expect(existsSync(join(out, 'icons'))).toBe(false);
  const page = readFileSync(join(REPO, 'releases', 'load-check-root.html')); // the frozen copy at / (sub-project 6, Task 1)
  expect(sha256(readFileSync(join(out, 'index.html')))).toBe(sha256(page));
  expect(text(out, '_headers')).toBe(OFF_HEADERS);
  // the precache list holds the page alone, so the build id depends on the page and nothing the app adds
  const list = buildJson(out).files;
  expect(Object.keys(list).sort()).toEqual(['/', '/offline-worker.js']);
  expect(list['/']).toBe(sha256(page));
  const buildId = sha256(JSON.stringify({ '/': sha256(page) })).slice(0, 12);
  expect(text(out, 'offline-worker.js')).toContain(buildId);
}, 60_000);

test('[APP-SWITCH-ON] the default build (no switch given) reads build.config.json, which says on since the launch (owner, 7 Nov 2026)', async () => {
  const config = JSON.parse(readFileSync(join(REPO, 'build.config.json'), 'utf8')) as { launch: boolean };
  expect(config.launch).toBe(true);
  const vite = vi.fn(async (dir: string) => { writeFileSync(join(dir, 'index.html'), '<!doctype html><div id="app"></div>'); });
  const out = testBuildDir('default');
  await buildDist({ out, vite });
  expect(vite).toHaveBeenCalledTimes(1);
  expect(files(out)).toContain('manifest.webmanifest');
}, 60_000);

let on = '';
beforeAll(async () => {
  on = join(tmpRoot, 'on');
  await buildDist({ out: on, launch: true });
}, 120_000);

test('[APP-SWITCH-ON] compact offline translations retain every German value', () => {
  const path = 'locales/de-gpx.json';
  const original = text(join(REPO, 'public'), path);
  expect(JSON.parse(text(on, path))).toEqual(JSON.parse(original));
  expect(text(on, path).length).toBeLessThan(original.length);
});

test('[FINCH-KNOW] the reference checks the exact translation file shipped by this release before resolving indices', () => {
  const asset = 'locales/de-gpx.json';
  const expected = 'sha256-' + createHash('sha256').update(text(on, asset)).digest('base64');
  const references = files(on).filter(f => f.startsWith('assets/') && f.endsWith('.js') && text(on, f).includes(expected));
  expect(references).toHaveLength(1);
  expect(measure(on).firstFiles).not.toContain(references[0]);
  expect(text(on, references[0]!)).toContain('integrity');
  expect(text(on, references[0]!)).toContain('/' + asset);
  expect(text(on, 'offline-worker.js')).toContain('/' + asset);
});

test('[PREP-TRANSACTION] the offline writer is a single cached, window-independent module shared with the page', () => {
  const writers = files(on).filter(f => /^assets\/offline-store-[\w-]+\.js$/.test(f));
  expect(writers).toHaveLength(1);
  const writer = text(on, writers[0]!);
  expect(writer).toContain('import.meta.url');
  expect(writer).toContain('createObjectStore');
  expect(writer).not.toMatch(/\bimport\s*(?:\(|\{|\*|["'])|\bfrom\s*["']\.\//);
  expect(text(on, 'offline-worker.js')).toContain('/' + writers[0]);
});

test('[APP-SWITCH-ON] standalone scripts and styles ship compactly with the offline worker', () => {
  for (const path of ['legal/theme.js', 'tools/bags/de-ui.js', 'tools/bags/gear.css',
    'tools/feedback/feedback.css', 'tools/feedback/feedback.js']) {
    const source = readFileSync(join(REPO, 'public', path));
    const built = readFileSync(join(on, path));
    expect(built.length, path).toBeLessThan(source.length);
    expect(gzipBytes(built), path).toBeLessThan(gzipBytes(source));
    expect(text(on, 'offline-worker.js')).toContain('/' + path);
  }
  expect(text(on, 'tools/bags/de-ui.js')).toContain('Ausrüstung wird geöffnet…');
});

test('[PERF-JS-LAZY] a single stylesheet and native imports need no runtime preload walker', () => {
  const html = text(on, 'index.html');
  expect(html.match(/<link [^>]*rel="stylesheet"/g)).toHaveLength(1);
  expect(html).not.toContain('rel="modulepreload"');
  const scripts = files(on).filter(f => /^assets\/.+\.js$/.test(f)).map(f => text(on, f)).join('\n');
  expect(scripts.includes('Unable to preload CSS')).toBe(false);
  expect(scripts.includes('__VITE_PRELOAD__')).toBe(false);
  expect(scripts.includes('import("./')).toBe(true);
});

test('[PERF-JS-LAZY] report counts each precached URL once and separates the shell, lazy features and offline assets', () => {
  const report = sizeReport(on);
  const precached = Object.keys(buildJson(on).files).filter(path => !['/offline-worker.js', '/.well-known/assetlinks.json'].includes(path));
  expect(report.files.map(f => f.url).sort()).toEqual(precached.sort());
  const raw = precached.map(path => readFileSync(join(on, path, path.endsWith('/') ? 'index.html' : '')));
  expect(report.offline.bytes).toBe(raw.reduce((sum, b) => sum + b.length, 0));
  expect(report.offline.gzip).toBe(raw.reduce((sum, b) => sum + gzipBytes(b), 0));
  expect(Object.values(report.groups).reduce((sum, row) => sum + row.gzip, 0)).toBe(report.offline.gzip);
  const figures = measure(on);
  expect(report.groups.first.gzip).toBe(figures.firstJsGzip);
  expect(report.groups.lazy.gzip).toBe(figures.lazyJsGzip);
  expect(report.files.filter(f => f.group === 'first').map(f => f.url)).toEqual(figures.firstFiles.map(f => '/' + f));
  expect(report.files.find(f => f.url === '/tools/bags/')?.group).toBe('planner');
  expect(report.files.find(f => f.url === '/locales/de-gpx.json')?.group).toBe('data');
  expect(report.files.find(f => f.url.endsWith('/leaflet.js'))?.group).toBe('vendor');
  expect(report.files.some(f => f.group === 'lazy' && f.url.startsWith('/assets/panel-'))).toBe(true);
  expect(report.headroom.lazy).toBe(260_000 - figures.lazyJsGzip);
  expect(report.headroom.first).toBe(150_000 - figures.firstJsGzip);
  expect(report.worker.bytes).toBe(readFileSync(join(on, 'offline-worker.js')).length);
  expect(report.headroom.tripPrep).toBe(141_425 - figures.firstJsGzip);
  expect(report.headroom.finder).toBe(140_706 - gzipBytes(Buffer.from(figures.firstFiles
    .map(f => text(on, f).replace(/-[A-Za-z0-9_-]{8}\.(js|css)/g, '-xxxxxxxx.$1')).join('\n'))));
  const panel = report.features.find(f => f.entry.startsWith('/assets/panel-'))!;
  expect(panel.scripts.some(url => url.includes('/catalogue-'))).toBe(true);
  expect(panel.scripts.some(url => /\/(trip-route|tour-sharing|tour-supplies|help)-/.test(url))).toBe(false);
  expect(panel.gzip).toBe(panel.scripts.reduce((sum, url) => sum + gzipBytes(readFileSync(join(on, url))), 0));
});

test('[PERF-JS-FIRST] nested startup layouts are embedded once and pinned without adding a startup fetch', () => {
  const html = text(on, 'index.html');
  const matches = [...html.matchAll(/<script [^>]*id="(wf-frames-[a-f0-9]+)"[^>]*>([^<]+)<\/script>/g)];
  expect(matches).toHaveLength(1);
  const [tag, id, data] = matches[0]!;
  expect(tag).toContain('type="application/json"');
  expect(id).toBe('wf-frames-' + sha256(data!).slice(0, 16));
  const rows = JSON.parse(data!) as string[];
  expect(rows.some(row => row.includes('|'))).toBe(true);
  expect(new Set(rows).size).toBe(rows.length);
  const startup = measure(on).firstFiles.map(file => text(on, file)).join('\n');
  expect(startup).toContain(id);
  expect(startup).not.toContain('__initialFrame');
});

test('[PERF-JS-FIRST] the inline layout catalogue is inert and pinned by the startup script', () => {
  const data = JSON.stringify(layouts).replaceAll('<', '\\u003c');
  const id = 'wf-layouts-' + createHash('sha256').update(data).digest('hex').slice(0, 16);
  const html = text(on, 'index.html');
  const tag = html.split('<script').find(part => part.includes(id))!;
  expect(tag.split('>')[0]).toContain('type="application/json"');
  expect(tag.slice(tag.indexOf('>') + 1, tag.indexOf('</script>'))).toBe(data);
  expect(measure(on).firstFiles.some(file => text(on, file).includes(id))).toBe(true);
});

test('[PERF-JS-FIRST] follow minified imports and re-exports exactly once, excluding dynamic imports and quoted examples', () => {
  const dir = mkdtempSync(join(tmpRoot, 'imports-'));
  const scripts = {
    'index.html': '<script type="module" src="/main.js"></script>',
    'main.js': 'import{x}from"./common.js";export{y}from"./extra.js";const s=\' import "./not-real.js"\';import("./later.js")',
    'common.js': 'import "./main.js";export const x=1',
    'extra.js': 'export{x as y}from"./common.js"',
    'later.js': 'export const page = true',
  };
  for (const [file, contents] of Object.entries(scripts)) writeFileSync(join(dir, file), contents);
  expect(measure(dir).firstFiles).toEqual(['common.js', 'extra.js', 'main.js']);
  expect(measure(dir).lazyJsGzip).toBe(gzipBytes(Buffer.from(scripts['later.js'])));
  // Vite output can be measured before the offline worker and manifest exist.
  const cli = join(REPO, 'tools', 'size-budget.mjs');
  expect(JSON.parse(execFileSync(process.execPath, [cli, dir, '--json'], { encoding: 'utf8' }))).toEqual(measure(dir));
});

test('[PERF-JS-LAZY] Finch compares rides without loading trip editors and general details avoid the packing editors', () => {
  const { features } = sizeReport(on);
  const hints = features.find(f => text(on, f.entry).includes('Finch · Ride hints on'));
  expect(hints || measure(on).firstFiles.some(f => text(on, f).includes('Finch · Ride hints on'))).toBeTruthy();
  expect(hints?.scripts.filter(path => path.includes('/trip-route-')) ?? []).toEqual([]);
  for (const [name, excluded] of [
    ['advice', /\/(trip-route|tools|tour-records|tour-sharing|tour-supplies|paint)-/],
    ['details', /\/(tour-sharing|tour-supplies|paint)-/],
  ] as const) {
    const feature = features.find(f => f.entry.startsWith('/assets/' + name + '-'));
    expect(feature, name).toBeDefined();
    expect(feature!.scripts.filter(url => excluded.test(url)), name).toEqual([]);
    expect(text(on, 'offline-worker.js')).toContain(feature!.entry);
  }
});

test('[PERF-JS-LAZY] opening Bike care or the bike drawing does not import Trip or journal editors for a photo', () => {
  const { features } = sizeReport(on);
  const care = features.find(f => text(on, f.entry).includes('care-filters'));
  const bike = features.find(f => f.entry.startsWith('/assets/bike-view-'));
  expect(care).toBeDefined();
  expect(bike).toBeDefined();
  for (const feature of [care!, bike!]) {
    expect(feature.scripts.filter(url => /\/(trip-route|tour-records|tour-sharing|tour-supplies|small-photo)-/.test(url))).toEqual([]);
  }
});

test('[PERF-JS-LAZY] every catalogue with form layouts is pinned to the consuming module, with no layout request on startup', () => {
  const { firstFiles } = measure(on);
  const assets = files(on).filter(f => f.startsWith('assets/'));
  const modules = assets.filter(f => f.endsWith('.js'));
  const layouts = assets.filter(f => /^assets\/screen-.*\.json$/.test(f) &&
    (JSON.parse(text(on, f)) as string[]).some(row => /^(input|button|textarea|select) .*(onInput|onClick|onChange)/.test(row)));
  expect(layouts.length).toBeGreaterThan(1);
  for (const file of layouts) {
    const expected = 'sha256-' + createHash('sha256').update(readFileSync(join(on, file))).digest('base64');
    const users = modules.filter(f => text(on, f).includes('/' + file));
    expect(users.length).toBeGreaterThan(0);
    for (const user of users) {
      expect(firstFiles).not.toContain(user);
      expect(text(on, user)).toContain(expected);
    }
    expect(text(on, 'offline-worker.js')).toContain('/' + file);
  }
  const reader = modules.find(f => text(on, f).includes('Screen text unavailable'))!;
  expect(text(on, reader)).toContain('fetch(url,{integrity})');
});

test('[PERF-JS-LAZY] the journal and pace forms reuse the existing offline catalogue for ride records', () => {
  const bundle = files(on).find(f => /^assets\/tour-records-.*\.js$/.test(f))!;
  const script = text(on, bundle);
  const sheets = files(on).filter(f => /^assets\/screen-.*\.json$/.test(f) && script.includes('/' + f));
  expect(sheets).toHaveLength(1);
  const content = text(on, sheets[0]!);
  for (const name of ['journal-photos', 'pace-load']) {
    expect(content.includes(name), name).toBe(true);
    expect(script.includes(name), name).toBe(false);
  }
});

test('[PERF-JS-LAZY] nested form layouts use the same pinned catalogue and do not load at startup', () => {
  const { firstFiles } = measure(on);
  const assets = files(on).filter(f => f.startsWith('assets/'));
  const sheets = assets.filter(f => /^assets\/screen-.*\.json$/.test(f) &&
    (JSON.parse(text(on, f)) as string[]).some(row => /^[a-z0-9]+[\w ~=\-]*:\d+\|/.test(row)));
  expect(sheets.length).toBeGreaterThan(2);
  for (const file of sheets) {
    const scripts = assets.filter(f => f.endsWith('.js') && text(on, f).includes('/' + file));
    expect(scripts.length).toBeGreaterThan(0);
    for (const script of scripts) {
      expect(firstFiles).not.toContain(script);
      expect(text(on, script)).toContain('sha256-' + createHash('sha256').update(readFileSync(join(on, file))).digest('base64'));
    }
    expect(text(on, 'offline-worker.js')).toContain('/' + file);
  }
});

test('[PERF-JS-LAZY] Finch intent vocabulary and paired labels share a validated offline catalogue', () => {
  const assets = files(on).filter(f => f.startsWith('assets/'));
  const scripts = assets.filter(f => f.endsWith('.js')).map(f => text(on, f)).join('\n');
  const sheets = assets.filter(f => /^assets\/screen-.*\.json$/.test(f))
    .map(f => JSON.parse(text(on, f)) as string[]);
  const panel = sheets.find(rows => rows.includes('Enable Finch'));
  expect(panel).toBeDefined();
  const words = panel!;
  expect(words[words.indexOf('Enable Finch') + 1]).toBe('Finch einschalten');
  expect(words.some(line => line.includes('niedersch'))).toBe(true);
  expect(scripts).not.toContain('Finch einschalten');
  expect(scripts).not.toContain('niedersch|nass');
  // Two English labels share the same German wording. Check the actual
  // compiled calls, including the non-adjacent reference to the shared text.
  const departure = sheets.find(rows => rows.includes('Check before leaving today'))!;
  const german = departure.indexOf('Heute am Rad prüfen');
  expect(german).toBeGreaterThan(0);
  expect(departure.lastIndexOf('Heute am Rad prüfen')).toBe(german);
  const chunk = text(on, assets.find(f => /^assets\/tour-sharing-.*\.js$/.test(f))!);
  for (const label of ['Check before leaving today', 'Bike checks today']) {
    const english = departure.indexOf(label);
    expect(english).toBeGreaterThanOrEqual(0);
    expect(chunk).toContain(',' + english + (english + 1 === german ? '' : ',' + german) + ')');
  }
});

test('[PERF-JS-LAZY] secondary planning labels share the offline catalogues of their screens', () => {
  const assets = files(on).filter(f => f.startsWith('assets/'));
  const sheets = assets.filter(f => /^assets\/screen-.*\.json$/.test(f)).map(f => text(on, f)).join('\n');
  const scripts = assets.filter(f => f.endsWith('.js')).map(f => text(on, f)).join('\n');
  for (const phrase of ['Tour on flat ground (Wh/km)', 'You have the newest forecast (model run %1).',
    'Day %1 (%2 km) is much longer than an even day', 'small frame: check the clearance under the saddle']) {
    expect(scripts.includes(phrase), phrase).toBe(false);
    expect(sheets.includes(phrase), phrase).toBe(true);
  }
});

test('[APP-SWITCH-ON] with the switch on, / is the app shell, the bag planner stays at /tools/bags/, and the manifest and icons ship', () => {
  const html = text(on, 'index.html');
  expect(html).toContain('<div id="app">');
  expect(html).toMatch(/<script type="module"[^>]*src="\/assets\/[^"]+\.js"/);
  expect(html).toContain('rel="manifest" href="/manifest.webmanifest"');
  expect(html).not.toContain('loadcheck-offline-shell'); // not Load Check's page
  expect(existsSync(join(on, 'tools', 'bags', 'index.html'))).toBe(true);
  expect(existsSync(join(on, 'manifest.webmanifest'))).toBe(true);
  for (const icon of ['icon-192.png', 'icon-512.png', 'icon-maskable-512.png']) expect(existsSync(join(on, 'icons', icon))).toBe(true);
  // fonts are files the site serves itself, never from outside
  expect(files(on).filter((f) => f.endsWith('.woff2')).length).toBeGreaterThanOrEqual(4);
  expect(files(on).some((f) => f.endsWith('.woff'))).toBe(false);
  expect(html + readdirSync(join(on, 'assets')).filter((f) => f.endsWith('.css')).map((f) => text(on, `assets/${f}`)).join('')).not.toMatch(/https?:\/\//);
});

test('[APP-SWITCH-ON] /offline-worker.js precaches the app files, under the address the host serves', () => {
  const list = buildJson(on).files;
  const worker = text(on, 'offline-worker.js');
  const emitted = files(on).filter((f) => !['offline-worker.js', '_headers', 'build.json', '.well-known/assetlinks.json'].includes(f));
  expect(emitted.length).toBeGreaterThan(8);
  for (const file of emitted) {
    const address = `/${file}`.replace(/\/index\.html$/, '/');
    expect(list[address], address).toBe(sha256(readFileSync(join(on, file))));
    expect(worker, address).toContain(`"${address}"`);
  }
  expect(list['/']).toBeDefined();
  expect(list['/tools/bags/']).toBeDefined();
  expect(list['/manifest.webmanifest']).toBeDefined();
});

test('[SW-PRECACHE-ALL] Android website verification is included in deploy checks and excluded from the offline cache', async () => {
  const path = '/.well-known/assetlinks.json';
  const body = '[]';
  const out = testBuildDir('asset-links');
  const { precache } = await buildDist({ out, launch: true, extraFiles: { [path.slice(1)]: body } });
  expect(text(out, path.slice(1))).toBe(body);
  expect(buildJson(out).files[path]).toBe(sha256(body));
  expect(precache[path]).toBeUndefined();
  expect(text(out, '_headers')).toContain(`${path}\n  Content-Type: application/json\n  Cache-Control: no-cache\n`);
}, 60_000);

test('[APP-NO-HOOK] a production build\'s JavaScript contains no __wf', () => {
  const scripts = files(on).filter((f) => f.endsWith('.js') && !f.startsWith('tools/'));
  expect(scripts.length).toBeGreaterThan(0);
  for (const file of scripts) expect(text(on, file).includes('__wf'), file).toBe(false);
});

test('[APP-NO-HOOK] only a --test-hooks build has window.__wf, and only with the launch switch on', async () => {
  const hooked = testBuildDir('hooks');
  await buildDist({ out: hooked, launch: true, testHooks: true });
  const scripts = files(hooked).filter((f) => f.endsWith('.js') && !f.startsWith('tools/'));
  expect(scripts.some((f) => text(hooked, f).includes('__wf'))).toBe(true);
  // The production build has none of the hook's code, not even as a chunk nobody loads.
  expect(scripts.some((f) => text(hooked, f).includes('loadCase'))).toBe(true);
  for (const f of files(on).filter((x) => x.endsWith('.js'))) {
    expect(f).not.toMatch(/test-hooks/);
    expect(text(on, f).includes('loadCase'), f).toBe(false);
  }
  await expect(buildDist({ out: join(tmpRoot, 'hooks-off'), launch: false, testHooks: true })).rejects.toThrow(/--launch=on/);
}, 120_000);

// 150 KB read as 150,000 bytes: the coordinator's ruling of 3 November 2026. It tightens the test (it was 150 x 1024) and
// loosens nothing; the owner may reverse it.
test("[PERF-JS-FIRST] the first screen's JavaScript, bike drawing included, sits under the 150 KB budget (150,000 bytes)", () => {
  const figures = measure(on);
  expect(figures.firstFiles.length).toBeGreaterThan(0);
  expect(figures.firstJsGzip).toBeGreaterThan(1000);
  // The bike module is in it: the drawing is on the first screen.
  expect(figures.firstFiles.some((f) => text(on, f).includes('bk-casing'))).toBe(true);
  console.log(`PERF-JS-FIRST: ${figures.firstJsGzip} bytes gzipped`);
  expect(figures.firstJsGzip).toBeLessThanOrEqual(150_000);
});

// 260 KB read as 260,000 bytes, as the first-screen budget is (the same ruling); raised from 200,000 by the owner, 9 Nov 2026 ("Yes, 260 KB").
test('[PERF-JS-LAZY] all lazy chunks together sit under 260 KB gzipped (260,000 bytes); the bag planner is not counted', () => {
  const figures = measure(on);
  const lazy = files(on).filter((f) => f.endsWith('.js') && f.startsWith('assets/') && !figures.firstFiles.includes(f));
  expect(lazy.length).toBeGreaterThan(2); // the tyre tool, You, A to B and the opening-hours library at least
  expect(figures.lazyJsGzip).toBeGreaterThan(10_000);
  console.log(`PERF-JS-LAZY: ${figures.lazyJsGzip} bytes gzipped in ${lazy.length} chunks`);
  expect(figures.lazyJsGzip).toBeLessThanOrEqual(260_000);
});

test('[PERF-JS-LAZY] static labels for the learn controls and bike questionnaire share their offline dictionaries', () => {
  const assets = files(on).filter(f => f.startsWith('assets/'));
  const textFiles = assets.filter(f => /^assets\/screen-.*\.json$/.test(f)).map(f => text(on, f)).join('\n');
  const scripts = assets.filter(f => f.endsWith('.js')).map(f => text(on, f)).join('\n');
  for (const phrase of ['Open the matching lesson', 'The bike types are updated for your answers.', 'No saved bike, so nothing is filled in.']) {
    expect(textFiles).toContain(phrase);
    expect(scripts).not.toContain(phrase);
  }
});

test('[TRIP-KIT] screen descriptions and tables are complete, local, precached and outside startup', () => {
  const assets = files(on).filter(f => f.startsWith('assets/'));
  const scripts = assets.filter(f => f.endsWith('.js')).map(f => text(on, f)).join('\n');
  expect(scripts).not.toContain('__screenText');
  const first = measure(on).firstFiles.map(f => text(on, f)).join('');
  const words = assets.filter(f => /^assets\/screen-[a-f0-9]+\.json$/.test(f)).flatMap(file => {
    const data = text(on, file);
    expect(file).toBe('assets/screen-' + sha256(data).slice(0, 12) + '.json');
    expect(buildJson(on).files['/' + file]).toBe(sha256(data));
    expect(text(on, 'offline-worker.js')).toContain(file);
    expect(scripts).toContain(file);
    expect(first).not.toContain(file);
    const list = JSON.parse(data) as string[];
    expect(list.every(v => typeof v === 'string')).toBe(true);
    expect(new Set(list).size).toBe(list.length);
    return list;
  });
  expect(words).toContain('Edit kit');
  for (const phrase of ['Uses this route and keeps your bags.', 'Bottle details incomplete. Check your bag plan.',
    'Climbing is unknown, so the days are split by distance.', 'Check your lowest gear',
    'This GPX has more than 200,000 points. Export a simplified track and try again.']) {
    expect(words).toContain(phrase);
    expect(scripts).not.toContain(phrase);
  }
  expect(words).toContain('Ausrüstung anpassen');
  expect(words).toContain(JSON.stringify(ROAD_CARD_INDEX));
  expect(words).toContain(JSON.stringify(CARRY));
  expect(words).toContain(JSON.stringify(STEP_PARTS));
  expect(words).toContain(JSON.stringify(STEP_PICTURES));
  expect(words).toContain(JSON.stringify(GUIDE));
  expect(words).toContain(JSON.stringify(EDGES));
  expect(words).toContain(JSON.stringify(WORK_STEPS));
  for (const phrase of ['No rain window in the saved forecast.', 'Check train times and bicycle carriage.']) {
    expect(words.some(v => v.includes(phrase))).toBe(true);
    expect(scripts).not.toContain(phrase);
  }
  const readers = assets.filter(f => f.endsWith('.js') && text(on, f).includes('Screen text unavailable'));
  expect(readers).toHaveLength(1);
  expect(text(on, 'offline-worker.js')).toContain(readers[0]!);
  expect(measure(on).firstFiles).not.toContain(readers[0]);
});

test('[PERF-JS-LAZY] trip editors share one precached text file and the first screen never asks for it', () => {
  const assets = files(on).filter(f => f.startsWith('assets/'));
  const words = assets.filter(f => /^assets\/en-planning-[a-f0-9]+\.json$/.test(f));
  expect(words).toHaveLength(1);
  const file = words[0]!;
  const catalog = JSON.parse(text(on, file)) as string[];
  expect(new Set(catalog).size).toBe(catalog.length);
  expect(catalog).toContain('Battery plan saved for this trip.');
  expect(catalog).toContain('Use a previous ride');
  expect(catalog).toContain('You logged distances for %1 of %2 planned stages.');
  expect(buildJson(on).files['/' + file]).toBe(sha256(readFileSync(join(on, file))));
  expect(text(on, 'offline-worker.js')).toContain(file);
  expect(measure(on).firstFiles.map(f => text(on, f)).join('')).not.toContain(file);
  expect(assets.filter(f => f.endsWith('.js') && text(on, f).includes('Battery plan saved for this trip.'))).toEqual([]);
});

test('[PERF-JS-LAZY] startup reads the effort profile without shipping the trip splitter', () => {
  const splitters = files(on).filter(f => f.startsWith('assets/') && f.endsWith('.js') && text(on, f).includes('suggestedNights'));
  expect(splitters).toHaveLength(1);
  expect(measure(on).firstFiles).not.toContain(splitters[0]);
});

test('[PERF-JS-LAZY] trip editors stay on demand and a journal or pace lookup never imports the supplies editor', () => {
  const scripts = files(on).filter(f => f.startsWith('assets/') && f.endsWith('.js'));
  const first = measure(on).firstFiles;
  for (const name of ['tour-supplies', 'tour-sharing']) {
    const editors = scripts.filter(f => f.startsWith('assets/' + name + '-'));
    expect(editors).toHaveLength(1);
    const file = editors[0]!;
    expect(first).not.toContain(file);
    expect(text(on, 'offline-worker.js')).toContain(file);
    for (const entry of scripts.filter(f => /^assets\/(journal|personal-pace|tour-records|ride-history|host)-/.test(f))) {
      expect(text(on, entry), entry).not.toContain(file.slice('assets/'.length));
    }
  }
});

test('[PERF-BOUNDARY] the offline boundary decoder waits for a route', () => {
  const first = measure(on).firstFiles;
  const decoders = files(on).filter(f => f.startsWith('assets/') && f.endsWith('.js') && text(on, f).includes('polyline3'));
  expect(decoders).toHaveLength(1);
  expect(first).not.toContain(decoders[0]);
  expect(buildJson(on).files).toHaveProperty(['/' + decoders[0]]);
});

test('[PERF-JS-LAZY] only the lazy hours loader requests the hashed dictionary and it is saved offline', () => {
  const dictionaries = files(on).filter((f) => /^assets\/hours-spellings-[a-f0-9]{12}\.txt$/.test(f));
  expect(dictionaries).toHaveLength(1);
  const file = dictionaries[0]!;
  const hash = sha256(readFileSync(join(on, file)));
  expect(file).toContain(hash.slice(0, 12));
  expect(buildJson(on).files['/' + file]).toBe(hash);
  expect(text(on, 'offline-worker.js')).toContain(file);
  const first = measure(on).firstFiles;
  const references = files(on).filter((f) => f.startsWith('assets/') && f.endsWith('.js') && text(on, f).includes(file));
  expect(references).toHaveLength(1);
  expect(first).not.toContain(references[0]);
});

test('[AH-FORMS-LAZY] En route forms share one offline script outside the initial screen', () => {
  const bundle = files(on).filter((f) => /^assets\/ride-forms-[\w-]+\.js$/.test(f));
  expect(bundle).toHaveLength(1);
  const file = bundle[0]!;
  expect(measure(on).firstFiles).not.toContain(file);
  // A static dependency in a lazy route chunk can pull the forms in before
  // the first edit even when the shell itself passes the size check.
  for (const script of files(on).filter(f => f.startsWith('assets/') && f.endsWith('.js'))) {
    const source = text(on, script);
    if (!source.includes('ride-forms-')) continue;
    for (const node of parseAst(source).body) {
      if (node.type === 'ImportDeclaration' || node.type === 'ExportAllDeclaration' || node.type === 'ExportNamedDeclaration')
        expect(node.source?.value ?? '', script).not.toContain('ride-forms-');
    }
  }
  const code = text(on, file);
  for (const mark of ['ah-picker-fields', 'data-water-question', '"progress"']) expect(code).toContain(mark);
  expect(text(on, 'offline-worker.js')).toContain('/' + file);
});

// The glide back (the owner's device check of 5 November): Wayfinch's entry script holds the first frame until it has run, so the bike is
// drawn, and named, when the page is revealed. The hold can keep back nothing a rider could see: before the script runs the page is
// empty. It is the only thing that holds a frame, and the worker keeps it, so offline it comes from the phone itself.
test('[LC-GLIDE-OFF] the one render-blocking element of the shell is its entry script, precached; before it runs the page shows nothing', () => {
  const html = text(on, 'index.html');
  const blocking = [...html.matchAll(/<[^>]*\bblocking="([^"]*)"[^>]*>/g)];
  expect(blocking.map((m) => m[1])).toEqual(['render']);
  const entry = /^<script type="module"[^>]*\ssrc="\/(assets\/[^"]+\.js)"/.exec(blocking[0]![0]);
  expect(entry, 'the entry module script').not.toBeNull();
  expect(Object.keys(buildJson(on).files)).toContain(`/${entry![1]}`);
  // Nothing else may hold a frame: no other script in the body, no render-blocking stylesheet from outside.
  const body = /<body>([\s\S]*)<\/body>/.exec(html)![1]!;
  expect(body.replace(/<!--[\s\S]*?-->/g, '').trim()).toBe('<div id="app"></div>');
});

test('the launch-on build is the same twice', async () => {
  const again = testBuildDir('on-again');
  await buildDist({ out: again, launch: true });
  expect(files(again)).toEqual(files(on));
  expect(text(again, 'build.json')).toBe(text(on, 'build.json'));
}, 120_000);

// Review of PR 63, C1: the whole of build.config.json once reached the entry chunk, so flipping the launch switch renamed every
// chunk, and the bytes that deployed were not the bytes the owner had tested. Only the fields the app reads may reach its files.
describe("the launch switch and the deploy settings never reach the app's files (review of PR 63, C1)", () => {
  const real = JSON.parse(readFileSync(join(REPO, 'build.config.json'), 'utf8')) as Record<string, unknown>;
  /** vite.config.ts as it is, with build.config.json read as `config` instead of the file on disk. */
  const withConfig = (config: Record<string, unknown>): Plugin => ({
    name: 'wf-test-config', enforce: 'pre',
    load(id) { return /[\\/]build\.config\.json$/.test(id.split('?')[0]!) ? JSON.stringify(config, null, 2) : null; },
  });
  const built = async (name: string, config: Record<string, unknown>): Promise<Map<string, string>> => {
    const dir = join(tmpRoot, name);
    try {
      await runVite(dir, { plugins: [withConfig(config)] });
      return new Map(files(dir).map((f) => [f, sha256(readFileSync(join(dir, f)))]));
    } finally {
      // The comparisons below use only the hashes, including for the shared baseline.
      rmSync(dir, { recursive: true, force: true });
    }
  };
  let base = new Map<string, string>();
  beforeAll(async () => { base = await built('config-real', real); }, 120_000);

  test.each([
    ['launch', { launch: !real['launch'] }],
    ['deployEnabled and deployWithoutReviewer', { deployEnabled: !real['deployEnabled'], deployWithoutReviewer: !real['deployWithoutReviewer'] }],
  ])('[APP-LAUNCH-BYTES] with only %s changed, every file Vite writes is byte-identical, under the same name', async (what, change) => {
    const other = await built(`config-${what.replace(/\W+/g, '-')}`, { ...real, ...change });
    expect([...other.keys()]).toEqual([...base.keys()]);
    for (const [f, hash] of base) expect(other.get(f), f).toBe(hash);
  }, 120_000);

  test('[APP-LAUNCH-BYTES] the stand-in config does reach the build: a field the app reads (weatherMode) changes its files', async () => {
    const other = await built('config-weather', { ...real, weatherMode: real['weatherMode'] === 'auto' ? 'tap' : 'auto' });
    expect([...other.entries()].some(([f, hash]) => base.get(f) !== hash)).toBe(true);
  }, 120_000);
});

// Leaflet 1.9.4 from this site (spec 7.1 item 7): the npm registry's published package, checked against its integrity
// (sha512-nxS1ynzJOmOlHp+iL3FyWqK89GtNL8U8rvlMOsQdTTssxZwCXh8N2NB3GDQOL+YR3XnWyZAxwQixURb+FA74PA==) and copied unchanged.
const LEAFLET: Record<string, string> = {
  'leaflet.js': 'db49d009c841f5ca34a888c96511ae936fd9f5533e90d8b2c4d57596f4e5641a',
  'leaflet.css': 'a7837102824184820dfa198d1ebcd109ff6d0ff9a2672a074b9a1b4d147d04c6',
  LICENSE: '53e8dc25862014e4324741ca18fbe3611e11d42ef69f59f86ea8c5389647d4cb',
  'images/layers-2x.png': '066daca850d8ffbef007af00b06eac0015728dee279c51f3cb6c716df7c42edf',
  'images/layers.png': '1dbbe9d028e292f36fcba8f8b3a28d5e8932754fc2215b9ac69e4cdecf5107c6',
  'images/marker-icon-2x.png': '00179c4c1ee830d3a108412ae0d294f55776cfeb085c60129a39aa6fc4ae2528',
  'images/marker-icon.png': '574c3a5cca85f4114085b6841596d62f00d7c892c7b03f28cbfa301deb1dc437',
  'images/marker-shadow.png': '264f5c640339f042dd729062cfc04c17f8ea0f29882b538e3848ed8f10edb4da',
};

test('[LC-LEAFLET] Leaflet from /vendor/leaflet-1.9.4/ with subresource integrity, precached, long-lived; no unpkg in the page or its privacy text', () => {
  const page = text(on, 'tools/bags/index.html');
  const list = buildJson(on).files;
  for (const [file, hash] of Object.entries(LEAFLET)) {
    expect(sha256(readFileSync(join(on, 'vendor/leaflet-1.9.4', file))), file).toBe(hash);
    expect(list[`/vendor/leaflet-1.9.4/${file}`], `${file} precached`).toBe(hash);
  }
  // the page asks for the same bytes, by the hash it always had
  const sri = (file: string) => `sha256-${createHash('sha256').update(readFileSync(join(on, 'vendor/leaflet-1.9.4', file))).digest('base64')}`;
  expect(page.includes(`'/vendor/leaflet-1.9.4/leaflet.js','${sri('leaflet.js')}'`)).toBe(true);
  expect(page.includes(`'/vendor/leaflet-1.9.4/leaflet.css','${sri('leaflet.css')}'`)).toBe(true);
  expect(page.includes('unpkg')).toBe(false); // the privacy text is part of the page
  expect(text(on, '_headers')).toContain('/vendor/leaflet-1.9.4/*\n  Cache-Control: public, max-age=31536000, immutable\n');
});

test("[BK-PAINT-LAZY] the look extras are their own chunk: no pattern, texture or its words in the first screen's JavaScript", () => {
  const figures = measure(on);
  const first = figures.firstFiles.map((f) => text(on, f)).join('\n');
  for (const mark of ['feTurbulence', 'bk-rimband', 'Water-dyed', 'Liquid metal', 'patternTransform']) expect(first.includes(mark), mark).toBe(false);
  const lazy = files(on).filter((f) => f.startsWith('assets/') && f.endsWith('.js') && !figures.firstFiles.includes(f));
  const chunk = lazy.filter((f) => text(on, f).includes('feTurbulence'));
  expect(chunk.length).toBe(1);
  expect(text(on, chunk[0]!)).toContain('Water-dyed');
  // loaded by a dynamic import from the first screen, never a static one or a preload
  expect(first).toContain(`/${chunk[0]!.replace(/^assets\//, '')}`.slice(1));
  expect(text(on, 'index.html')).not.toContain(chunk[0]!);
});

test('[BL-OPEN] part descriptions travel as one offline file outside the scripts', () => {
  const all = files(on);
  const phrase = 'Where you sit. It clamps onto the top of the seatpost';
  const words = all.filter((f) => f.startsWith('assets/') && f.endsWith('.json') && text(on, f).includes(phrase));
  expect(words).toHaveLength(1);
  expect(buildJson(on).files).toHaveProperty([`/${words[0]}`]);
  expect(all.filter((f) => f.endsWith('.js') && text(on, f).includes(phrase))).toEqual([]);
});

test("[BW-LAZY] How it works is a chunk of its own, loaded on its press: not in the first screen's JavaScript, nor in the learn page's chunk", () => {
  const figures = measure(on);
  const first = figures.firstFiles.map((f) => text(on, f)).join('\n');
  for (const mark of ['Freehub and coasting', 'snakebite', 'mineral oil or DOT fluid']) expect(first.includes(mark), mark).toBe(false);
  const lazy = files(on).filter((f) => f.startsWith('assets/') && f.endsWith('.js') && !figures.firstFiles.includes(f));
  const chunk = lazy.filter((f) => text(on, f).includes('Freehub and coasting'));
  expect(chunk.length).toBe(1);
  expect(text(on, chunk[0]!)).toContain('snakebite');
  // the learn page's chunk (its title) holds none of the topics' words; it loads them by a dynamic import, never a static one
  const learn = lazy.filter((f) => text(on, f).includes('Tap any part to see what it is'));
  expect(learn.length).toBe(1);
  expect(learn[0]).not.toBe(chunk[0]);
  expect(text(on, learn[0]!)).not.toContain('snakebite');
  expect(text(on, learn[0]!)).toMatch(new RegExp(`import\\(["'\`]\\./${chunk[0]!.replace(/^assets\//, '').replace(/[.]/g, '\\.')}["'\`]\\)`));
  // and no static import of it
  expect(text(on, learn[0]!)).not.toMatch(new RegExp(`from\\s*["']\\./${chunk[0]!.replace(/^assets\//, '').replace(/[.]/g, '\\.')}["']`));
});

test("[AH-ASK-NOTE] Ahead's which-pass words are their own chunk, loaded with the tap: not in the first screen's JavaScript", () => {
  const figures = measure(on);
  const first = figures.firstFiles.map((f) => text(on, f)).join('\n');
  for (const mark of ['(way back)', 'Choose which pass']) expect(first.includes(mark), mark).toBe(false);
  const lazy = files(on).filter((f) => f.startsWith('assets/') && f.endsWith('.js') && !figures.firstFiles.includes(f));
  expect(lazy.filter((f) => text(on, f).includes('Choose which pass')).length).toBe(1);
});

test('[BW-OFFLINE-DATA] mechanical lesson steps are in one precached JSON file outside all scripts', () => {
  const phrase = 'The bottom bracket is a pair of bearings';
  const all = files(on).filter((f) => f.startsWith('assets/'));
  const words = all.filter((f) => /^assets\/en-works-lessons-[\w-]+\.json$/.test(f));
  expect(words).toHaveLength(1);
  expect(text(on, words[0]!)).toContain(phrase);
  expect(buildJson(on).files).toHaveProperty([`/${words[0]}`]);
  expect(all.filter((f) => f.endsWith('.js') && text(on, f).includes(phrase))).toEqual([]);
});

// Review of PR 70, M2: the one top bar's style comes with the tool's chunk, never in the first screen's render-blocking stylesheet.
test("[WF-BAR] the stylesheet the first screen links holds nothing of the top bar; the tyre tool's chunk brings it", () => {
  const html = text(on, 'index.html');
  const sheets = [...html.matchAll(/<link rel="stylesheet"[^>]*href="\/([^"]+\.css)"/g)].map((m) => m[1]!);
  expect(sheets.length).toBeGreaterThan(0);
  for (const f of sheets) expect(text(on, f).includes('wf-bar'), f).toBe(false);
  const figures = measure(on);
  const lazy = files(on).filter((f) => f.startsWith('assets/') && f.endsWith('.js') && !figures.firstFiles.includes(f));
  expect(lazy.some((f) => text(on, f).includes('.wf-bar-app'))).toBe(true);
});

// Re-check of PR 65, R2: the swap of the screen's words while Ahead asks (its regular expression, ending in "(?= |$)") is in that chunk
// too, so the first screen carries none of it.
test("[AH-ASK-NOTE] the swap of the screen's words while Ahead asks is in the question's chunk, not in the first screen's JavaScript", () => {
  const figures = measure(on);
  const first = figures.firstFiles.map((f) => text(on, f)).join('\n');
  expect(first.includes('(?= |$)')).toBe(false);
  const lazy = files(on).filter((f) => f.startsWith('assets/') && f.endsWith('.js') && !figures.firstFiles.includes(f));
  const chunk = lazy.filter((f) => text(on, f).includes('Choose which pass'));
  expect(chunk.length).toBe(1);
  expect(text(on, chunk[0]!)).toContain('(?= |$)');
});

test("[YOU-INSTALL-ANDROID] the Android install line is You's, never in the first screen's JavaScript", () => {
  const figures = measure(on);
  const first = figures.firstFiles.map((f) => text(on, f)).join('\n');
  expect(first.includes('Play Protect')).toBe(false);
  const lazy = files(on).filter((f) => f.startsWith('assets/') && f.endsWith('.js') && !figures.firstFiles.includes(f));
  expect(lazy.some((f) => text(on, f).includes('Play Protect'))).toBe(true);
});

test("[TY-UI-BIKEBOX] the tyre tool's bike-choice logic is in the tool's own chunk, not in the first screen's JavaScript", () => {
  const figures = measure(on);
  const first = figures.firstFiles.map((f) => text(on, f)).join('\n');
  expect(first.includes('loadcheck:saved-at:v1')).toBe(false);
  const lazy = files(on).filter((f) => f.startsWith('assets/') && f.endsWith('.js') && !figures.firstFiles.includes(f));
  expect(lazy.some((f) => text(on, f).includes('loadcheck:saved-at:v1'))).toBe(true);
});

// Sub-project 11, group 2: the Tools screen (with its bike line and tyre card) is a chunk of its own, loaded by a dynamic import like the tyre
// tool; only its bag card, with the bike drawing, is in the first screen (the bike glides back from the bag planner, LC-GLIDE).
// 149,774 bytes is the first screen's figure on main (538e69e) at the branch point; the rule is that it may not rise above it.
test("[TB-TOOLS-LAZY] the Tools screen (bike line, tyre card) is not among the first screen's files, and the first screen is at or below main's figure", () => {
  const figures = measure(on);
  const first = figures.firstFiles.map((f) => text(on, f)).join('\n');
  expect(first.includes('tools-bike')).toBe(false);
  expect(first.includes('The days update when Wayfinch can load again.')).toBe(false);
  expect(first.includes('You reported drinking more than you were likely losing.')).toBe(false);
  for (const word of ['Highest point of the trip (m)', 'Measured values (optional)', 'Calculate front and rear pressure']) expect(first).not.toContain(word);
  expect(first).not.toContain('Messaging apps may load a preview of the link.');
  expect(first.includes('copilot:bikeChoice:v1')).toBe(false);
  const lazy = files(on).filter((f) => f.startsWith('assets/') && f.endsWith('.js') && !figures.firstFiles.includes(f));
  const chunk = lazy.filter((f) => text(on, f).includes('tools-bike'));
  expect(chunk.length).toBe(1);
  // loaded by a dynamic import from the first screen, never a static one or a preload
  expect(first).toContain(`/${chunk[0]!.replace(/^assets\//, '')}`.slice(1));
  expect(text(on, 'index.html')).not.toContain(chunk[0]!);
  console.log(`TB-TOOLS-LAZY: first screen ${figures.firstJsGzip} bytes gzipped`);
  expect(figures.firstJsGzip).toBeLessThanOrEqual(149_774);
});

// Sub-project 12, group 1: Bike care is a chunk of its own, loaded by a dynamic import like the tyre tool; its words (en-care.ts, with the
// content) are not in the first screen. 145,036 bytes is main's first screen (d8dd2bd, measured 9 Nov; d7289d1 was given as 145,054); Bike care adds nothing to it; the
// rule is that it may never rise above main's figure.
test("[BC-CHUNK] Bike care is a lazy chunk; en-care is not in the first screen's files, and the first screen is at or below main's figure", () => {
  const figures = measure(on);
  const first = figures.firstFiles.map((f) => text(on, f)).join('\n');
  for (const mark of ['care-filters', 'Roadside repairs come in the next version', 'Lube the chain, after every wash']) expect(first.includes(mark), mark).toBe(false);
  const lazy = files(on).filter((f) => f.startsWith('assets/') && f.endsWith('.js') && !figures.firstFiles.includes(f));
  const chunk = lazy.filter((f) => text(on, f).includes('care-filters'));
  expect(chunk.length).toBe(1);
  expect(text(on, chunk[0]!)).toContain('Lube the chain, after every wash');
  const samples = ['Roll the bike and squeeze each lever.', 'Find the hole; spin it to the bottom.'];
  for (const step of samples) {
    expect(first).not.toContain(step);
    expect(lazy.filter((f) => text(on, f).includes(step)), 'care instructions in a script').toEqual([]);
  }
  const instructions = files(on).filter((f) => f.startsWith('assets/') && f.endsWith('.json') && samples.every((step) => text(on, f).includes(step)));
  expect(instructions).toHaveLength(1);
  expect(Object.keys(buildJson(on).files)).toContain(`/${instructions[0]}`);
  // loaded by a dynamic import from the first screen, never a static one or a preload
  expect(first).toContain(`/${chunk[0]!.replace(/^assets\//, '')}`.slice(1));
  expect(text(on, 'index.html')).not.toContain(chunk[0]!);
  console.log(`BC-CHUNK: first screen ${figures.firstJsGzip} bytes gzipped, lazy ${figures.lazyJsGzip}`);
  expect(figures.firstJsGzip).toBeLessThanOrEqual(145_036);
});

// Care pictures, part 1 (design of 7 November 2026, section 5): each drawing is a file of its own, fetched when its step view opens; none is
// in the first screen's files, in Bike care's chunk or in any JavaScript, and each is precached for offline use.
test("[BC-PIC-LAZY] no picture is in the first screen's files, Bike care's chunk or any script; each is a precached file of its own, and the first screen stays at its figure", () => {
  const figures = measure(on);
  const dir = join(REPO, 'src', 'tools', 'care', 'pictures');
  const pictures = readdirSync(dir).filter((f) => f.endsWith('.svg'));
  expect(pictures.length).toBeGreaterThan(0);
  const all = files(on);
  const listed = Object.keys(buildJson(on).files);
  for (const p of pictures) {
    const bytes = readFileSync(join(dir, p));
    const where = all.filter((f) => readFileSync(join(on, f)).equals(bytes));
    expect(where.length, p).toBe(1);
    expect(where[0], p).toMatch(/^assets\/.+\.svg$/);
    expect(listed, p).toContain(`/${where[0]}`);
    expect(figures.firstFiles, p).not.toContain(where[0]);
  }
  // and no script carries a drawing's own markup
  expect(all.filter((f) => f.endsWith('.js') && text(on, f).includes('class="cp-')), 'a drawing in a script').toEqual([]);
  // their words: a data file of its own, precached, in no script (the redo of 9 November 2026, as the guide's words, PG-LAZY)
  const said = 'Look at the gaps against a light background';
  expect(all.filter((f) => f.endsWith('.js') && text(on, f).includes(said)), 'the words in a script').toEqual([]);
  const wordsFile = all.filter((f) => f.endsWith('.json') && f.startsWith('assets/') && text(on, f).includes(said));
  expect(wordsFile.length).toBe(1);
  expect(listed).toContain(`/${wordsFile[0]}`);
  expect(figures.firstJsGzip).toBeLessThanOrEqual(145_036);
});

// The parts guide (care pictures design of 7 November 2026, sections 4 and 5): its sheet is a chunk of its own, loaded with the first tap
// on a part name, never with the first screen or Bike care's own chunk; each close-up is a precached file of its own, like the steps'.
test("[PG-LAZY] the parts guide's sheet and words are a chunk of their own; each close-up is a precached file outside the first screen; the first screen stays at main's figure", () => {
  const figures = measure(on);
  const first = figures.firstFiles.map((f) => text(on, f)).join('\n');
  const lazy = files(on).filter((f) => f.startsWith('assets/') && f.endsWith('.js') && !figures.firstFiles.includes(f));
  const mark = 'Not to be mixed up with';
  expect(first.includes(mark)).toBe(false);
  const sheet = lazy.filter((f) => text(on, f).includes(mark));
  expect(sheet.length).toBe(1);
  // not in Bike care's own chunk
  expect(text(on, sheet[0]!).includes('care-filters')).toBe(false);
  const dir = join(REPO, 'src', 'tools', 'care', 'parts');
  const all = files(on);
  const listed = Object.keys(buildJson(on).files);
  for (const p of readdirSync(dir).filter((f) => f.endsWith('.svg'))) {
    const bytes = readFileSync(join(dir, p));
    const where = all.filter((f) => readFileSync(join(on, f)).equals(bytes));
    expect(where.length, p).toBe(1);
    expect(where[0], p).toMatch(/^assets\/.+\.svg$/);
    expect(listed, p).toContain(`/${where[0]}`);
    expect(figures.firstFiles, p).not.toContain(where[0]);
  }
  // its words: a data file of its own, precached, in no script
  const said = "The frame is the bike's main body";
  expect(all.filter((f) => f.endsWith('.js') && text(on, f).includes(said)), 'the words in a script').toEqual([]);
  const wordsFile = all.filter((f) => f.endsWith('.json') && f.startsWith('assets/') && text(on, f).includes(said));
  expect(wordsFile.length).toBe(1);
  expect(listed).toContain(`/${wordsFile[0]}`);
  console.log(`PG-LAZY: first screen ${figures.firstJsGzip} bytes gzipped, lazy ${figures.lazyJsGzip}`);
  expect(figures.firstJsGzip).toBeLessThanOrEqual(145_036);
});

test('[BC-SOURCES-PRIVATE] the built Bike care chunk holds no "http": where each fact came from never ships', () => {
  const figures = measure(on);
  const lazy = files(on).filter((f) => f.startsWith('assets/') && f.endsWith('.js') && !figures.firstFiles.includes(f));
  const care = lazy.filter((f) => text(on, f).includes('care-filters') || text(on, f).includes('Lube the chain, after every wash'));
  expect(care.length).toBeGreaterThan(0);
  for (const f of care) expect(text(on, f).includes('http'), f).toBe(false);
  for (const f of files(on).filter((x) => x.endsWith('.js'))) expect(text(on, f).includes('parktool.com'), f).toBe(false);
});

// The guided Trip, part 1 (design of 8 Nov 2026): the steps, the trip line and Ahead before Prepare this route come with chunks of
// their own (the trip details and the departure date, the stops on the profile), so the first screen does not grow.
// 145,678 bytes is the first screen's figure on main (a62695c) at the branch point; the rule is that it may not rise above it.
test("[TRIP-GUIDED-FIRST] the guided Trip adds nothing to the first screen: at or below main's figure at the branch point", () => {
  const figures = measure(on);
  const first = figures.firstFiles.map((f) => text(on, f)).join('\n');
  // The trip details' fields are not in it: they load with the Route step or Trip details.
  expect(first.includes('trip-kph')).toBe(false);
  console.log(`TRIP-GUIDED-FIRST: first screen ${figures.firstJsGzip} bytes gzipped`);
  expect(figures.firstJsGzip).toBeLessThanOrEqual(145_678);
});

// After the launch, part 4 (the owner's preview check of 8 Nov 2026): the Emergency link, the answers from km 0, the empty state and
// the rename come with room made in en.ts (Trip's chunk-only words moved to en-trip.ts), so the first screen does not grow.
// 145,378 bytes is the first screen's figure on main (5cd5c5c) at the branch point; the rule is that it may not rise above it.
test("[AH-P4-FIRST] En route's findings add nothing to the first screen: at or below main's figure at the branch point", () => {
  const figures = measure(on);
  const first = figures.firstFiles.map((f) => text(on, f)).join('\n');
  // The empty state's lines and Trip's chunk-only words are not in it.
  expect(first.includes('It works offline, from what Prepare this route saves')).toBe(false);
  expect(first.includes('Plan from A to B')).toBe(false);
  console.log(`AH-P4-FIRST: first screen ${figures.firstJsGzip} bytes gzipped`);
  expect(figures.firstJsGzip).toBeLessThanOrEqual(145_378);
});

// The first-run bike hint (wish 17, design of 9 Nov 2026, section 7): the card on Trip is in the first screen, paid for by moving the tyre
// tool's notes to en-tyre-notes.ts (its own chunk); its other words, the places seen and the "fits better" lines are in lazy chunks.
// 145,036 bytes is the first screen's figure on main (d6f88eb) at the branch point; the rule is that it may not rise above it.
test("[HINT-BYTES] the first-run card adds nothing to the first screen: at or below main's figure at the branch point; its other words are lazy", () => {
  const figures = measure(on);
  const first = figures.firstFiles.map((f) => text(on, f)).join('\n');
  // The card and its words are there; the one-time line, the fits lines, the places seen and the moved tyre notes are not.
  expect(first).toContain('Design your bike');
  expect(first).toContain('copilot:bikeHint:v1');
  for (const mark of ['Your bike is in every tool now', 'and its tyre sizes fill in here', 'a typical gravel bike', 'typcg', "Open SRAM's tyre pressure calculator", 'Other calculators differ from this one']) {
    expect(first.includes(mark), mark).toBe(false);
  }
  console.log(`HINT-BYTES: first screen ${figures.firstJsGzip} bytes gzipped`);
  expect(figures.firstJsGzip).toBeLessThanOrEqual(145_036);
});

// Remove this trip (owner's wish, 9 November 2026): its confirm step, its words and the store's removal are chunks of their own,
// loaded with the Route step; En route's routine stopping when a trip goes is paid for in en.ts.
// 145,036 bytes is the first screen's figure on main (d6f88eb), merged in after the review; the rule is that it may not rise above it.
test("[TRIP-REMOVE-FIRST] Remove this trip adds nothing to the first screen: at or below main's figure", () => {
  const figures = measure(on);
  const first = figures.firstFiles.map((f) => text(on, f)).join('\n');
  expect(first.includes('Remove this trip')).toBe(false);
  expect(first.includes('copilot:heights-lookup') && first.includes('trip-remove-title')).toBe(false);
  const lazy = files(on).filter((f) => f.startsWith('assets/') && f.endsWith('.js') && !figures.firstFiles.includes(f));
  expect(lazy.filter((f) => text(on, f).includes('trip-remove-title')).length).toBe(1);
  console.log(`TRIP-REMOVE-FIRST: first screen ${figures.firstJsGzip} bytes gzipped`);
  expect(figures.firstJsGzip).toBeLessThanOrEqual(145_036);
});

// The hint key kept deleted in every window (ST-DELETE): paid for by 30 of the tyre tool's labels moved to en-tyre-labels.ts.
// 144,741 bytes is the first screen's figure on main (4f9cddc) at the branch point; the rule is that it may not rise above it.
test("[HINT-DELETE-FIRST] keeping the hint key deleted adds nothing to the first screen: at or below main's figure; the moved labels are lazy", () => {
  const figures = measure(on);
  const first = figures.firstFiles.map((f) => text(on, f)).join('\n');
  expect(first).toContain('copilot:bikeHint:v1');
  expect(first.includes('Cross-check with SRAM')).toBe(false);
  console.log(`HINT-DELETE-FIRST: first screen ${figures.firstJsGzip} bytes gzipped`);
  expect(figures.firstJsGzip).toBeLessThanOrEqual(144_741);
});

// Try a colour on the first-run card (wish 17, design of 9 Nov 2026, section 4.2): the dots, their words and the swatches they pick are a
// chunk of their own, loaded while idle on the card only; the card keeps their row. 142,461 bytes is main's figure at the branch point
// (381df8d); the first screen may not rise above it.
test("[HINT-COLOUR-FIRST] the colour dots add nothing to the first screen: at or below main's figure; their words are lazy", () => {
  const figures = measure(on);
  const first = figures.firstFiles.map((f) => text(on, f)).join('\n');
  expect(first.includes('Try a colour')).toBe(false);
  const lazy = files(on).filter((f) => f.startsWith('assets/') && f.endsWith('.js') && !figures.firstFiles.includes(f)).map((f) => text(on, f)).join('\n');
  expect(lazy).toContain('Try a colour');
  console.log(`HINT-COLOUR-FIRST: first screen ${figures.firstJsGzip} bytes gzipped`);
  expect(figures.firstJsGzip).toBeLessThanOrEqual(142_461);
});

// Prepare this route (owner's choice, 9 Nov 2026): the new name, the line under the button and the tabs' subtitles. The subtitles'
// words (en-subtitles.ts) and the line (en-trip.ts) are not in the first screen, which may not rise above main's figure.
// 144,741 bytes is the first screen's figure on main (4f9cddc) at the branch point.
test("[PREP-FIRST] Prepare this route adds nothing to the first screen: at or below main's figure; the subtitles and the line are lazy", () => {
  const figures = measure(on);
  const first = figures.firstFiles.map((f) => text(on, f)).join('\n');
  expect(first.includes('Stops and weather')).toBe(false);
  expect(first.includes('Use En route offline')).toBe(false);
  expect(first.includes('Plan before you ride')).toBe(false);
  expect(first.includes('a town-to-town route is enough')).toBe(false);
  expect(first.includes('keeps them on your phone, so En route works without signal')).toBe(false);
  console.log(`PREP-FIRST: first screen ${figures.firstJsGzip} bytes gzipped`);
  expect(figures.firstJsGzip).toBeLessThanOrEqual(144_741);
});

// Trip prep, "Before you leave" in Trip's Prepare this route step (design of 15 November 2026): the list, its words and its ticks' key come
// with that step's lazy chunk. 141,425 bytes is main's first screen at the branch point (16e828a); the first screen may not rise above it.
test("[TRIP-PREP-FIRST] Before you leave adds nothing to the first screen: at or below main's figure; its list, words and key are a lazy chunk", () => {
  const figures = measure(on);
  const first = figures.firstFiles.map((f) => text(on, f)).join('\n');
  for (const mark of ['copilot:tripPrep:v1', 'Pack a repair kit that fits your bike', 'data-prep-item']) expect(first.includes(mark), mark).toBe(false);
  const lazy = files(on).filter((f) => f.startsWith('assets/') && f.endsWith('.js') && !figures.firstFiles.includes(f));
  expect(lazy.filter((f) => text(on, f).includes('data-prep-item') && text(on, f).includes('copilot:tripPrep:v1')).length).toBe(1);
  console.log(`TRIP-PREP-FIRST: first screen ${figures.firstJsGzip} bytes gzipped, lazy ${figures.lazyJsGzip}`);
  expect(figures.firstJsGzip).toBeLessThanOrEqual(141_425);
});

// The Bike finder (design of 14 November 2026): Tools' page at #/tools?finder, a chunk of its own loaded from the Tools chunk, as How a bike
// is built is. 141,320 bytes is main's first screen at the branch point (2966037) and 246,484 its lazy total; the first screen may not rise,
// and the finder adds at most 5,000 bytes to the lazy total (the coordinator's share of 14 November 2026). Any change to a lazy chunk renames
// it, and the first screen names every chunk it loads, so its raw figure moves a few bytes with the names alone: the first screen is compared
// with its chunk names masked, 140,706 bytes on main at 2966037, so only its code counts.
test("[BF-LAZY] the Bike finder is a chunk of its own: its table, words and key in neither the first screen nor the Tools chunk; the first screen at or below main's figure", () => {
  const figures = measure(on);
  const first = figures.firstFiles.map((f) => text(on, f)).join('\n');
  const marks = ['copilot:bikeFinder:v1', 'Built for touring with a rack and panniers.', 'data-finder-type'];
  for (const mark of marks) expect(first.includes(mark), mark).toBe(false);
  const lazy = files(on).filter((f) => f.startsWith('assets/') && f.endsWith('.js') && !figures.firstFiles.includes(f));
  const chunk = lazy.filter((f) => marks.every((m) => text(on, f).includes(m)));
  expect(chunk.length).toBe(1);
  // the Tools chunk has the card (its line is in en-finder-link.ts only) and loads the page by a dynamic import, never with its words
  const tools = lazy.filter((f) => text(on, f).includes('A few questions about your riding'));
  expect(tools.length).toBe(1);
  expect(tools[0]).not.toBe(chunk[0]);
  expect(text(on, tools[0]!)).toContain(chunk[0]!.replace(/^assets\//, ''));
  for (const mark of marks) expect(text(on, tools[0]!).includes(mark), mark).toBe(false);
  const masked = gzipBytes(Buffer.from(figures.firstFiles.map((f) => text(on, f).replace(/-[A-Za-z0-9_-]{8}\.(js|css)/g, '-xxxxxxxx.$1')).join('\n')));
  console.log(`BF-LAZY: first screen ${figures.firstJsGzip} bytes gzipped (names masked ${masked}), lazy ${figures.lazyJsGzip}`);
  expect(masked).toBeLessThanOrEqual(140_706);
  // the finder's own chunk: within its share of the lazy total (the build's own gzip, level 9)
  expect(gzipBytes(readFileSync(join(on, chunk[0]!)))).toBeLessThanOrEqual(5_000);
});


test('[BF-OFFLINE-DATA] the detailed English buying notes are a precached file outside JavaScript', () => {
  const phrase = 'A sturdy rack: check its load limit.';
  const all = files(on).filter((f) => f.startsWith('assets/'));
  const words = all.filter((f) => /^assets\/en-finder-details-[\w-]+\.json$/.test(f));
  const reason = 'Room for a frame bag, a seat pack and a bar bag.';
  expect(all.some(f => f.endsWith('.json') && text(on, f).includes(reason))).toBe(true);
  expect(all.some(f => f.endsWith('.js') && text(on, f).includes(reason))).toBe(false);
  expect(words).toHaveLength(1);
  expect(text(on, words[0]!)).toContain(phrase);
  expect(buildJson(on).files).toHaveProperty([`/${words[0]}`]);
  expect(all.filter((f) => f.endsWith('.js') && text(on, f).includes(phrase))).toEqual([]);
});

test('[BC-OFFLINE-NOTES] routine closing notes are in the precached instruction JSON outside all scripts', () => {
  const phrase = 'Never touch the braking surface with bare or oily hands.';
  const all = files(on).filter((f) => f.startsWith('assets/'));
  const words = all.filter((f) => /^assets\/en-care-steps-[\w-]+\.json$/.test(f));
  expect(words).toHaveLength(1);
  expect(text(on, words[0]!)).toContain(phrase);
  expect(buildJson(on).files).toHaveProperty([`/${words[0]}`]);
  expect(all.filter((f) => f.endsWith('.js') && text(on, f).includes(phrase))).toEqual([]);
});


test('[BC-OFFLINE-SEARCH] all Bike care aliases are in a precached data file outside JavaScript', () => {
  const assets = files(on).filter((f) => /^assets\/en-care-search-[\w-]+\.json$/.test(f));
  expect(assets).toHaveLength(1);
  const asset = assets[0]!;
  const aliases = JSON.parse(text(on, asset)) as Record<string, string[]>;
  expect(Object.keys(aliases)).toHaveLength(62);
  expect(aliases['gears-shift-test']).toContain('ghost shift');
  expect(aliases['puncture-tube']).toContain('pinch flat');
  expect(text(on, 'offline-worker.js')).toContain('/' + asset);
  const js = files(on).filter((f) => f.startsWith('assets/') && f.endsWith('.js')).map((f) => text(on, f)).join('\n');
  expect(js).not.toContain('ghost shift');
});

test('[BC-OFFLINE-SUPPLIES] routine materials are in the precached instructions and outside JavaScript', () => {
  const phrases = ['brake cleaner, clean rag, clean gloves', "wrong oil or overfill can damage the hub"];
  const all = files(on).filter((f) => f.startsWith('assets/'));
  const words = all.filter((f) => /^assets\/en-care-steps-[\w-]+\.json$/.test(f));
  expect(words).toHaveLength(1);
  const instructions = text(on, words[0]!);
  const scripts = all.filter((f) => f.endsWith('.js')).map((f) => text(on, f)).join('\n');
  expect(buildJson(on).files).toHaveProperty([`/${words[0]}`]);
  for (const phrase of phrases) {
    expect(instructions).toContain(phrase);
    expect(scripts).not.toContain(phrase);
  }
  expect(scripts).toContain('do not open the motor or battery');
});

test('[BL-BUILD-COPY] the two language files precache assembly explanations outside JavaScript', () => {
  const built = files(on).filter((file) => file.startsWith('assets/'));
  const scripts = built.filter((file) => file.endsWith('.js'));
  for (const [prefix, phrase] of [
    ['en-learn-parts-', 'The frame comes first because it holds the bike together.'],
    ['de-learn-', 'Der Rahmen kommt zuerst, denn er hält das Fahrrad zusammen.'],
  ] as const) {
    const asset = built.find((file) => file.startsWith(`assets/${prefix}`) && file.endsWith('.json'));
    expect(asset).toBeDefined();
    expect(buildJson(on).files).toHaveProperty([`/${asset!}`]);
    expect(text(on, asset!)).toContain(phrase);
    expect(scripts.some((file) => text(on, file).includes(phrase))).toBe(false);
  }
});
