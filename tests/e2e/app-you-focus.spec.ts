// Sweep of 14 Nov 2026 (49, 50): focus on You never falls to the page body, and the import has its own heading.
import { expect, test } from '@playwright/test';
import { loadApp, removeBuilds } from './helpers.ts';
import type { LoadedApp } from './helpers.ts';

let app: LoadedApp | undefined;
test.afterEach(async () => { await app?.close(); app = undefined; });
test.afterAll(() => removeBuilds());
test.use({ actionTimeout: 15_000 });
expect.configure({ timeout: 15_000 });

const bodyFocused = (page: import('@playwright/test').Page) => page.evaluate(() => document.activeElement === document.body || document.activeElement === null);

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
  await expect(dialog).toContainText('The file includes your trip, rider details, settings, water learning, tyre details, bikes, bag setups and working bag plan.');
  await expect(dialog).toContainText('Positions and hilly water reports stay on this phone.');
  await dialog.getByRole('button', { name: 'Close', exact: true }).click();
  await expect(help).toBeFocused();
});
