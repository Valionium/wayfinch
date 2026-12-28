import { expect, test, type Page } from '@playwright/test';
import type { StoreInPage } from './fixtures/store-page.ts';
import { goOffline, loadApp, preparedTrip, removeBuilds, withStore, type LoadedApp } from './helpers.ts';

declare const __store: StoreInPage;
test.setTimeout(120_000);
let app: LoadedApp | undefined;
test.afterEach(async () => { await app?.close(); app = undefined; });
test.afterAll(() => removeBuilds());

async function open(page: Page, de = false) {
  await page.clock.setFixedTime(new Date('2026-06-11T08:00:00Z'));
  app = await loadApp(page);
  await preparedTrip(page, 'heidelberg-strasbourg', { departureDate: '2026-06-11', nights: 3 });
  await page.evaluate(async german => {
    await __store.readSettings();
    await __store.writeSettings({ nights: 3 });
    if (german) localStorage.setItem('copilot:language:v1', 'de');
    await navigator.serviceWorker.ready;
  }, de);
  await page.goto(app.origin + '/#/trip');
  await page.reload({ waitUntil: 'domcontentloaded' });
  await expect.poll(() => page.evaluate(() => !!navigator.serviceWorker.controller)).toBe(true);
  await goOffline(page);
  await withStore(page);
  const panel = page.locator('[data-calendar]');
  await panel.locator(':scope > summary').click();
  return panel;
}

test('[TRIP-CALENDAR-USE] the same offline plan in the shop, budget, navigation, comparison, battery and old planner', async ({ page }) => {
  const panel = await open(page);
  await panel.getByRole('button', { name: 'Arrive the evening before' }).click();
  const day = panel.locator('[data-travel-day="2"]');
  await day.locator('summary').click();
  await day.getByRole('button', { name: 'Stay one more night' }).click();
  await panel.getByRole('button', { name: 'Apply plan' }).click();
  await expect(panel.getByRole('button', { name: 'Undo' })).toBeVisible();
  const show = async (name: string) => {
    const section = page.locator('[data-' + name + ']');
    await section.locator(':scope > summary').click();
    return section;
  };
  const nav = await show('nav-export');
  await expect(nav.getByLabel('Export range').locator('option')).toHaveText(['Whole trip', 'Day 2', 'Day 4', 'Day 5', 'Day 6']);
  await nav.getByLabel('Export range').selectOption({ label: 'Day 4' });
  const downloaded = page.waitForEvent('download');
  await nav.getByRole('button', { name: 'Save GPX' }).click();
  expect((await downloaded).suggestedFilename()).toBe('Wayfinch-4.gpx');
  const budget = await show('trip-budget');
  await expect(budget.locator('.cost-length')).toHaveText('6 travel days · 5 nights');
  const menu = await show('meals');
  await menu.locator('[data-menu] summary').click();
  await expect(menu.locator('[data-menu] .food-stop')).toHaveCount(6);
  await expect(menu.locator('[data-menu] .food-stop').nth(2)).toContainText('No ride planned');
  const compare = await show('variants');
  await expect(compare.locator('table')).toContainText('Travel days');
  await compare.getByRole('button', { name: 'Compare all stages' }).click();
  await expect(compare.locator('table')).toContainText('No ride planned');
  const battery = await show('battery');
  await battery.locator('[name=wh]').fill('500');
  await battery.locator('[data-battery-profile] summary').click();
  const rows = battery.locator('.eb-row').filter({ hasText: /Day \d/ });
  await expect(rows).toHaveCount(4);
  await expect(rows.nth(1)).toContainText('Day 4');
  await page.locator('[data-step=bags] .trip-step-open, [data-step=bags] .trip-step-change').first().click();
  await page.locator('[data-handoff] button').first().click();
  await expect(page.locator('[data-handoff] [role=alert]').first()).toContainText('packing list');
  expect(await page.evaluate(() => localStorage.getItem('copilot:handoff:v1'))).toBeNull();
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(page.viewportSize()!.width);
});
