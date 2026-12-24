import { expect, test } from '@playwright/test';
import type { Page } from '@playwright/test';
import { gpxText } from '../fixtures/gpx.ts';
import { loadApp, removeBuilds } from './helpers.ts';
import type { LoadedApp } from './helpers.ts';

let app: LoadedApp | undefined;
test.afterEach(async () => { await app?.close(); app = undefined; });
test.afterAll(() => removeBuilds());

const xml = (name: string, end: number) => gpxText([{ lat: 49, lon: 8, ele: 100 }, { lat: end, lon: 8, ele: 200 }], name);
const pick = (page: Page, name: string, end: number) => page.locator('[data-add-route] input[type=file]').first()
  .setInputFiles({ name: name + '.gpx', mimeType: 'application/gpx+xml', buffer: Buffer.from(xml(name, end)) });

/** Simulate a file opened in another app whose handle is still being resolved. */
async function delayedLaunch(page: Page) {
  await page.addInitScript((text) => {
    type Launch = { files: [{ getFile: () => Promise<File> }] };
    Object.defineProperty(window, 'launchQueue', { value: { setConsumer(consume: (launch: Launch) => void) {
      consume({ files: [{ getFile: () => new Promise<File>((resolve) => {
        window.addEventListener('release-launch', () => resolve(new File([text], 'Launch.gpx')), { once: true });
        document.documentElement.dataset.launch = 'waiting';
      }) }] });
    } } });
  }, xml('Launch', 49.2));
  app = await loadApp(page);
  await expect(page.locator('html')).toHaveAttribute('data-launch', 'waiting');
}

test('[TRIP-GPX] a late file launch cannot return from Tools or replace a newer selection', async ({ page }) => {
  await delayedLaunch(page);
  await pick(page, 'Picked', 49.1);
  await expect(page.locator('[data-summary]')).toContainText('Picked');
  await page.getByRole('navigation').getByRole('link', { name: 'Tools' }).click();
  await expect(page.locator('[data-screen="tools"]')).toBeVisible();
  await page.evaluate(() => window.dispatchEvent(new Event('release-launch')));
  await expect(page).toHaveURL(/#\/tools$/);
  await page.goBack();
  await expect(page.locator('[data-summary]')).toContainText('Picked');
  await expect(page.locator('[data-replace]')).toHaveCount(0);
});

test('[TRIP-GPX] an unreadable selection also supersedes a pending file launch', async ({ page }) => {
  await delayedLaunch(page);
  await expect(page.locator('.route-reading')).toContainText('Reading the file');
  await page.locator('[data-add-route] input[type=file]').first().setInputFiles({
    name: 'bad.gpx', mimeType: 'application/gpx+xml', buffer: Buffer.from('<gpx>'),
  });
  await expect(page.getByRole('alert')).toContainText('did not read as a GPX');
  await page.evaluate(() => window.dispatchEvent(new Event('release-launch')));
  await pick(page, 'Retry', 49.1);
  await expect(page.locator('[data-summary]')).toContainText('Retry');
});

test('[TRIP-REPLACE-ASKS] a pending confirmation never retargets a different trip from another tab', async ({ page }) => {
  app = await loadApp(page);
  await pick(page, 'Original', 49.1);
  await page.getByRole('button', { name: 'Change: Route' }).click();
  await pick(page, 'Proposed', 49.2);
  const ask = page.locator('[data-replace]');
  await expect(ask).toContainText('Original');
  await expect(ask).toContainText('Proposed');
  const other = await page.context().newPage();
  await other.goto(app.origin);
  await other.getByRole('button', { name: 'Change: Route' }).click();
  await pick(other, 'Other', 49.3);
  await other.getByRole('button', { name: 'Replace route' }).click();
  await expect(page.locator('[data-summary]')).toContainText('Other');
  await expect(ask).toHaveCount(0);
  await expect(page.locator('[data-add-route] [role=alert]')).toContainText('changed in another window');
  await pick(page, 'Proposed', 49.2);
  await expect(ask).toContainText('Other');
  await ask.getByRole('button', { name: 'Cancel' }).click();
  await expect(page.locator('[data-summary]')).toContainText('Other');
});

test('[TRIP-GPX-STOPS] editing stops in a second tab invalidates the first tab’s replacement question', async ({ page }) => {
  app = await loadApp(page);
  await pick(page, 'Original', 49.1);
  await page.getByRole('button', { name: 'Change: Route' }).click();
  await pick(page, 'Proposed', 49.2);
  await expect(page.locator('[data-replace]')).toContainText('Proposed');
  const other = await page.context().newPage();
  await other.goto(app.origin);
  await other.getByRole('button', { name: 'Change: Route' }).click();
  const updated = xml('Original', 49.1).replace(/<gpx\b[^>]*>/, '$&<wpt lat="49" lon="8"><name>Water</name></wpt>');
  await other.locator('[data-add-route] input[type=file]').first().setInputFiles({
    name: 'update.gpx', mimeType: 'application/gpx+xml', buffer: Buffer.from(updated),
  });
  await other.getByRole('button', { name: 'Update stops' }).click();
  await expect(other.locator('[data-add-route]')).toContainText('Stops updated.');
  await expect(page.locator('[data-add-route] [role=alert]')).toContainText('changed in another window');
  await expect(page.locator('[data-replace]')).toHaveCount(0);
  await expect(page.locator('[data-gpx-stops]')).toContainText('My GPX stops (1)');
});

test('[TRIP-ADDED-NEXT] finishing a save respects a newer step choice', async ({ page }) => {
  app = await loadApp(page);
  await expect(page.locator('[data-add-route]')).toBeVisible();
  // The trip is already saved when the snapshot asks for its disk usage.
  await page.evaluate(() => {
    const estimate = navigator.storage.estimate.bind(navigator.storage);
    Object.defineProperty(navigator.storage, 'estimate', { configurable: true, value: () => new Promise((resolve) => {
      window.addEventListener('release-load', () => {
        Object.defineProperty(navigator.storage, 'estimate', { value: estimate });
        resolve(estimate());
      }, { once: true });
      document.documentElement.dataset.saving = 'waiting';
    }) });
  });
  await pick(page, 'First', 49.1);
  await expect(page.locator('html')).toHaveAttribute('data-saving', 'waiting');
  await page.locator('[data-step="go"] .trip-step-open').click();
  await expect(page.locator('[data-step="go"][data-open]')).toBeVisible();
  await page.evaluate(() => window.dispatchEvent(new Event('release-load')));
  await expect(page.locator('[data-summary]')).toContainText('First');
  await expect(page.locator('[data-step="go"][data-open]')).toBeVisible();
});
