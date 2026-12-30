import { expect, test } from '@playwright/test';
import { fixtureGpx } from '../fixtures/gpx.ts';
import { loadApp, removeBuilds } from './helpers.ts';
import type { LoadedApp } from './helpers.ts';

let app: LoadedApp | undefined;
test.afterEach(async () => { await app?.close(); app = undefined; });
test.afterAll(() => removeBuilds());

test('[UI-OUTCOME] an invalid GPX shows a red viewport notice and a repeated route shows a neutral one', async ({ page }) => {
  app = await loadApp(page);
  const input = page.locator('[data-add-route] input[type=file]');
  const notice = page.locator('.action-notice');
  await expect(notice).toHaveCount(0);

  await input.setInputFiles({ name: 'invalid.gpx', mimeType: 'application/gpx+xml', buffer: Buffer.from('<gpx><oops') });
  const message = page.getByRole('alert').filter({ hasText: 'did not read as a GPX' });
  await expect(message).toBeVisible();
  await expect(notice).toBeInViewport();
  await expect(notice).toHaveAttribute('data-error', 'true');
  await expect(notice).toHaveAttribute('aria-hidden', 'true');
  await expect(notice).toHaveCSS('position', 'fixed');
  const errorColour = await notice.evaluate((element) => getComputedStyle(element).borderInlineStartColor);
  await notice.evaluate((element) => element.getAnimations().forEach((animation) => animation.finish()));
  await expect(notice).toBeHidden();
  await expect(message).toBeVisible();

  const route = { name: 'loop.gpx', mimeType: 'application/gpx+xml', buffer: Buffer.from(await fixtureGpx('loop')) };
  await input.setInputFiles(route);
  await expect(page.locator('[data-summary]')).toContainText('Heilbronn loop');
  await page.getByRole('button', { name: 'Change: Route' }).click();
  await input.setInputFiles(route);
  await expect(notice).toHaveAttribute('data-notice', 'That is the route you already have. Nothing was changed.');
  await expect(notice).toBeInViewport();
  await expect(notice).not.toHaveAttribute('data-error');
  expect(await notice.evaluate((element) => getComputedStyle(element).borderInlineStartColor)).not.toBe(errorColour);
});

test('[UI-OUTCOME] the GPX error leaves the file picker visible for another attempt', async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 568 });
  app = await loadApp(page);
  const picker = page.locator('[data-add-route] .file-pick').first();
  const input = picker.locator('input');
  // The picker can be near the top edge after closing Imported GPX tracks.
  await input.focus();
  await picker.evaluate((el) => window.scrollBy(0, el.getBoundingClientRect().top - 24));
  const choice = page.waitForEvent('filechooser');
  await input.press('Enter');
  await (await choice).setFiles({ name: 'broken.gpx', mimeType: 'application/gpx+xml', buffer: Buffer.from('<') });
  const banner = page.locator('[data-add-route] .action-notice[data-error]');
  await expect(banner).toBeInViewport();
  await expect(input).toBeFocused();
  const bottom = await banner.evaluate((el) => el.getBoundingClientRect().bottom);
  expect(await picker.evaluate((el) => el.getBoundingClientRect().top)).toBeGreaterThanOrEqual(bottom);
  await expect(picker).toBeInViewport({ ratio: 1 });
});

test('[UI-OUTCOME] a rejected backup stays readable in You after its pop-up closes', async ({ page }) => {
  app = await loadApp(page, { launch: true, path: '/#/you' });
  await page.getByLabel('Choose a saved Wayfinch file').setInputFiles({
    name: 'invalid.json', mimeType: 'application/json', buffer: Buffer.from('{'),
  });
  const error = page.getByRole('alert').filter({ hasText: 'This file could not be read as JSON.' });
  const notice = error.locator('.action-notice');
  await expect(notice).toBeInViewport();
  await expect(notice).toHaveAttribute('data-error', 'true');
  await notice.evaluate((element) => element.getAnimations().forEach((animation) => animation.finish()));
  await expect(notice).toBeHidden();
  await expect(error).toContainText('Nothing was changed.');
});
