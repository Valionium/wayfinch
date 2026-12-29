import { expect, test } from '@playwright/test';
import type { Page } from '@playwright/test';
import { gpxText } from '../fixtures/gpx.ts';
import { loadApp, removeBuilds } from './helpers.ts';
import type { LoadedApp } from './helpers.ts';

let app: LoadedApp | undefined;
test.afterEach(async () => { await app?.close(); app = undefined; });
test.afterAll(() => removeBuilds());

async function openLibrary(page: Page, german = false) {
  if (german) await page.addInitScript(() => localStorage.setItem('copilot:language:v1', 'de'));
  app = await loadApp(page);
  const xml = gpxText([{ lat: 49, lon: 8, ele: 100 }, { lat: 49.1, lon: 8, ele: 200 }], 'Riverside');
  await page.locator('[data-add-route] input[type=file]').first().setInputFiles({
    name: 'weekend.gpx', mimeType: 'application/gpx+xml', buffer: Buffer.from(xml),
  });
  await expect(page.locator('[data-summary]')).toContainText('Riverside');
  const lib = page.locator('[data-library]');
  await lib.getByRole('button', { name: german ? 'Gespeicherte Reisen' : 'Saved trips', exact: true }).press('Enter');
  return lib;
}

test('[TRIP-LIBRARY] a second Enter cannot confirm deletion, Escape and Cancel restore the opener', async ({ page }) => {
  const lib = await openLibrary(page);
  const save = lib.getByRole('button', { name: 'Save current trip' });
  await save.press('Enter');
  await lib.getByLabel('Trip name').press('Enter');
  await lib.locator('.tour-entry').press('Enter');
  const remove = lib.getByRole('button', { name: 'Remove from Saved trips' });
  await remove.press('Enter');
  await page.keyboard.press('Enter');
  const confirm = lib.getByRole('button', { name: 'Remove saved copy' });
  await expect(confirm).toBeVisible();
  await expect(confirm).not.toBeFocused();
  await page.keyboard.press('Escape');
  await expect(remove).toBeFocused();
  await remove.press('Enter');
  await lib.getByRole('button', { name: 'Cancel' }).click();
  await expect(remove).toBeFocused();
  await expect(lib.locator('.tour-entry')).toContainText('Riverside');
});

test('[TRIP-LIBRARY] opening a saved trip reveals its controls, cancelling name edits restores keyboard focus', async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 640 });
  const lib = await openLibrary(page);
  const save = lib.getByRole('button', { name: 'Save current trip' });
  await save.press('Enter');
  const name = lib.getByLabel('Trip name');
  await name.press('Escape');
  await expect(save).toBeFocused();
  await save.press('Enter');
  await name.fill('N'.repeat(100));
  await name.press('Enter');
  await lib.locator('.tour-entry').press('Enter');
  const rename = lib.getByRole('button', { name: 'Rename saved trip' });
  await expect(rename).toBeVisible();
  const box = (await rename.boundingBox())!;
  expect(box.y + box.height).toBeLessThan((await page.locator('.tabs').boundingBox())!.y);
  await rename.press('Enter');
  await name.fill('Changed');
  await lib.getByRole('button', { name: 'Cancel' }).press('Enter');
  await expect(rename).toBeFocused();
  await expect(lib.locator('.tour-entry')).toContainText('N'.repeat(100));
});

test('[TRIP-LIBRARY] a double tap where the confirmation appears does not delete a saved trip', async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 640 });
  const lib = await openLibrary(page, true);
  await lib.getByRole('button', { name: 'Aktuelle Tour speichern' }).click();
  await lib.getByLabel('Name der Tour').fill('N'.repeat(100));
  await lib.getByLabel('Name der Tour').press('Enter');
  await lib.locator('.tour-entry').press('Enter');
  const remove = lib.getByRole('button', { name: 'Aus „Gespeicherte Reisen“ entfernen' });
  await remove.dblclick({ position: { x: 100, y: 8 } });
  await expect(lib.getByRole('button', { name: 'Kopie löschen' })).toBeVisible();
  await page.reload();
  await lib.getByRole('button', { name: 'Gespeicherte Reisen', exact: true }).click();
  await expect(lib.locator('.tour-entry')).toContainText('N'.repeat(100));
});
