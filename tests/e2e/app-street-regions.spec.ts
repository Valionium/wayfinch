import { test, expect } from '@playwright/test';
import { writeFileSync, mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { buildRegion, combineRegions } from '../../pipeline/street-regions.ts';
import { streetBlock, streetCells } from '../../src/core/route/street-map.ts';
import { startCfLike } from './server/cf-like.mjs';
import { goOffline, loadApp, removeBuilds } from './helpers.ts';
import { gpxText } from '../fixtures/gpx.ts';

test.afterAll(removeBuilds);

for (const coastal of [false, true]) test('[TRIP-MAP] a stage across Greenwich loads individual byte ranges, resumes and reopens offline' +
  (coastal ? ' with a verified roadless margin' : ''), async ({ page }) => {
  test.setTimeout(110_000);
  await page.setViewportSize({ width: 360, height: 760 });
  const dir = mkdtempSync(join(tmpdir(), 'wf-street-site-'));
  const app = await loadApp(page, { launch: true, path: '/#/trip' });
  const host = await startCfLike({ dir: join(dir, 'web'), streetDir: join(dir, 'streets/v1') });
  try {
    const points = [-.042, -.015, .001, .042].map((lon, km) => ({ lat: 51.492, lon, km, ele: null }));
    const keys = streetCells(points);
    const blocks = new Set(keys.map(streetBlock));
    expect(blocks.size).toBeGreaterThan(1);
    writeFileSync(join(dir, 'outline'), 'test\n1\n-.2 51.3\n-.2 51.7\n.2 51.7\n.2 51.3\n-.2 51.3\nEND\nEND');
    const latitudes = coastal ? [51.492] : [51.47, 51.492, 51.51, 51.53];
    if (coastal) expect(streetCells(points, .125).length).toBeLessThan(keys.length);
    writeFileSync(join(dir, 'ways'), latitudes.map(lat => JSON.stringify({
      properties: { highway: 'cycleway' }, geometry: { type: 'LineString', coordinates: [[-.15, lat], [.15, lat]] },
    })).join('\n'));
    await buildRegion(join(dir, 'ways'), join(dir, 'outline'), dir, 'GB', '2026-12-31');
    await combineRegions([dir], dir);
    expect((await fetch(host.origin + '/streets/v1/outline')).status).toBe(404);
    const seen: string[] = [], ranges: string[] = [];
    await page.route('**/streets/v1/**', async r => {
      const path = new URL(r.request().url()).pathname;
      const range = r.request().headers()['range'];
      seen.push(path);
      if (range) ranges.push(path + range);
      // A server ignoring Range must not turn a partial stage into a saved map.
      const options = range && ranges.length !== 2 ? { headers: { Range: range } } : {};
      const response = await fetch(host.origin + path, options);
      await r.fulfill({ status: response.status, headers: { 'Access-Control-Allow-Origin': '*' },
        body: Buffer.from(await response.arrayBuffer()) });
    });
    await page.locator('input[type=file]').first().setInputFiles({
      name: 'greenwich.gpx', mimeType: 'application/gpx+xml', buffer: Buffer.from(gpxText(points, 'Greenwich')),
    });
    const map = page.locator('[data-route-map]');
    const open = async () => {
      await map.getByText('Route map', { exact: true }).click();
      await map.locator('.wf-street-pack summary').click();
    };
    await open();
    const pack = map.locator('.wf-street-pack');
    expect(seen).toEqual([]);
    await expect(pack).toContainText('Checking and saving share approximate map areas');
    await pack.getByText('Check availability').click();
    const save = pack.getByRole('button', { name: /^Save ·/ });
    await expect(save).toBeVisible();
    expect(seen).toHaveLength(1 + blocks.size);
    expect(ranges).toHaveLength(0);
    await save.click();
    await expect(pack.getByRole('status')).toContainText('Could not load streets');
    expect(ranges).toHaveLength(2);
    await pack.getByRole('button', { name: /^Resume/ }).click();
    await expect(map.locator('.wf-saved-roads')).toBeVisible();
    expect(ranges).toHaveLength(keys.length + 1);
    expect(ranges[1]).toBe(ranges[2]);
    expect(new Set(ranges).size).toBe(keys.length);
    expect(seen.every(s => /^\/streets\/v1\/(index\.json|[0-9a-f]{64}\.(json|bin))$/.test(s))).toBe(true);
    const requests = seen.length;
    await page.evaluate(async () => { await navigator.serviceWorker.ready; });
    await expect.poll(() => page.evaluate(() => !!navigator.serviceWorker.controller)).toBe(true);
    await goOffline(page);
    await page.reload();
    await open();
    await expect(map.locator('.wf-saved-roads')).toBeVisible();
    await expect(pack.locator('summary')).toContainText('Saved');
    expect(seen).toHaveLength(requests);
  } finally {
    await host.close();
    await app.close();
    rmSync(dir, { force: true, recursive: true });
  }
});
