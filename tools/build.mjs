// Writes dist/: what the site serves. Spec sections 9.1, 9.5 and 9.7, Decisions 4 and 5 of sub-project 4's plan.
// node tools/build.mjs [--launch=on|off] [--out=dist] [--emergency] [--test-hooks]
// Deterministic: no dates, commit ids or absolute paths, so a merge that changes no served file changes nothing here.
import { createHash } from 'node:crypto';
import { cpSync, existsSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join, relative, resolve, sep } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { build as esbuild, transform } from 'esbuild';
import { writeBackBar, writeImprint } from './build-legal.mjs';
import bikeScript from './bike-script.cjs';
import packing from './packing-script.cjs';

const { bikeScriptOptions, photoScriptOptions, advisorScriptOptions, weightMapOptions, coloursOptions, gearOptions } = bikeScript;

const ROOT = fileURLToPath(new URL('..', import.meta.url));
// Until the launch, / serves this frozen copy of the page that went live with the first release (sub-project 6, Decision 2), so edits
// to the bag planner at public/tools/bags/ never reach riders with the switch off. A real bug before the launch is fixed in both.
const ROOT_COPY = join(ROOT, 'releases', 'load-check-root.html');
const WORKER_SOURCE = join(ROOT, 'src', 'offline-worker.ts');
const PUBLIC = join(ROOT, 'public');
const EMERGENCY_WORKER = join(ROOT, 'tools', 'emergency-worker.js');
const ASSET_LINKS_PATH = '/.well-known/assetlinks.json';

export const MAX_PRECACHED_BYTES = 2_097_152; // 2 MiB, §9.1

const sha256 = (bytes) => createHash('sha256').update(bytes).digest('hex');
const sorted = (object) => Object.fromEntries(Object.entries(object).sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0)));

/** The address the host serves a file at: `index.html` → `/`, `tools/bags/index.html` → `/tools/bags/`. */
export function canonicalPath(distPath) {
  const path = `/${distPath.split(sep).join('/').replace(/^\/+/, '')}`;
  return path.endsWith('/index.html') ? path.slice(0, -'index.html'.length) : path;
}

function listFiles(dir) {
  return readdirSync(dir, { withFileTypes: true, recursive: true })
    .filter((entry) => entry.isFile())
    .map((entry) => relative(dir, join(entry.parentPath, entry.name)).split(sep).join('/'))
    .sort();
}

function headersFile(launch, hasAssetLinks) {
  const noCache = ['/offline-worker.js', '/', '/build.json'];
  if (launch) noCache.push('/tools/bags/', '/manifest.webmanifest', '/tools/bags/bike.js', '/tools/bags/packing.js', '/tools/bags/bike-photo.js', '/tools/bags/advisor.js', '/tools/bags/weightmap.js', '/tools/bags/colours.js', '/tools/bags/font.css', '/tools/bags/gear.js', '/tools/bags/gear.css');
  const immutable = ['/assets/*', '/vendor/leaflet-1.9.4/*'];
  return [
    ...noCache.map((path) => `${path}\n  Cache-Control: no-cache\n`),
    ...immutable.map((path) => `${path}\n  Cache-Control: public, max-age=31536000, immutable\n`),
    hasAssetLinks ? `${ASSET_LINKS_PATH}\n  Content-Type: application/json\n  Cache-Control: no-cache\n` : '',
    '/*\n  Referrer-Policy: strict-origin-when-cross-origin\n',
  ].join('');
}

/**
 * Vite builds the app's shell into `outDir`. Only a build with the launch switch on ever gets here (Task 1, APP-SWITCH-OFF).
 * `testHooks` adds `window.__wf` for the browser tests (plan Decision 8); without it the hook's code is not in the build at all.
 * `plugins` are added to vite.config.ts's own: only tests pass any (APP-LAUNCH-BYTES builds with a stand-in build.config.json).
 */
export async function runVite(outDir, { testHooks = false, plugins = [] } = {}) {
  const { build } = await import('vite');
  await build({
    root: ROOT,
    configFile: join(ROOT, 'vite.config.ts'),
    logLevel: 'silent',
    // Always the production build, whatever NODE_ENV the caller runs with (a test runner sets "test"), so what is measured and
    // tested is what ships.
    mode: 'production',
    define: { __WF_TEST_HOOKS__: JSON.stringify(testHooks === true), 'process.env.NODE_ENV': JSON.stringify('production') },
    build: { outDir, emptyOutDir: true },
    plugins,
  });
}

/**
 * The bike module for the bag planner (spec section 7.4): a classic script, `window.WayfinchBike`, so the page draws the same bike as
 * the app. Only a build with the launch switch on writes it.
 */
async function compileBikeScript(options = bikeScriptOptions) {
  const result = await esbuild(options);
  return Buffer.from(result.outputFiles[0].contents);
}

async function compileWorker(buildId, precache) {
  const result = await esbuild({
    entryPoints: [WORKER_SOURCE],
    absWorkingDir: ROOT,
    bundle: true,
    write: false,
    format: 'iife', // a classic script: old pages register it with no module type (§9.5)
    target: 'es2020',
    platform: 'browser',
    charset: 'utf8',
    legalComments: 'none',
    logLevel: 'silent',
    define: { __BUILD__: JSON.stringify(buildId), __PRECACHE__: JSON.stringify(precache) },
  });
  return Buffer.from(result.outputFiles[0].contents);
}

// Signed polyline deltas in thousandths of a degree, in the file's own
// longitude, latitude order. Refuse a more precise source instead of rounding.
function packRing(ring) {
  const previous = [0, 0];
  let encoded = '';
  for (const point of ring) {
    if (point.length !== 2) throw new Error('Expected a boundary coordinate pair');
    for (let i = 0; i < 2; i++) {
      const current = Math.round(point[i] * 1000);
      if (current / 1000 !== point[i] || Math.abs(current) > (i ? 90000 : 180000))
        throw new Error('Boundary cannot be packed losslessly');
      const delta = current - previous[i];
      previous[i] = current;
      let value = delta < 0 ? -delta * 2 - 1 : delta * 2;
      while (value >= 32) {
        encoded += String.fromCharCode(95 + (value & 31));
        value >>= 5;
      }
      encoded += String.fromCharCode(63 + value);
    }
  }
  return [ring.length, encoded];
}

/**
 * Bike care's drawings (src/tools/care/pictures and parts, made by tools/care-art): each a file of its own under /assets/care/, named by
 * its id and a hash of its bytes (so the year-long cache of /assets/ never serves an old drawing), and their index at /care-pictures.json
 * (id to address), which the step view and the parts guide fetch first. No script lists them: each address in a script cost the lazy
 * JavaScript about 20 bytes gzipped (PERF-JS-LAZY). Precached with every other file.
 */
function writeCarePictures(target) {
  const index = {};
  mkdirSync(join(target, 'assets', 'care'), { recursive: true });
  for (const folder of ['pictures', 'parts']) {
    const dir = join(ROOT, 'src', 'tools', 'care', folder);
    for (const file of readdirSync(dir).filter((f) => f.endsWith('.svg')).sort()) {
      const bytes = readFileSync(join(dir, file)), id = file.slice(0, -4);
      if (index[id]) throw new Error(`Two care drawings are called ${id}.`);
      const name = `assets/care/${id}-${sha256(bytes).slice(0, 10)}.svg`;
      writeFileSync(join(target, name), bytes);
      index[id] = `/${name}`;
    }
  }
  writeFileSync(join(target, 'care-pictures.json'), `${JSON.stringify(sorted(index))}\n`);
}

/**
 * The bag planner's header and step labels are drawn in the app's own Source Sans 3 (the owner's ruling of 14 Nov 2026, "yes, make the
 * Bag planner look like Wayfinch"). The page is a file of public/ and can't know Vite's hashed names, so the launch build writes the
 * app's own @font-face rules of that family, exactly as the app's built stylesheet has them, into /tools/bags/font.css: the same
 * addresses, so the same files, precached like every file. A stylesheet without them fails the build, rather than a page that quietly
 * draws another font. A shell that loads the app from /assets/ without a stylesheet link found there fails too (review of PR 159,
 * m3); only a test's stand-in for Vite, a shell that loads nothing from /assets/, has nothing to write.
 */
export function writePageFont(target) {
  const path = join(target, 'index.html');
  const shell = existsSync(path) ? readFileSync(path, 'utf8') : '';
  const css = [...shell.matchAll(/<link\b[^>]*>/g)].map((m) => m[0])
    .filter((tag) => /\srel="stylesheet"/.test(tag))
    .map((tag) => tag.match(/\shref="\/(assets\/[^"]+\.css)"/)?.[1]).find(Boolean);
  if (!css) {
    if (shell.includes('"/assets/')) throw new Error("The app's page has no stylesheet link: the bag planner's /tools/bags/font.css can't be written.");
    return;
  }
  const rules = (readFileSync(join(target, css), 'utf8').match(/@font-face\{[^}]*\}/g) ?? []).filter((r) => /font-family:\s*"?Source Sans 3"?[;}]/.test(r));
  if (rules.length === 0) throw new Error("The app's stylesheet has no Source Sans 3: the bag planner's /tools/bags/font.css can't be written.");
  mkdirSync(join(target, 'tools', 'bags'), { recursive: true });
  writeFileSync(join(target, 'tools', 'bags', 'font.css'), `/* Wayfinch's Source Sans 3 for the bag planner: the app's own rules, written by tools/build.mjs (writePageFont). */\n${rules.join('\n')}\n`);
}

/**
 * Builds the site into `out`.
 * `extraFiles` ({ 'assets/x.js': bytes }) are written and precached like any other file; only tests use it so far.
 * `pagePath` is the page served at / with the switch off (the frozen copy); a test may build a site around another page. `vite` lets a test watch for the one step only the launch runs.
 * `testHooks` (--test-hooks) is for the browser tests only, and only with the launch switch on: the off build is never touched.
 */
export async function buildDist({ out = join(ROOT, 'dist'), launch, emergency = false, extraFiles = {}, pagePath = ROOT_COPY, vite = runVite, testHooks = false } = {}) {
  const config = JSON.parse(readFileSync(join(ROOT, 'build.config.json'), 'utf8'));
  const launchOn = launch ?? config.launch === true;
  if (testHooks && !launchOn) throw new Error('--test-hooks needs --launch=on: the build with the switch off stays what it was.');
  const target = resolve(out);
  if (ROOT.startsWith(`${target}${sep}`) || `${target}${sep}` === ROOT) throw new Error('The build would delete the repository: choose another --out.');
  rmSync(target, { recursive: true, force: true });
  mkdirSync(target, { recursive: true });

  // With the switch off the page riders see stays Load Check, at /.
  if (launchOn) {
    // The co-pilot goes to /, built by Vite; public/ (the manifest, the icons, the bag planner at /tools/bags/) is copied before packing.
    // Neither happens with the switch off, so that build stays byte for byte what it was.
    if (existsSync(PUBLIC)) cpSync(PUBLIC, target, { recursive: true });
    // These standalone pages bypass Vite. Compact only their own scripts
    // and styles, leaving the frozen planner engine and vendor files intact.
    for (const file of ['legal/theme.js', 'tools/bags/de-ui.js', 'tools/bags/gear.css',
      'tools/feedback/feedback.css', 'tools/feedback/feedback.js', 'tools/feedback/report.js']) {
      const path = join(target, file);
      const { code } = await transform(readFileSync(path, 'utf8'), {
        loader: file.endsWith('.css') ? 'css' : 'js', minify: true, target: 'es2022', charset: 'utf8', sourcefile: file,
      });
      writeFileSync(path, code);
    }
    // Only the release copy is packed. Keep the proved source file untouched.
    for (const file of ['boundaries.v1.json', 'additional-countries.v1.json']) {
      const boundary = join(target, 'data', file);
      const geographic = JSON.parse(readFileSync(boundary, 'utf8'));
      for (const area of geographic.areas) area.rings = area.rings.map(packRing);
      writeFileSync(boundary, JSON.stringify({ encoding: 'polyline3', ...geographic }));
    }
    // Keep the translator's source readable. Precache only its JSON values.
    const language = join(target, 'locales', 'de-gpx.json');
    writeFileSync(language, JSON.stringify(JSON.parse(readFileSync(language, 'utf8'))));
    const shell = mkdtempSync(join(tmpdir(), 'wf-vite-'));
    try {
      await vite(shell, { testHooks });
      cpSync(shell, target, { recursive: true });
    } finally {
      rmSync(shell, { recursive: true, force: true });
    }
    // The imprint is the bag planner's own block, taken at build time. If it can't be taken, the launch build fails (a site without its
    // imprint must not go out); nothing of the block is printed. The off build never gets here.
    writeImprint(target);
    // The one top bar of the bag planner and the legal pages (src/ui/back-bar/): /back-bar.js and /back-bar.css, precached with the rest.
    writeBackBar(target);
    // Same device-local profile editor for You and the two planning views.
    await esbuild({
      entryPoints: [join(ROOT, 'src/tools/travel-profile/profile.ts')],
      outdir: join(target, 'tools/travel-profile'), bundle: true, minify: true,
      target: 'es2022', format: 'esm', legalComments: 'inline',
    });
    // The GPS view is a foreground tool, opened by the computer. Its track,
    // position fixes and return trace never leave the active window.
    await esbuild({
      entryPoints: [join(ROOT, 'src/tools/navigation/guide.ts')],
      outdir: join(target, 'tools/navigation'), bundle: true, minify: true,
      target: 'es2022', format: 'esm', legalComments: 'inline',
    });
    // The microphone tool runs independently of the optional text model.
    // Its worker and controls are offline assets. No model ships in the app.
    await esbuild({
      entryPoints: ['voice', 'worker'].map(name => join(ROOT, 'src/tools/dictation', name + '.ts')),
      outdir: join(target, 'tools/dictation'), bundle: true, minify: true,
      target: 'es2022', format: 'esm', legalComments: 'inline',
    });
    // The pinned third-party loader is precached like Leaflet. The model
    // and WASM binary are separate, user-initiated downloads.
    const wllama = join(ROOT, 'node_modules', '@wllama', 'wllama');
    const vendor = join(target, 'vendor', 'wllama-4.1.0');
    mkdirSync(vendor, { recursive: true });
    cpSync(join(wllama, 'esm', 'index.min.js'), join(vendor, 'index.js'));
    cpSync(join(wllama, 'LICENCE'), join(vendor, 'LICENCE.txt'));
    writeCarePictures(target);
    // The app's own Source Sans 3 for the bag planner's header and step labels: /tools/bags/font.css, precached like every other file.
    writePageFont(target);
    mkdirSync(join(target, 'tools', 'bags'), { recursive: true });
    writeFileSync(join(target, 'tools', 'bags', 'packing.js'), packing.packingScript());
    writeFileSync(join(target, 'tools', 'bags', 'bike.js'), await compileBikeScript());
    // The photo colour picker, loaded only when a rider taps From a photo; precached like every other file.
    writeFileSync(join(target, 'tools', 'bags', 'gear.js'), await compileBikeScript(gearOptions));
    writeFileSync(join(target, 'tools', 'bags', 'bike-photo.js'), await compileBikeScript(photoScriptOptions));
    // The Gear advisor's search (sub-project 13), loaded only when the advisor opens; precached like every other file.
    writeFileSync(join(target, 'tools', 'bags', 'advisor.js'), await compileBikeScript(advisorScriptOptions));
    // The weight map (design of 8 Nov 2026), loaded only on the first press of Show weight map; precached like every other file.
    writeFileSync(join(target, 'tools', 'bags', 'weightmap.js'), await compileBikeScript(weightMapOptions));
    // Our own colour picker (wish 4, design of 14 Nov 2026), loaded only on the first tap of More colours; precached like every other file.
    writeFileSync(join(target, 'tools', 'bags', 'colours.js'), await compileBikeScript(coloursOptions));
  } else {
    // With the switch off the page riders see stays Load Check, at /: the frozen copy, never the bag planner being worked on.
    writeFileSync(join(target, 'index.html'), readFileSync(pagePath));
  }
  for (const [path, bytes] of Object.entries(extraFiles)) {
    mkdirSync(dirname(join(target, path)), { recursive: true });
    writeFileSync(join(target, path), bytes);
  }

  // Hash all release files for deploy checks. Android verifies its association against the host directly.
  const files = {};
  for (const file of listFiles(target)) {
    const size = statSync(join(target, file)).size;
    if (size > MAX_PRECACHED_BYTES) throw new Error(`${file} is ${size} bytes, over the 2 MiB precache limit (${MAX_PRECACHED_BYTES}).`);
    files[canonicalPath(file)] = sha256(readFileSync(join(target, file)));
  }
  const list = sorted(files);
  const buildId = sha256(JSON.stringify(list)).slice(0, 12);
  const { [ASSET_LINKS_PATH]: assetLinks, ...precache } = list;

  const worker = emergency ? readFileSync(EMERGENCY_WORKER) : await compileWorker(buildId, precache);
  writeFileSync(join(target, 'offline-worker.js'), worker);
  writeFileSync(join(target, '_headers'), headersFile(launchOn, Boolean(assetLinks)));
  writeFileSync(join(target, 'build.json'), `${JSON.stringify({
    v: 1,
    configHash: sha256(readFileSync(join(ROOT, 'wrangler.jsonc'))),
    files: sorted({ ...list, '/offline-worker.js': sha256(worker) }),
  }, null, 2)}\n`);
  return { out: target, build: buildId, precache };
}

async function main(args) {
  const value = (name) => args.find((a) => a.startsWith(`--${name}=`))?.slice(name.length + 3);
  const launch = value('launch');
  if (launch !== undefined && launch !== 'on' && launch !== 'off') throw new Error('--launch takes on or off.');
  const result = await buildDist({
    out: value('out') ?? join(ROOT, 'dist'),
    launch: launch === undefined ? undefined : launch === 'on',
    emergency: args.includes('--emergency'),
    testHooks: args.includes('--test-hooks'),
  });
  console.log(`Built ${Object.keys(result.precache).length} precached file(s), build ${result.build}${args.includes('--emergency') ? ', emergency worker' : ''}.`);
}

if (process.argv[1] && import.meta.url === pathToFileURL(resolve(process.argv[1])).href) {
  main(process.argv.slice(2)).catch((error) => {
    console.error(error.message);
    process.exitCode = 1;
  });
}
