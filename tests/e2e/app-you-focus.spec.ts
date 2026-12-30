// Sweep of 14 Nov 2026 (49, 50): focus on You never falls to the page body, and the import has its own heading.
import { readFileSync } from 'node:fs';
import { expect, test } from '@playwright/test';
import { loadApp, removeBuilds } from './helpers.ts';
import type { LoadedApp } from './helpers.ts';

let app: LoadedApp | undefined;
test.afterEach(async () => { await app?.close(); app = undefined; });
test.afterAll(() => removeBuilds());
test.use({ actionTimeout: 15_000 });
expect.configure({ timeout: 15_000 });

const bodyFocused = (page: import('@playwright/test').Page) => page.evaluate(() => document.activeElement === document.body || document.activeElement === null);

test('[YOU-FOCUS] a shortcut to a visible settings panel moves focus without moving the page', async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 720 });
  app = await loadApp(page, { launch: true, path: '/#/you' });
  const nav = page.getByRole('navigation', { name: 'Profile sections' });
  const heading = page.getByRole('heading', { name: 'Settings', exact: true });
  await expect(heading).toBeInViewport({ ratio: 1 });
  const top = await page.evaluate(() => window.scrollY);
  await nav.getByRole('button', { name: 'Settings' }).press('Enter');
  await expect(heading).toBeFocused();
  expect(await page.evaluate(() => window.scrollY)).toBe(top);
});

test('[YOU-FOCUS] the address change opens Data directly without starting an import', async ({ page }) => {
  app = await loadApp(page, { launch: true, path: '/#/you?transfer' });
  await expect(page.getByRole('heading', { name: 'Your data', exact: true })).toBeFocused();
  await expect(page.locator('[data-export-import]')).toBeInViewport();
  await expect(page.locator('#you-import')).toHaveValue('');
  await expect(page.locator('[data-import-preview]')).toHaveCount(0);
});

test('[YOU-FOCUS] shortcuts reach rider, water, settings and data on a short phone, even past a bike library', async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 640 });
  app = await loadApp(page, { launch: true, path: '/#/you' });
  const library = readFileSync(new URL('../../contracts/bike-library/sample.json', import.meta.url), 'utf8');
  await page.evaluate((rows) => { localStorage.setItem('loadcheck:bikeProfiles', rows); }, library);
  await page.reload({ waitUntil: 'domcontentloaded' });
  await expect(page.locator('.you-bike-text').first()).toBeVisible();
  const nav = page.getByRole('navigation', { name: 'Profile sections' });
  const before = page.url();
  for (const [label, heading] of [['Rider', 'Rider'], ['Water', 'Water you can carry'], ['Settings', 'Settings'], ['Data', 'Your data']] as const) {
    const button = nav.getByRole('button', { name: label, exact: true });
    await expect(button).toBeVisible();
    const box = (await button.boundingBox())!;
    expect(box.height).toBeGreaterThanOrEqual(44);
    expect(box.width).toBeGreaterThanOrEqual(44);
    await button.press('Enter');
    const target = page.getByRole('heading', { name: heading, exact: true });
    await expect(target).toBeFocused();
    await expect(target).toBeInViewport();
    await expect(page).toHaveURL(before);
  }
});

test('[YOU-RIDER] the two ride inputs fit the first view, route language is touch-sized and doubled text wraps', async ({ page }) => {
  await page.setViewportSize({ width: 360, height: 640 });
  app = await loadApp(page, { launch: true, path: '/#/you' });
  await expect(page.locator('[data-rider]')).toBeVisible();
  await page.evaluate(() => document.fonts.ready);
  const tabs = (await page.locator('nav.tabs').boundingBox())!;
  for (const field of ['#you-weight', '#you-kph']) {
    const box = (await page.locator(field).boundingBox())!;
    expect(box.y + box.height).toBeLessThanOrEqual(tabs.y);
    expect(box.height).toBeGreaterThanOrEqual(44);
  }
  const language = page.getByLabel('Language for trip planning');
  expect((await language.boundingBox())!.height).toBeGreaterThanOrEqual(44);
  await language.selectOption('de');
  await expect(page.getByLabel('Sprache für Tourplanung')).toHaveValue('de');
  await page.setViewportSize({ width: 320, height: 640 });
  await page.evaluate(() => { document.documentElement.style.fontSize = '200%'; });
  await expect(page.getByLabel('Dein Gewicht (kg)')).toBeVisible();
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(320);
});

test.describe('First visit', () => {
  test.use({ locale: 'de-AT' });
  test('[APP-TAB-LANGUAGE] follows the browser until a rider chooses a language on Trip', async ({ page }) => {
    await page.setViewportSize({ width: 320, height: 640 });
    app = await loadApp(page, { launch: true, path: '/' });
    await expect(page.getByRole('heading', { name: 'Tour', level: 1 })).toBeVisible();
    await expect(page.locator('html')).toHaveAttribute('lang', 'de');
    await page.getByRole('button', { name: 'English', exact: true }).click();
    await page.reload();
    await expect(page.getByRole('heading', { name: 'Trip', level: 1 })).toBeVisible();
    await expect(page.locator('html')).toHaveAttribute('lang', 'en');
    await page.getByRole('button', { name: 'Deutsch', exact: true }).click();
    await page.getByRole('link', { name: 'Du', exact: true }).click();
    await expect(page.getByLabel('Sprache für Tourplanung')).toHaveValue('de');
  });
});

test('[APP-TAB-LANGUAGE] German labels match the active page and persist offline', async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 640 });
  app = await loadApp(page, { launch: true, path: '/#/you' });
  await expect(page.getByRole('navigation', { name: 'Main', exact: true }).getByRole('link', { name: 'You' })).toHaveAttribute('aria-current', 'page');
  await page.getByLabel('Language for trip planning').selectOption('de');
  const nav = page.getByRole('navigation', { name: 'Hauptnavigation' });
  await expect(nav).toHaveAttribute('lang', 'de');
  await expect(nav.getByRole('link')).toHaveText(['Unterwegs', 'Tour', 'Werkzeuge', 'Du']);
  for (const [label, path] of [['Tour', 'trip'], ['Unterwegs', 'ahead'], ['Werkzeuge', 'tools'], ['Du', 'you']] as const) {
    const link = nav.getByRole('link', { name: label, exact: true });
    await link.click();
    await expect(page).toHaveURL(new RegExp(`#/${path}$`));
    await expect(link).toHaveAttribute('aria-current', 'page');
    await expect(page.getByRole('heading', { name: label, level: 1 })).toHaveAttribute('lang', 'de');
  }
  await page.evaluate(() => { document.documentElement.style.fontSize = '200%'; });
  expect(await nav.evaluate((element) => element.scrollWidth)).toBeLessThanOrEqual(320);
  await expect.poll(() => page.evaluate(() => navigator.serviceWorker.controller !== null)).toBe(true);
  await page.context().setOffline(true);
  await page.reload({ waitUntil: 'domcontentloaded' });
  await expect(nav.getByRole('link', { name: 'Du', exact: true })).toHaveAttribute('aria-current', 'page');
  await page.getByLabel('Sprache für Tourplanung').selectOption('en');
  await expect(page.getByRole('heading', { name: 'You', level: 1 })).toHaveAttribute('lang', 'en');
});

test('[YOU-FOCUS] the delete question takes the focus as it opens; Keep my data gives it back to the button', async ({ page }) => {
  app = await loadApp(page, { launch: true, path: '/#/you' });
  await expect(page.locator('[data-you-loaded]')).toBeVisible();
  const open = page.getByRole('button', { name: 'Delete Wayfinch data from this phone' });
  await open.click();
  await expect(page.locator('#del-ask')).toBeFocused();
  await page.getByRole('button', { name: 'Keep my data' }).click();
  await expect(open).toBeFocused();
  expect(await bodyFocused(page)).toBe(false);
});

test('[YOU-FOCUS] the Report a ride form takes the focus on its first field; Cancel gives it back to the button', async ({ page }) => {
  app = await loadApp(page, { launch: true, path: '/#/you' });
  await expect(page.locator('[data-you-loaded]')).toBeVisible();
  const open = page.getByRole('button', { name: 'Report a ride' });
  await open.click();
  await expect(page.locator('#ride-hours')).toBeFocused();
  await page.locator('[data-ride-form]').getByRole('button', { name: 'Cancel' }).click();
  await expect(open).toBeFocused();
});

test('[YOU-IMPORT-HEAD] the import has its own heading after the export, whose note opens on demand', async ({ page }) => {
  app = await loadApp(page, { launch: true, path: '/#/you' });
  await expect(page.locator('[data-you-loaded]')).toBeVisible();
  const heading = page.getByRole('heading', { name: 'Import from a file' });
  await expect(heading).toBeVisible();
  const exportButton = page.getByRole('button', { name: 'Export my data' });
  const help = page.getByRole('button', { name: 'What gets exported?' });
  const picker = page.getByLabel('Choose a saved Wayfinch file');
  await expect(exportButton).toBeVisible();
  await expect(help).toBeVisible();
  await expect(picker).toBeVisible();
  const headingY = (await heading.boundingBox())!.y;
  expect(headingY).toBeGreaterThan((await exportButton.boundingBox())!.y);
  expect(headingY).toBeGreaterThan((await help.boundingBox())!.y);
  expect((await picker.boundingBox())!.y).toBeGreaterThan(headingY);

  const dialog = page.getByRole('dialog', { name: 'What gets exported?' });
  await expect(dialog).toBeHidden();
  await help.click();
  await expect(dialog).toBeVisible();
  await expect(dialog).toContainText('The file includes your trip, group plan and payments, rider details, settings, water learning, tyre details, bikes, bike passports with receipts, personal gear (including photos and purchase details), trip reviews, bag setups and working bag plan.');
  await expect(dialog).toContainText('Positions and hilly water reports stay on this device.');
  await expect(dialog).toContainText('The file also includes personal riding times, maintenance records and the current trip’s battery plan, shopping list, packing list, budget and journal with photos.');
  await dialog.getByRole('button', { name: 'Close', exact: true }).click();
  await expect(help).toBeFocused();
});
