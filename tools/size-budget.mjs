// Size measures of a built site (spec section 4.5). The budgets themselves are tests (plan, "Budgets as tests"); this is what they measure with.
// node tools/size-budget.mjs [dist] [--json]   gzip level 9 for each file separately.
import { existsSync, readFileSync, readdirSync } from 'node:fs';
import { join, posix, relative, resolve, sep } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { gzipSync } from 'node:zlib';
import { parseAst } from 'vite';

export const gzipBytes = (bytes) => gzipSync(bytes, { level: 9 }).length;

function walk(dir) {
  return readdirSync(dir, { withFileTypes: true, recursive: true })
    .filter((entry) => entry.isFile())
    .map((entry) => relative(dir, join(entry.parentPath, entry.name)).split(sep).join('/'))
    .sort();
}

// Walk actual static module declarations, including compact re-exports. A
// quoted example or a dynamic import does not cause a request on entry.
function scriptGraph(dist) {
  const edges = new Map();
  function dependencies(file) {
    if (edges.has(file)) return edges.get(file);
    const targets = [];
    for (const node of parseAst(readFileSync(join(dist, file), 'utf8')).body) {
      if (!['ImportDeclaration', 'ExportAllDeclaration', 'ExportNamedDeclaration'].includes(node.type)) continue;
      const path = node.source?.value;
      if (!path || !path.endsWith('.js') || !/^(\.\.?\/|\/(?!\/))/.test(path)) continue;
      targets.push(posix.resolve('/', posix.dirname(file), path).slice(1));
    }
    edges.set(file, targets);
    return targets;
  }
  return (entries, loaded = new Set()) => {
    const wanted = new Set(entries);
    for (const file of wanted) {
      for (const target of dependencies(file)) if (!loaded.has(target)) wanted.add(target);
    }
    return [...wanted].sort();
  };
}

function firstScripts(dist, trace = scriptGraph(dist)) {
  const html = readFileSync(join(dist, 'index.html'), 'utf8');
  const wanted = new Set();
  for (const m of html.matchAll(/<script[^>]*\ssrc="\/([^"]+\.js)"/g)) wanted.add(m[1]);
  for (const m of html.matchAll(/<link[^>]*rel="modulepreload"[^>]*href="\/([^"]+\.js)"/g)) wanted.add(m[1]);
  return trace(wanted);
}

/** Decision 5 of the plan: the bundled boundary file, gzipped, in bytes. Not counted as JavaScript. */
export const BOUNDARY_BUDGET = 150_000;
export const boundaryGzip = (path) => gzipBytes(readFileSync(path));

// Keep the report independent of the test assertions. No release, build or
// deploy decision reads this table. Older feature-specific limits still apply.
const limits = { first: 150_000, lazy: 260_000, tripPrep: 141_425, finder: 140_706 };
const labels = {
  first: 'First-screen JavaScript', lazy: 'Lazy JavaScript', planner: 'Bag planner',
  vendor: 'Vendor files', data: 'Data and translations', media: 'Pictures and fonts', pages: 'Pages, CSS and metadata',
};

function groupOf(file, first) {
  if (file.startsWith('tools/')) return 'planner';
  if (file.startsWith('vendor/')) return 'vendor';
  if (file.endsWith('.js')) return first.has(file) ? 'first' : 'lazy';
  if (/\.(json|txt)$/.test(file)) return 'data';
  if (/\.(woff2?|svg|png|jpg|webp|ico)$/.test(file)) return 'media';
  return 'pages';
}

// Measure only the actual worker precache. In particular, do not count a
// release manifest, an Android host association or a local test log as a download.
export function sizeReport(distDir) {
  const dist = resolve(distDir);
  const trace = scriptGraph(dist);
  const first = new Set(firstScripts(dist, trace));
  const { files: manifest } = JSON.parse(readFileSync(join(dist, 'build.json'), 'utf8'));
  const paths = new Map(walk(dist).map(file => [('/' + file).replace(/\/index\.html$/, '/'), file]));
  const sizes = url => {
    const file = paths.get(url);
    if (!file) throw new Error('Missing build file ' + url);
    const raw = readFileSync(join(dist, file));
    return { bytes: raw.length, gzip: gzipBytes(raw) };
  };
  const empty = () => ({ count: 0, bytes: 0, gzip: 0 });
  const groups = Object.fromEntries(Object.keys(labels).map(key => [key, empty()]));
  const offline = empty();
  const files = [];
  for (const url of Object.keys(manifest).sort()) {
    if (url === '/offline-worker.js' || url === '/.well-known/assetlinks.json') continue;
    const size = sizes(url);
    const group = groupOf(paths.get(url), first);
    files.push({ url, group, ...size });
    for (const total of [groups[group], offline]) {
      total.count++;
      total.bytes += size.bytes;
      total.gzip += size.gzip;
    }
  }
  // The bike finder guard masks bundler hashes. Also show the tighter
  // unmasked Trip prep guard so the global cap never overstates room to grow.
  const masked = gzipBytes(Buffer.from([...first].map(file => readFileSync(join(dist, file), 'utf8')
    .replace(/-[A-Za-z0-9_-]{8}\.(js|css)/g, '-xxxxxxxx.$1')).join('\n')));
  const headroom = {
    first: limits.first - groups.first.gzip, lazy: limits.lazy - groups.lazy.gzip,
    tripPrep: limits.tripPrep - groups.first.gzip, finder: limits.finder - masked,
  };
  // Each entry is measured from the shell alone. Shared scripts count once
  // per feature, so these rows overlap and must never be added together.
  const byUrl = new Map(files.map(file => [file.url, file]));
  const features = files.filter(f => f.group === 'lazy').map(({ url }) => {
    const scripts = trace([paths.get(url)], first).map(file => '/' + file);
    return { entry: url, scripts, gzip: scripts.reduce((sum, script) => sum + byUrl.get(script).gzip, 0) };
  });
  return { groups, offline, headroom, features, worker: sizes('/offline-worker.js'), files };
}

/** JavaScript before the first screen, and every other script, in gzipped bytes; the service worker is neither. */
export function measure(distDir) {
  const dist = resolve(distDir);
  const first = new Set(firstScripts(dist));
  let firstBytes = 0;
  let lazyBytes = 0;
  for (const file of walk(dist)) {
    if (!file.endsWith('.js') || file === 'offline-worker.js' || file.startsWith('tools/') || file.startsWith('vendor/')) continue;
    const size = gzipBytes(readFileSync(join(dist, file)));
    if (first.has(file)) firstBytes += size;
    else lazyBytes += size;
  }
  return { firstJsGzip: firstBytes, lazyJsGzip: lazyBytes, firstFiles: [...first].sort() };
}

function main(args) {
  const dist = args.find(arg => arg !== '--json') ?? fileURLToPath(new URL('../dist', import.meta.url));
  const boundaries = join(dist, 'data', 'boundaries.v1.json');
  const extra = join(dist, 'data', 'additional-countries.v1.json');
  const showBoundary = () => {
    const additional = existsSync(extra) ? boundaryGzip(extra) : 0;
    if (existsSync(boundaries)) console.log(`Boundary files: ${boundaryGzip(boundaries) + additional} bytes gzipped (budget ${BOUNDARY_BUDGET}).`);
  };
  // A standalone Vite build has no worker manifest. Keep the JS-only CLI
  // available without guessing which files would be installed for offline use.
  if (!existsSync(join(dist, 'build.json'))) {
    const figures = measure(dist);
    if (args.includes('--json')) return console.log(JSON.stringify(figures, null, 2));
    console.log(`First-screen JavaScript: ${figures.firstJsGzip} bytes gzipped in ${figures.firstFiles.length} file(s).`);
    console.log(`Lazy JavaScript: ${figures.lazyJsGzip} bytes gzipped.`);
    return showBoundary();
  }
  const report = sizeReport(dist);
  if (args.includes('--json')) console.log(JSON.stringify(report, null, 2));
  else {
    console.log('Bytes per release (gzip is a per-file estimate).');
    const line = (label, row) => console.log(label.padEnd(27), String(row.count ?? 1).padStart(4), (row.count ?? 1) === 1 ? 'file ' : 'files',
      String(row.bytes).padStart(9), 'raw', String(row.gzip).padStart(9), 'gzip');
    for (const [key, group] of Object.entries(report.groups)) line(labels[key], group);
    line('Offline precache', report.offline);
    line('Worker (separate)', report.worker);
    for (const key of ['first', 'lazy']) console.log(`${labels[key]} headroom: ${report.headroom[key]} of ${limits[key]} bytes`);
    console.log('Additional first-screen limits (bytes remaining)', report.headroom.tripPrep, 'Trip prep,', report.headroom.finder, 'bike finder (masked)');
    showBoundary();
    console.log('Lazy scripts, alone and with static dependencies after startup (gzip bytes, overlapping)');
    for (const row of report.features.sort((a, b) => b.gzip - a.gzip))
      console.log(String(report.files.find(f => f.url === row.entry).gzip).padStart(9), String(row.gzip).padStart(9), row.entry);
  }
}

if (process.argv[1] && import.meta.url === pathToFileURL(resolve(process.argv[1])).href) main(process.argv.slice(2));
