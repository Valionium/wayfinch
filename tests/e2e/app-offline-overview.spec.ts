import { expect, test } from '@playwright/test';
import { goOffline, loadApp, removeBuilds, servePack, serveRainyWeather } from './helpers.ts';

test.afterAll(() => removeBuilds());

test.describe('A browser that blocks offline installation', () => {
  test.use({ serviceWorkers: 'block' });
  test('[SW-FIRST-TAKEOVER] a saved route alone cannot confirm that the app will open offline', async ({ page }) => {
    const app = await loadApp(page);
    try {
      await page.locator('[data-add-route] input[type=file]').first().setInputFiles('contracts/handoff/heidelberg-strasbourg.gpx');
      await expect(page.locator('[data-offline-item="route"] dd')).toContainText('Saved');
      await expect(page.locator('[data-offline-start]')).toContainText('Offline launch unconfirmed');
    } finally { await app.close(); }
  });
});

test('[TRIP-GETREADY] the German offline overview follows a real import, a partial download and offline reload', async ({ page }, info) => {
  test.setTimeout(120_000);
  await page.addInitScript(() => localStorage.setItem('copilot:language:v1', 'de'));
  const app = await loadApp(page, { launch: true, path: '/#/trip' });
  try {
    await servePack(page, 'heidelberg-strasbourg');
    await serveRainyWeather(page);
    const file = page.locator('[data-add-route] input[type=file]').first();
    const choose = page.waitForEvent('filechooser');
    await file.press('Enter');
    await (await choose).setFiles('contracts/handoff/heidelberg-strasbourg.gpx');
    const card = page.locator('[data-offline-status]');
    const row = (key: string) => card.locator('[data-offline-item="' + key + '"] dd');
    await expect(card).toContainText('Auf diesem Gerät');
    await expect(row('route')).toContainText('Gespeichert');
    await expect(row('places')).toContainText('Nicht geladen');
    await expect(row('weather')).toContainText('Nicht geladen');
    await expect(card.locator('[data-stored=true]')).toHaveCount(1);
    // The historical data endpoint is deliberately unavailable, like one failed step on a ride.
    await page.locator('[data-getready] .btn-primary').first().click();
    const outcome = page.locator('[data-prepare-result]');
    await expect(outcome).toBeVisible({ timeout: 75_000 });
    await outcome.getByRole('button', { name: 'Schließen' }).click();
    const check = async () => {
      for (const key of ['places', 'hours', 'weather']) await expect(row(key)).toHaveAttribute('data-stored', 'true');
      await expect(card).toContainText('Öffnungszeiten');
      expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
    };
    await check();
    await page.evaluate(async () => { await navigator.serviceWorker.ready; });
    await goOffline(page);
    const response = await page.reload({ waitUntil: 'domcontentloaded' });
    expect(response?.fromServiceWorker()).toBe(true);
    await expect(page.locator('[data-trip-loaded]')).toBeAttached();
    const step = page.locator('[data-step=getready]');
    await expect(step).toContainText('Öffnungszeiten');
    if (!await card.count()) await step.locator('.trip-step-head button').first().click();
    await check();
    await expect(page.locator('[data-offline-start]')).toHaveCount(0);
    if (info.repeatEachIndex === 0) {
      await card.scrollIntoViewIfNeeded();
      await info.attach('offline-overview', { body: await card.screenshot(), contentType: 'image/png' });
    }
  } finally { await app.close(); }
});
