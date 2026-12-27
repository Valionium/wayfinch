import { expect, test } from '@playwright/test';
import type { Locator, Page } from '@playwright/test';
import { loadApp, removeBuilds } from './helpers.ts';
import type { LoadedApp } from './helpers.ts';

let app: LoadedApp | undefined;
test.afterEach(async () => { await app?.close(); app = undefined; });
test.afterAll(() => removeBuilds());

async function openForm(page: Page, waitForPlace: (name: string) => Promise<void> | void = () => {}) {
  await page.route('https://geocoding-api.open-meteo.com/**', async (route) => {
    const name = new URL(route.request().url()).searchParams.get('name')!;
    await waitForPlace(name);
    const [longitude, latitude] = name === 'Heidelberg' ? [8.69, 49.4] : [8.44, 49.32];
    await route.fulfill({ json: { results: [{ name, country: 'Germany', latitude, longitude }] } });
  });
  app = await loadApp(page);
  const form = page.locator('[data-plan-ab]');
  const toggle = form.getByRole('button', { name: 'Plan from A to B' });
  await expect(toggle).toBeVisible();
  await page.evaluate(() => document.fonts.ready);
  await toggle.click();
  return form;
}

const clearOfTabs = (el: Locator) => el.evaluate((target) => {
  const box = target.getBoundingClientRect();
  const tabs = document.querySelector('nav.tabs')!.getBoundingClientRect();
  return box.top >= 0 && box.bottom <= (tabs.top || innerHeight);
});

const bikeRoute = { code: 'Ok', routes: [{ geometry: { coordinates: [[8.69, 49.4], [8.58, 49.36], [8.44, 49.32]] } }] };

test('[AB-FORM] [TRIP-ADDED-NEXT] tabbing through a plan reaches Prepare and Escape restores the opener on a second plan', async ({ page }) => {
  await page.route('https://routing.openstreetmap.de/**', (route) => route.fulfill({ json: bikeRoute }));
  const form = await openForm(page);
  const press = (key: string) => page.keyboard.press(key);
  const toggle = form.getByRole('button', { name: 'Plan from A to B' });
  await toggle.focus();
  await press('Tab');
  for (const [label, place] of [['Start', 'Heidelberg'], ['End', 'Speyer']] as const) {
    const box = form.getByRole('searchbox', { name: label });
    await expect(box).toBeFocused();
    await page.keyboard.type(place);
    await press('Tab');
    await expect(box.locator('..').getByRole('button')).toBeFocused();
    await press('Enter');
    const hit = form.getByRole('button', { name: new RegExp(place) });
    await expect(hit).toBeVisible();
    await press('Tab');
    await expect(form.getByRole('link', { name: 'GeoNames' })).toBeFocused();
    await press('Tab');
    await expect(hit).toBeFocused();
    await press('Enter');
  }
  const plan = form.getByRole('button', { name: 'Plan the route' });
  await expect(plan).toBeFocused();
  await press('Enter');
  await expect(page.locator('[data-summary]')).toContainText('Heidelberg – Speyer');
  await expect(page.locator('[data-step="getready"] h2')).toBeFocused();
  const prepare = page.locator('[data-getready] .btn-primary').first();
  await expect.poll(() => clearOfTabs(prepare)).toBe(true);
  await press('Tab');
  await expect(prepare).toBeFocused();
  await page.locator('[data-step="route"] .trip-step-change').first().press('Enter');
  await toggle.press('Enter');
  await plan.press('Enter');
  await expect(page.locator('#trip-replace-title')).toBeFocused();
  await press('Escape');
  await expect(plan).toBeFocused();
  await expect(page.locator('[data-replace]')).toHaveCount(0);
});

test('[AB-SEARCH] a slow place search cannot replace newer hits and the first result clears the bottom tabs', async ({ page }) => {
  let release!: () => void;
  const held = new Promise<void>((resolve) => { release = resolve; });
  const form = await openForm(page, (name) => name === 'Heidelberg' ? held : undefined);
  const start = form.getByRole('searchbox', { name: 'Start' });
  await expect.poll(() => clearOfTabs(start)).toBe(true);
  await start.fill('Heidelberg');
  const first = page.waitForRequest(/name=Heidelberg/);
  await start.press('Enter');
  await first;
  await start.fill('Speyer');
  await start.press('Enter');
  const hit = form.locator('.hit');
  await expect(hit).toContainText('Speyer');
  await expect.poll(() => clearOfTabs(hit)).toBe(true);
  const done = page.waitForEvent('requestfinished', (request) => request.url().includes('name=Heidelberg'));
  release();
  await done;
  await expect(start).toBeFocused();
  await expect(hit).toContainText('Speyer');
  await hit.press('Enter');
  await expect(form.locator('.tool-line')).toContainText('Speyer');
  await expect(form.getByRole('searchbox', { name: 'End' })).toBeFocused();
});

test('[AB-FORM] a delayed result respects a manual scroll while searching', async ({ page }) => {
  let release!: () => void;
  const held = new Promise<void>((resolve) => { release = resolve; });
  const form = await openForm(page, () => held);
  const start = form.getByRole('searchbox', { name: 'Start' });
  await start.fill('Heidelberg');
  await start.evaluate((el) => el.scrollIntoView({ block: 'center' }));
  await start.press('Enter');
  await expect(form.getByText('Searching…')).toBeVisible();
  expect(await page.evaluate(() => scrollY)).toBeGreaterThan(0);
  await page.mouse.wheel(0, -1000);
  await expect.poll(() => page.evaluate(() => scrollY)).toBe(0);
  release();
  await expect(form.locator('.hit')).toContainText('Heidelberg');
  expect(await page.evaluate(() => scrollY)).toBe(0);
  await expect(start).toBeFocused();
});

test('[AB-FORM] [TRIP-GPX-BAD] a second press does not duplicate a plan and a newer GPX takes precedence', async ({ page }) => {
  let release!: () => void;
  const held = new Promise<void>((resolve) => { release = resolve; });
  let plans = 0;
  await page.route('https://routing.openstreetmap.de/**', async (route) => {
    plans++;
    await held;
    await route.fulfill({ json: bikeRoute });
  });
  const form = await openForm(page);
  for (const [label, place] of [['Start', 'Heidelberg'], ['End', 'Speyer']] as const) {
    const box = form.getByRole('searchbox', { name: label });
    await box.fill(place);
    await box.press('Enter');
    await form.getByRole('button', { name: new RegExp(place) }).click();
  }
  const plan = form.getByRole('button', { name: 'Plan the route' });
  await expect(plan).toBeFocused();
  await page.keyboard.press('Enter');
  await expect(plan).toHaveAttribute('aria-disabled', 'true');
  await page.keyboard.press('Enter');
  await expect.poll(() => plans).toBe(1);
  const input = page.getByLabel('Choose a GPX file', { exact: true });
  await input.setInputFiles({ name: 'bad.gpx', mimeType: 'application/gpx+xml', buffer: Buffer.from('<gpx>') });
  await expect(page.getByRole('alert')).toContainText('did not read as a GPX');
  await expect(form.getByText('Planning…')).toHaveCount(0);
  const done = page.waitForEvent('requestfinished', (request) => request.url().includes('routed-bike'));
  release();
  await done;
  await input.setInputFiles({ name: 'New.gpx', mimeType: 'application/gpx+xml',
    buffer: Buffer.from('<gpx><rte><rtept lat="49" lon="8"/><rtept lat="49" lon="8.1"/></rte></gpx>') });
  await expect(page.locator('[data-summary]')).toContainText('New');
  await expect(page.locator('[data-replace]')).toHaveCount(0);
  expect(plans).toBe(1);
});
