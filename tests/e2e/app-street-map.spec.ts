import { createHash } from 'node:crypto';
import { gzipSync } from 'node:zlib';
import { expect, test } from '@playwright/test';
import { streetCells, type StreetIndex } from '../../src/core/route/street-map.ts';
import { mapSection } from '../../src/core/route/trip-map.ts';
import { gpxText } from '../fixtures/gpx.ts';
import { goOffline, loadApp, preparedTrip, removeBuilds } from './helpers.ts';

test.afterAll(removeBuilds);

test('[TRIP-MAP] a two-day loop only downloads the selected stage and restores its map when switching back offline', async ({ page }) => {
  test.setTimeout(100_000);
  const app = await loadApp(page);
  try {
    const { route } = await preparedTrip(page, 'loop', { nights: 1 });
    const first = mapSection(route, 0, route.stages[0]!.endKm);
    const keys = streetCells(first.points);
    expect(keys.length).toBeGreaterThan(0);
    const index: StreetIndex = { date: '2026-12-31', tiles: {} };
    const files = new Map<string, Buffer>();
    let total = 0;
    for (const key of keys) {
      const [x, y] = key.split(',').map(Number);
      const line = [[y! / 50, x! / 25], [(y! + .5) / 50, (x! + .5) / 25]];
      const bytes = gzipSync(JSON.stringify([[], [], [line], []]));
      const hash = createHash('sha256').update(bytes).digest('hex');
      index.tiles[key] = [bytes.length, hash];
      files.set(hash + '.bin', bytes);
      total += bytes.length;
    }
    const seen: string[] = [];
    await page.route('**/streets/v1/**', request => {
      const file = request.request().url().split('/').pop()!;
      seen.push(file);
      const headers = { 'Access-Control-Allow-Origin': '*' };
      return file === 'index.json' ? request.fulfill({ json: index, headers })
        : request.fulfill({ body: files.get(file)!, headers });
    });
    await page.goto(app.origin + '/#/trip');
    await page.reload({ waitUntil: 'domcontentloaded' });
    const map = page.locator('[data-route-map]');
    await map.getByText('Route map', { exact: true }).click();
    const select = map.getByLabel('Map section');
    const pack = map.locator('.wf-street-pack');
    await expect(pack.locator('summary')).toContainText('Choose a stage');
    await select.selectOption('1');
    await pack.locator('summary').click();
    expect(seen).toEqual([]);
    await pack.getByText('Check availability').click();
    await pack.getByText('Save · ' + total + ' bytes').click();
    await expect(map.locator('.wf-saved-roads')).toBeVisible();
    await goOffline(page);
    await select.selectOption('2');
    await expect(pack.locator('summary')).toContainText('Stage 2');
    await expect(map.locator('.wf-saved-roads')).toHaveCount(0);
    await expect(map.locator('.leaflet-container canvas')).toBeVisible();
    await select.selectOption('1');
    await expect(pack.locator('summary')).toContainText('Saved');
    await expect(map.locator('.wf-saved-roads')).toBeVisible();
    expect(seen.sort()).toEqual(['index.json', ...files.keys()].sort());
  } finally { await app.close(); }
});

test('[TRIP-MAP] a coverage gap, damaged download and full storage never replace the track or claim a saved street map', async ({ page }) => {
  test.setTimeout(100_000);
  const points = [-.732, -.714, -.701].map((lon, km) => ({ lat: 52.667, lon, km, ele: null }));
  const keys = streetCells(points);
  const bytes = gzipSync(JSON.stringify([[], [], [[[52.66, -.71], [52.68, -.715]]], []]));
  const hash = createHash('sha256').update(bytes).digest('hex');
  const index: StreetIndex = { date: '2026-12-31', tiles: {} };
  const app = await loadApp(page, { launch: true, path: '/#/trip' });
  try {
    let files = 0;
    await page.route('**/streets/v1/**', route => {
      const headers = { 'Access-Control-Allow-Origin': '*' };
      return route.request().url().endsWith('index.json') ? route.fulfill({ json: index, headers })
        : route.fulfill({ body: ++files === 1 ? Buffer.alloc(bytes.length) : bytes, headers });
    });
    await page.locator('input[type=file]').first().setInputFiles({
      name: 'stage.gpx', mimeType: 'application/gpx+xml', buffer: Buffer.from(gpxText(points, 'UK stage')),
    });
    const map = page.locator('[data-route-map]');
    await map.getByText('Route map', { exact: true }).click();
    const pack = map.locator('.wf-street-pack');
    await pack.locator('summary').click();
    await pack.getByText('Check availability').click();
    await expect(pack.getByRole('status')).toContainText('No offline streets');
    expect(files).toBe(0);
    for (const key of keys) index.tiles[key] = [bytes.length, hash];
    await pack.getByText('Check availability').click();
    await pack.getByRole('button', { name: /^Save ·/ }).click();
    await expect(pack.getByRole('status')).toContainText('Could not load streets');
    await expect(map.locator('.wf-saved-roads')).toHaveCount(0);
    await page.evaluate(() => {
      const put = IDBObjectStore.prototype.put;
      IDBObjectStore.prototype.put = function (value, key) {
        if (String(key).startsWith('route:streets:')) {
          IDBObjectStore.prototype.put = put;
          throw new DOMException('Full', 'QuotaExceededError');
        }
        return put.call(this, value, key);
      };
    });
    await pack.getByRole('button', { name: /^Resume/ }).click();
    await expect(pack.getByRole('status')).toContainText('Storage full');
    await expect(pack.locator('summary')).toContainText('Incomplete');
    await expect(map.locator('.wf-saved-roads')).toHaveCount(0);
    await expect(map.locator('.leaflet-container canvas')).toBeVisible();
    await pack.getByRole('button', { name: /^Resume/ }).click();
    await expect(map.locator('.wf-saved-roads')).toBeVisible();
    await expect(pack.locator('summary')).toContainText('Saved');
    expect(files).toBe(keys.length + 2);
  } finally { await app.close(); }
});

test('[TRIP-MAP] opt-in stage streets show exact bytes, survive interruption and an offline restart, and delete independently', async ({ page }) => {
  test.setTimeout(100_000);
  const points = [-.732, -.714, -.701].map((lon, km) => ({ lat: 52.667, lon, km, ele: null }));
  const keys = streetCells(points);
  const index: StreetIndex = { date: '2026-12-31', tiles: {} };
  const files = new Map<string, Buffer>();
  const seen: string[] = [];
  let total = 0;
  for (const [i, key] of keys.entries()) {
    const bytes = gzipSync(JSON.stringify([[], [], [[[52.66, -.71], [52.68, -.715 + i * .001]]], []]));
    const hash = createHash('sha256').update(bytes).digest('hex');
    files.set(hash + '.bin', bytes);
    index.tiles[key] = [bytes.length, hash];
    total += bytes.length;
  }
  const app = await loadApp(page, { launch: true, path: '/#/trip' });
  try {
    let unblock!: () => void;
    const held = new Promise<void>(resolve => { unblock = resolve; });
    const online: string[] = [];
    await page.route('https://tile.openstreetmap.org/**', route => {
      online.push(route.request().url());
      return route.abort();
    });
    await page.route('**/streets/v1/**', async route => {
      const file = route.request().url().split('/').pop()!;
      seen.push(file);
      if (seen.length === 3) await held;
      const headers = { 'Access-Control-Allow-Origin': '*' };
      if (file === 'index.json') return route.fulfill({ json: index, headers });
      await route.fulfill({ body: files.get(file)!, headers });
    });
    await page.locator('input[type=file]').first().setInputFiles({
      name: 'stage.gpx', mimeType: 'application/gpx+xml', buffer: Buffer.from(gpxText(points, 'UK stage')),
    });
    const map = page.locator('[data-route-map]');
    const toggle = map.getByText('Route map', { exact: true });
    const pack = map.locator('.wf-street-pack');
    await toggle.click();
    await pack.locator('summary').click();
    expect(seen).toEqual([]);
    await pack.getByText('Check availability').click();
    await expect(pack.getByRole('button')).toHaveText('Save · ' + total + ' bytes');
    expect(seen).toEqual(['index.json']);
    await pack.getByRole('button').click();
    await expect.poll(() => seen.length).toBe(3);
    await pack.getByText('Cancel').click();
    const remaining = total - index.tiles[keys[0]!]![0];
    await expect(pack.getByText('Resume · ' + remaining + ' bytes')).toBeVisible();
    unblock();
    await toggle.click();
    await toggle.click();
    await pack.locator('summary').click();
    await pack.getByText('Resume · ' + remaining + ' bytes').click();
    await expect(map.locator('.wf-saved-roads')).toBeVisible();
    expect(seen.filter(file => file === seen[1])).toHaveLength(1);
    expect(seen).toHaveLength(keys.length + 2);
    await page.evaluate(() => navigator.serviceWorker.ready.then(() => undefined));
    await goOffline(page);
    await page.reload({ waitUntil: 'domcontentloaded' });
    await toggle.click();
    await expect(map.locator('.wf-saved-roads')).toBeVisible();
    await pack.locator('summary').click();
    await pack.getByText('Hide saved map').click();
    await expect(map.locator('.wf-saved-roads')).toHaveCount(0);
    await pack.getByText('Show saved map').click();
    await expect(map.locator('.wf-saved-roads')).toBeVisible();
    await pack.getByText('Delete street map').click();
    await expect(map.locator('.wf-saved-roads')).toHaveCount(0);
    await expect(map.locator('.leaflet-container canvas')).toBeVisible();
    await toggle.click();
    await toggle.click();
    await pack.locator('summary').click();
    await expect(pack.getByText('Check availability')).toBeVisible();
    expect(online).toEqual([]);
    expect(seen).toHaveLength(keys.length + 2);
    expect(await map.evaluate(el => el.scrollWidth <= el.clientWidth)).toBe(true);
  } finally { await app.close(); }
});
