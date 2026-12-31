import AxeBuilder from '@axe-core/playwright';
import { expect, test, type Page } from '@playwright/test';
import type { StoreInPage } from './fixtures/store-page.ts';
import { goOffline, loadApp, preparedTrip, removeBuilds, withStore, type LoadedApp } from './helpers.ts';

declare const __store: StoreInPage;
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
const trip = (page: Page) => page.evaluate(async () => (await __store.readTrip())!);

test('[TRIP-CALENDAR-EDIT] finish one day earlier is a reversible preview without changing the departure', async ({ page }) => {
  const panel = await open(page);
  const before = await trip(page);
  await panel.getByRole('button', { name: /finish one day earlier/i }).click();
  await expect(panel.locator('#cal-rides')).toHaveValue('3');
  await expect(panel.locator('[data-preview]')).toContainText('3 riding days');
  expect(await trip(page)).toEqual(before);
  await panel.getByRole('button', { name: 'Apply plan' }).click();
  await expect(panel.getByRole('button', { name: 'Undo' })).toBeVisible();
  const after = await trip(page);
  expect(after.departureDate).toBe(before.departureDate);
  expect(after.route.stages).toHaveLength(3);
  expect(after.route.lengthKm).toBe(before.route.lengthKm);
  await panel.getByRole('button', { name: 'Undo' }).click();
  await expect.poll(async () => (await trip(page)).route.stages).toEqual(before.route.stages);
});

test('[TRIP-CALENDAR-EDIT] German preview and undo work offline at 320px without retiming the first ride', async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 720 });
  const panel = await open(page, true);
  const before = await trip(page);
  await panel.getByRole('button', { name: 'Am Vorabend anreisen' }).click();
  await expect(panel.locator('[data-preview]')).toContainText('5 Reisetage');
  expect((await trip(page)).journey).toEqual(before.journey);
  await panel.locator('[data-travel-day="2"] summary').click();
  await panel.getByRole('button', { name: 'Eine Nacht länger bleiben' }).click();
  await expect(panel.locator('[data-preview]')).toContainText('6 Reisetage');
  await expect(panel.locator('[data-travel-day="1"] summary')).toContainText('Tag 1 · Anreise');
  await expect(panel.locator('[data-travel-day="2"] summary')).toContainText('Tag 2 · Etappe 1');
  await expect(panel.locator('[data-travel-day="3"] summary')).toContainText('Tag 3 · Ruhetag');
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(320);
  const scan = await new AxeBuilder({ page }).include('[data-calendar]').analyze();
  expect(scan.violations.map(v => v.id)).toEqual([]);
  await panel.getByRole('button', { name: 'Plan übernehmen' }).click();
  await expect(panel.getByRole('button', { name: 'Rückgängig' })).toBeVisible();
  const after = await trip(page);
  expect(after.journey?.days?.map(d => d.ride)).toEqual([false, true, false, true, true, true]);
  expect(after.departureDate).toBe(before.departureDate);
  expect(after.route.stages.map(s => s.endKm)).toEqual(before.route.stages.map(s => s.endKm));
  await panel.getByRole('button', { name: 'Rückgängig' }).click();
  await expect.poll(async () => (await trip(page)).journey?.days).toBeUndefined();
});

test('[TRIP-CALENDAR-NOW] arrival replaces a ride, rest survives reload and both day plan and replanning use calendar dates', async ({ page }) => {
  const panel = await open(page);
  await panel.getByRole('button', { name: 'Use day 1 for arrival' }).click();
  await expect(panel.locator('[data-preview]')).toContainText('3 riding days');
  await panel.locator('[data-travel-day="2"] summary').click();
  await panel.getByRole('button', { name: 'Stay one more night' }).click();
  await panel.getByRole('button', { name: 'Return the next day' }).click();
  await panel.getByRole('button', { name: 'Apply plan' }).click();
  await expect(panel.getByRole('button', { name: 'Undo' })).toBeVisible();
  expect((await trip(page)).departureDate).toBe('2026-06-12');
  await page.clock.setFixedTime(new Date('2026-06-13T08:00:00Z'));
  await page.reload({ waitUntil: 'domcontentloaded' });
  await expect(page.locator('[data-trip-line]')).toContainText('Day 3 of 6');
  await expect(page.locator('[data-trip-schedule]')).toContainText('5 nights');
  await page.getByRole('button', { name: 'Date, nights & settings', exact: true }).click();
  await expect(panel.getByLabel('Trip start', { exact: true })).toBeVisible();
  await expect(panel.locator('[data-travel-day="3"] summary')).toContainText('Rest day');
  await expect(page.locator('#trip-nights')).toHaveCount(0);
  await page.locator('[data-day-plan] > summary').click();
  await expect(page.locator('[data-day-preview]')).toContainText('Rest day');
  await page.locator('[data-replan] > summary').click();
  await expect(page.locator('[data-replan] select').first()).toHaveValue('2');
  await expect(page.locator('[data-replan] select').first().locator('option:checked')).toContainText('Day 4');
  await page.goto(app!.origin + '/#/ahead');
  await expect(page.locator('[data-pause]')).toContainText('Rest day');
  await expect(page.locator('[data-pause]')).toContainText('14 Jun');
  await expect(page.locator('[data-card="daylight"]')).toHaveCount(0);
});

test('[TRIP-CALENDAR-EDIT] compare a fixed finish, discard, then plan an undated day ride with two transfers', async ({ page }) => {
  const panel = await open(page);
  const saved = await trip(page);
  await panel.locator('[data-travel-day="1"] summary').click();
  await panel.getByRole('button', { name: 'Stay one more night' }).click();
  await panel.getByRole('button', { name: 'Keep original end date' }).click();
  await expect(panel.locator('[data-preview]')).toContainText('4 travel days · 3 riding days · 3 nights');
  await panel.getByRole('button', { name: 'Discard' }).click();
  expect((await trip(page)).route.stages).toEqual(saved.route.stages);
  await panel.getByText('Set a different end date').click();
  await panel.locator('.cal-overview input[type=date]').fill('2026-06-15');
  await expect(panel.locator('[data-preview]')).toContainText('5 travel days · 5 riding days · 4 nights');
  await panel.getByRole('button', { name: 'Discard' }).click();
  await panel.getByLabel('Trip start').fill('');
  await panel.getByLabel('Riding days', { exact: true }).selectOption('1');
  await expect(panel.locator('[data-preview]')).toContainText('1 travel day · 1 riding day · 0 nights');
  const day = panel.locator('[data-travel-day="1"]');
  if (!await day.evaluate(el => el.hasAttribute('open'))) await day.locator('summary').click();
  await day.getByLabel('Getting there').selectOption('ferry');
  await day.getByLabel('Getting home').selectOption('bus');
  await panel.getByRole('button', { name: 'Apply plan' }).click();
  await expect(panel.getByRole('button', { name: 'Undo' })).toBeVisible();
  const t = await trip(page);
  expect(t.departureDate).toBeNull();
  expect(t.journey?.days).toEqual([{ id: expect.any(String), arriveBy: 'ferry', returnBy: 'bus', ride: true }]);
  expect(t.route.stages[0]?.endKm).toBe(saved.route.lengthKm);
});

test('[TRIP-CALENDAR-EDIT] a booked night cannot move without reviewing its dates', async ({ page }) => {
  const panel = await open(page);
  await panel.locator('[data-travel-day="2"] summary').click();
  const second = panel.locator('[data-travel-day="2"]');
  await second.getByLabel('Overnight stay').selectOption('accommodation');
  await second.getByLabel('Booked').check();
  const save = panel.getByRole('button', { name: 'Apply plan' });
  await save.click();
  await expect(panel.getByRole('button', { name: 'Undo' })).toBeVisible();
  await panel.locator('[data-travel-day="1"] summary').click();
  await panel.locator('[data-travel-day="1"]').getByRole('button', { name: 'Stay one more night' }).click();
  await expect(save).toBeDisabled();
  await expect(panel.locator('.notice')).toContainText('12 Jun 2026 → 13 Jun 2026');
  expect((await trip(page)).journey?.days?.[1]?.night?.status).toBe('booked');
  await panel.getByRole('checkbox', { name: 'I will check the affected nights' }).check();
  await save.click();
  await expect.poll(async () => (await trip(page)).journey?.days?.[2]?.night?.status).toBe('planned');
  await panel.getByRole('button', { name: 'Undo' }).click();
  await expect.poll(async () => (await trip(page)).journey?.days?.[1]?.night?.status).toBe('booked');
});
