import { expect, test } from '@playwright/test';
import { goOffline, loadApp, preparedTrip, removeBuilds, servePack, serveRainyWeather, withStore } from './helpers.ts';
import type { StoreInPage } from './fixtures/store-page.ts';

declare const __store: StoreInPage;

test.afterAll(() => removeBuilds());

for (const de of [true, false]) test('[TRIP-OFFLINE-CHECK] download one stage, measure its packs and verify without a network ' + (de ? 'DE' : 'EN'), async ({ page }) => {
  const t = (en: string, german: string) => de ? german : en;
  const errors: string[] = [];
  page.on('pageerror', e => errors.push(e.message));
  await page.setViewportSize({ width: 320, height: 640 });
  await page.addInitScript(lang => localStorage.setItem('copilot:language:v1', lang), t('en', 'de'));
  const app = await loadApp(page, { launch: true, path: '/#/trip' });
  try {
    const weather = await serveRainyWeather(page);
    const pack = await servePack(page, 'heidelberg-strasbourg');
    const trip = await preparedTrip(page, 'heidelberg-strasbourg', { nights: 3 });
    await page.evaluate(async () => { await navigator.serviceWorker.ready; });
    await page.reload();
    const step = page.locator('[data-step=getready]');
    const check = step.locator('[data-offline-status]');
    const open = async () => {
      await step.waitFor();
      if (await step.getAttribute('data-open') !== 'true') await step.locator('.trip-step-head button').first().click();
      const summary = check.locator('[data-stage-packs] summary');
      await expect(summary).toHaveText(t('Places by stage', 'Orte je Etappe'));
      if (!await check.locator('[data-stage-packs]').evaluate(e => e.hasAttribute('open'))) await summary.click();
    };
    await open();
    const unchanged = async () => {
      await withStore(page);
      expect(await page.evaluate(async () => (await __store.readTrip())!.route.stages)).toEqual(trip.route.stages);
    };
    const rows = check.locator('[data-stage-packs] li');
    await expect(rows).toHaveCount(trip.route.stages.length);
    expect(pack.requests).toEqual([]);
    const action = rows.first().getByRole('button');
    await expect(action).toContainText(t('Download', 'Laden'));
    await action.click();
    await expect(rows.first()).toContainText(t('Saved', 'Gespeichert'), { timeout: 45_000 });
    await expect(step.locator('[data-prepare-result]')).toHaveCount(0);
    await expect(rows.last().getByRole('button')).toBeVisible();
    const files = pack.requests.filter(url => url.includes('/t/'));
    expect(files.length).toBeGreaterThan(0);
    expect(files.length).toBeLessThan(pack.manifest.tiles.length);
    const bytes = pack.manifest.tiles.filter(t => files.some(f => f.endsWith('/' + t.z + '/' + t.x + '/' + t.y + '.json')))
      .reduce((n, tile) => n + (tile as typeof tile & { bytes: number }).bytes, 0);
    await expect(check.locator('[data-pack-bytes]')).toContainText(bytes.toLocaleString(t('en', 'de')));
    await expect(check.locator('[data-offline-item=places] dd')).toHaveAttribute('data-stored', 'false');
    expect(weather).toEqual([]);
    const before = [...pack.requests];
    await unchanged();
    await goOffline(page);
    await expect(rows.last().getByRole('button')).toBeDisabled();
    // The secondary CPU-throttle CDP session resets only Chromium's
    // navigator flag on navigation. Keep both network and flag offline.
    await page.addInitScript(() => Object.defineProperty(navigator, 'onLine', { value: false }));
    expect((await page.reload())?.fromServiceWorker()).toBe(true);
    expect(await page.evaluate(() => fetch('/', { method: 'HEAD', cache: 'no-store' }).then(() => false, () => true))).toBe(true);
    await open();
    await expect(rows.first()).toContainText(t('Saved', 'Gespeichert'));
    await expect(rows.last().getByRole('button')).toBeDisabled();
    await check.getByRole('button', { name: t('Check again without downloading', 'Erneut prüfen · ohne Download') }).click();
    await expect(check).toContainText(t('Checked offline', 'Offline geprüft'));
    await expect(check).toContainText(t('App files saved', 'App-Dateien gespeichert'));
    await unchanged();
    await expect(rows).toHaveCount(trip.route.stages.length);
    await expect(check).not.toContainText(t('Trip data available offline', 'Tourdaten offline verfügbar'));
    expect(pack.requests).toEqual(before);
    expect(weather).toEqual([]);
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
    expect(errors).toEqual([]);
  } finally { await app.close(); }
});
