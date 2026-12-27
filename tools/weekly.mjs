import { spawnSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { chromium } from '@playwright/test';
import { startCfLike } from '../tests/e2e/server/cf-like.mjs';

const args = process.argv.slice(2);
if (args.some((arg) => !['--full', '--plan'].includes(arg))) throw new Error('npm run weekly -- [--full] [--plan]');
const full = args.includes('--full');
const repeat = full ? 20 : 1;
const count = full ? 10000 : 100;
const seed = 20261030;
const specs = [
  'route-entry', 'route-races', 'plan-races', 'library-focus', 'gpx-pick', 'gpx-progress',
  'prepare', 'offline-overview', 'action-notices', 'smoke',
].map((s) => 'app-' + s + '.spec.ts');
const groups = [
  ...['app-phone', 'app-laptop'].map((project) => ({ project, specs, repeat })),
  { project: 'app-budgets', specs: [], repeat: 1 },
];
if (args.includes('--plan')) {
  console.log(JSON.stringify({ seed, count, repeat, groups }));
  process.exit(0);
}

const root = resolve('test-results');
mkdirSync(root, { recursive: true });
const out = mkdtempSync(join(root, 'weekly-'));
const sites = mkdtempSync(join(tmpdir(), 'wf-weekly-'));
console.log('Weekly reports', out);
function run(argv, env = {}) {
  const result = spawnSync(process.execPath, argv, {
    stdio: 'inherit',
    env: { ...process.env, WAYFINCH_E2E_SITES: sites, WAYFINCH_SHARDED: '1', WAYFINCH_PHONE_APART: '0', ...env },
  });
  if (result.error) throw result.error;
  if (result.status !== 0) throw new Error('Failed: ' + argv.join(' '));
}

async function screenshots() {
  const site = await startCfLike({ dir: join(sites, 'launch') });
  try {
    const browser = await chromium.launch();
    try {
      for (const [width, height] of [[320, 568], [1280, 720]]) {
        const page = await browser.newPage({ viewport: { width, height }, locale: 'de-DE', hasTouch: width === 320 });
        await page.route(/^https:\/\//, (route) => route.abort());
        await page.goto(site.origin);
        const input = page.locator('[data-add-route] input[type=file]').first();
        await input.waitFor({ state: 'attached' });
        await page.waitForSelector('[data-add-route]:lang(de)');
        const capture = async (label) => {
          await page.evaluate(() => document.fonts.ready);
          if (await page.evaluate(() => document.documentElement.scrollWidth > innerWidth)) throw new Error('Horizontal overflow at ' + width);
          await page.screenshot({ path: join(out, width + '-' + label + '.png') });
        };
        await capture('start');
        await input.setInputFiles({ name: 'empty.gpx', mimeType: 'application/gpx+xml', buffer: Buffer.alloc(0) });
        await page.waitForSelector('[data-add-route] [role=alert]');
        await capture('error');
        await input.setInputFiles('contracts/handoff/heidelberg-strasbourg.gpx');
        await page.waitForSelector('[data-getready] [data-added]');
        await capture('ready');
        await page.close();
      }
    } finally { await browser.close(); }
  } finally { await site.close(); }
}

async function check(name, fn) {
  try { await fn(); } catch (error) {
    console.error(name, error);
    process.exitCode = 1;
  }
}

try {
  for (const variant of ['launch', 'hooks']) {
    run(['tools/build.mjs', '--launch=on', '--out=' + join(sites, variant), ...(variant === 'hooks' ? ['--test-hooks'] : [])]);
  }
  await check('screenshots', screenshots);
  for (const group of groups) {
    await check(group.project, () => {
      const report = join(out, group.project + '.json');
      run(['node_modules/@playwright/test/cli.js', 'test', ...group.specs, '--project=' + group.project,
        '--workers=1', '--repeat-each=' + group.repeat, '--reporter=list,json', '--output=' + join(out, group.project)],
      { PLAYWRIGHT_JSON_OUTPUT_NAME: report });
      const { stats } = JSON.parse(readFileSync(report, 'utf8'));
      if (!stats.expected || stats.unexpected || stats.flaky) throw new Error(JSON.stringify(stats));
    });
  }
  await check('simulator', () => run(['tools/sim.mjs', '--seed', String(seed), '--count', String(count)]));
} finally {
  rmSync(sites, { recursive: true, force: true, maxRetries: 3 });
}
