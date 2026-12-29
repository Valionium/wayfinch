import { expect, test } from '@playwright/test';
import type { Page } from '@playwright/test';
import { fixtureGpx, gpxText } from '../fixtures/gpx.ts';
import { loadApp, removeBuilds, servePack } from './helpers.ts';
import type { LoadedApp } from './helpers.ts';

let app: LoadedApp | undefined;
test.afterEach(async () => { await app?.close(); app = undefined; });
test.afterAll(() => removeBuilds());

const input = (page: Page) => page.locator('[data-add-route] input[type=file]').first();
const file = (name: string, delta = 0.1) => ({
  name: name + '.gpx', mimeType: 'application/gpx+xml',
  buffer: Buffer.from(gpxText([{ lat: 49, lon: 8, ele: 100 }, { lat: 49 + delta, lon: 8, ele: 200 }], name)),
});

async function existing(page: Page) {
  app = await loadApp(page);
  await input(page).setInputFiles(file('Kept'));
  await expect(page.locator('[data-summary]')).toContainText('Kept');
  await page.getByRole('button', { name: 'Change: Route' }).click();
  await input(page).focus();
}

// Hold just the first file. Choosing a second file still goes through the real file input, parser and store.
async function delayed(page: Page) {
  await page.evaluate(() => {
    const read = File.prototype.text;
    File.prototype.text = async function () {
      const text = await read.call(this);
      if (this.name === 'Slow.gpx') {
        document.documentElement.dataset.reading = 'yes';
        await new Promise<void>((done) => window.addEventListener('release-read', () => done(), { once: true }));
      }
      return text;
    };
  });
  await input(page).setInputFiles(file('Slow', 0.2));
  await expect(page.locator('html')).toHaveAttribute('data-reading', 'yes');
  await expect(page.locator('[data-add-route]')).toContainText('Reading the file');
}

async function release(page: Page) {
  await page.evaluate(() => window.dispatchEvent(new Event('release-read')));
}

test('[TRIP-GPX] reopening the route step never takes focus back from the file picker', async ({ page }) => {
  app = await loadApp(page);
  await input(page).setInputFiles(file('Kept'));
  await expect(page.locator('[data-summary]')).toContainText('Kept');
  // Focus the picker as soon as it is attached, before the next browser paint.
  await page.evaluate(() => {
    const observer = new MutationObserver(() => {
      const picker = document.querySelector<HTMLInputElement>('[data-add-route] input[type=file]');
      if (!picker) return;
      observer.disconnect();
      picker.focus();
      requestAnimationFrame(() => requestAnimationFrame(() => requestAnimationFrame(() => {
        document.documentElement.dataset.lastFocus = document.activeElement === picker ? 'picker' : 'moved';
      })));
    });
    observer.observe(document.body, { childList: true, subtree: true });
  });
  await page.getByRole('button', { name: 'Change: Route' }).click();
  await expect(page.locator('html')).toHaveAttribute('data-last-focus', 'picker');
  await expect(input(page)).toBeFocused();
});

test('[TRIP-REPLACE-ASKS] a late file cannot replace the newer question', async ({ page }) => {
  await existing(page);
  await delayed(page);
  await input(page).setInputFiles(file('Latest', 0.3));
  const ask = page.locator('[data-replace]');
  await expect(ask).toContainText('Latest');
  await release(page);
  await expect(ask.locator('h3')).toBeFocused();
  await ask.getByRole('button', { name: 'Replace route' }).click();
  await expect(page.locator('[data-summary]')).toContainText('Latest');
  await page.reload();
  await expect(page.locator('[data-summary]')).toContainText('Latest');
});

test('[TRIP-GPX-BAD] a superseded read cannot silently create a trip after a bad file', async ({ page }) => {
  app = await loadApp(page);
  await delayed(page);
  await input(page).setInputFiles({ ...file('Bad'), buffer: Buffer.from('<gpx>') });
  await expect(page.getByRole('alert')).toContainText('did not read as a GPX');
  await release(page);
  // A turn through another tab must still find an empty trip.
  await page.getByRole('navigation').getByRole('link', { name: 'Tools' }).click();
  await expect(page.locator('[data-screen="tools"]')).toBeVisible();
  await page.goBack();
  await expect(input(page)).toBeAttached();
  await expect(page.locator('[data-summary]')).toHaveCount(0);
  await input(page).setInputFiles(file('Retry'));
  await expect(page.locator('[data-summary]')).toContainText('Retry');
});

test('[TRIP-REPLACE-ASKS] keyboard cancel and Escape return to the file picker with the trip intact', async ({ page }) => {
  await existing(page);
  for (const key of ['Enter', 'Escape']) {
    await input(page).setInputFiles(file('Alternative', 0.2));
    const ask = page.locator('[data-replace]');
    await expect(ask.locator('h3')).toBeFocused();
    if (key === 'Enter') await ask.getByRole('button', { name: 'Cancel' }).press('Enter');
    else await page.keyboard.press('Escape');
    await expect(ask).toHaveCount(0);
    await expect(input(page)).toBeFocused();
    await expect(page.locator('.file-pick')).toBeInViewport({ ratio: 1 });
    await expect(page.locator('[data-summary]')).toContainText('Kept');
  }
});

test('[TRIP-REPLACE-ASKS] a delayed confirmation respects a scroll by the rider', async ({ page }) => {
  await page.setViewportSize({ width: 360, height: 640 });
  await existing(page);
  await delayed(page);
  const position = await page.evaluate(() => { window.scrollTo(0, 0); return window.scrollY; });
  await release(page);
  const ask = page.locator('[data-replace]');
  await expect(ask).toContainText('Slow');
  await expect(input(page)).toBeFocused();
  expect(await page.evaluate(() => window.scrollY)).toBe(position);
});

test('[TRIP-ROUTE-CHOICE] German route choices and the first opened result clear the bottom tabs', async ({ page }) => {
  await page.addInitScript(() => localStorage.setItem('copilot:language:v1', 'de'));
  await page.setViewportSize({ width: 360, height: 640 });
  app = await loadApp(page);
  const saved = page.getByRole('button', { name: 'Importierte GPX-Strecken' });
  await expect(saved).toBeVisible();
  await page.evaluate(() => document.fonts.ready);
  for (const width of [320, 340, 360]) {
    await page.setViewportSize({ width, height: 640 });
    const tabs = (await page.locator('.tabs').boundingBox())!;
    const box = (await saved.boundingBox())!;
    expect(box.y + box.height, String(width)).toBeLessThanOrEqual(tabs.y);
  }
  await saved.click();
  const result = page.locator('.trip-saved-routes .muted');
  await expect(result).toBeVisible();
  await expect.poll(async () => {
    const box = (await result.boundingBox())!;
    return box.y + box.height;
  }).toBeLessThanOrEqual((await page.locator('.tabs').boundingBox())!.y);
});

test('[TRIP-GPX] first import leaves a fully visible next step in place', async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 1000 });
  app = await loadApp(page);
  await input(page).setInputFiles(file('First'));
  await expect(page.locator('[data-step="getready"] h2')).toBeFocused();
  await expect(page.locator('[data-added] .btn-primary')).toBeInViewport({ ratio: 1 });
  expect(await page.evaluate(() => window.scrollY)).toBe(0);
});

test('[TRIP-GPX] the German action stays above the tabs when the other controls finish loading', async ({ page }) => {
  await page.addInitScript(() => localStorage.setItem('copilot:language:v1', 'de'));
  await page.setViewportSize({ width: 360, height: 640 });
  app = await loadApp(page);
  await expect(page.locator('.file-pick')).toHaveText('GPX-Datei auswählen');
  await input(page).setInputFiles(file('Neckar & Wein'));
  await expect(page.locator('.trip-remove > button')).toBeVisible();
  await expect(page.locator('[data-step="getready"] h2')).toBeFocused();
  const box = (await page.locator('[data-added] .btn-primary').boundingBox())!;
  expect(box.y + box.height).toBeLessThan((await page.locator('.tabs').boundingBox())!.y);
  const help = (await page.locator('[data-added] .info-help').boundingBox())!;
  expect(help.x).toBeGreaterThanOrEqual(box.x + box.width);
  expect(Math.abs(help.y + help.height / 2 - box.y - box.height / 2)).toBeLessThan(1);
});

test('[TRIP-REPLACE-ASKS] the same coordinates with a gap have a different ride distance', async ({ page }) => {
  app = await loadApp(page);
  const points = [49, 49.05, 50, 50.05].map((lat) => ({ lat, lon: 8, ele: 100 }));
  const whole = gpxText(points, 'Continuous');
  await input(page).setInputFiles({ ...file('First'), buffer: Buffer.from(whole) });
  await expect(page.locator('[data-summary]')).toContainText('Continuous');
  await page.getByRole('button', { name: 'Change: Route' }).click();
  const split = whole.replace('Continuous', 'Split').replace('<trkpt lat="50"', '</trkseg><trkseg><trkpt lat="50"');
  await input(page).setInputFiles({ ...file('Second'), buffer: Buffer.from(split) });
  const ask = page.locator('[data-replace]');
  await expect(ask).toContainText('Split');
  await ask.getByRole('button', { name: 'Replace route' }).click();
  await expect(page.locator('[data-summary]')).toContainText('11.1 km');
  await page.reload();
  await expect(page.locator('[data-summary]')).toContainText('Split');
  const lib = page.locator('[data-library]');
  await lib.getByRole('button', { name: 'Saved trips', exact: true }).click();
  await lib.getByRole('button', { name: 'Save current trip' }).click();
  await lib.getByLabel('Trip name').press('Enter');
  await expect(lib.getByRole('alert')).toContainText('A saved GPX or trip');
  await expect(lib.getByRole('alert')).toContainText('separate GPX files');
  await expect(lib.locator('.tour-entry')).toHaveCount(0);
  await expect(page.locator('[data-summary]')).toContainText('11.1 km');
});

test('[TRIP-REPLACE-ASKS] a gap at matching coordinates starts fresh battery and shopping plans', async ({ page }) => {
  app = await loadApp(page);
  const points = [49, 49.05, 49.05, 49.1].map(lat => ({ lat, lon: 8, ele: 100 }));
  const whole = gpxText(points, 'Continuous');
  await input(page).setInputFiles({ ...file('First'), buffer: Buffer.from(whole) });
  const battery = page.locator('[data-battery]');
  const meals = page.locator('[data-meals]');
  const capacity = battery.locator('[name=wh]');
  const people = meals.locator('[name=people]');
  await battery.locator(':scope > summary').click();
  await capacity.fill('625');
  await battery.getByRole('button', { name: 'Save battery plan' }).click();
  await expect(battery.getByRole('status')).toContainText('saved');
  await meals.locator(':scope > summary').click();
  await people.fill('4');
  await meals.getByRole('button', { name: 'Save shopping list' }).click();
  await expect(meals.getByRole('status')).toContainText('saved');
  await page.getByRole('button', { name: 'Change: Route' }).click();
  const at = whole.lastIndexOf('<trkpt lat="49.05"');
  const split = (whole.slice(0, at) + '</trkseg><trkseg>' + whole.slice(at)).replace('Continuous', 'Split');
  await input(page).setInputFiles({ ...file('Second'), buffer: Buffer.from(split) });
  await page.locator('[data-replace]').getByRole('button', { name: 'Replace route' }).click();
  await expect(page.locator('[data-summary]')).toContainText('Split');
  for (const panel of [battery, meals]) {
    if (!await panel.evaluate(el => el.hasAttribute('open'))) await panel.locator(':scope > summary').click();
  }
  await expect(capacity).toHaveValue('');
  await expect(people).toHaveValue('1');
});

test('[TRIP-PREP-RESULT] delayed downloads for a replaced route cannot claim success for its successor', async ({ page }) => {
  test.setTimeout(120_000);
  app = await loadApp(page);
  let releasePack!: () => void;
  const gate = new Promise<void>((done) => { releasePack = done; });
  const pack = await servePack(page, 'loop', () => gate);
  await input(page).setInputFiles({ ...file('Old'), buffer: Buffer.from(await fixtureGpx('loop')) });
  const prepare = page.locator('[data-getready] .btn-primary').first();
  await prepare.click();
  try {
    await expect.poll(() => pack.requests.length, { timeout: 30_000 }).toBeGreaterThan(0);
    await expect(page.getByRole('progressbar')).toBeVisible();
    await prepare.click();
    await page.getByRole('button', { name: 'Change: Route' }).click();
    await input(page).setInputFiles(file('Replacement'));
    await page.getByRole('button', { name: 'Replace route' }).click();
    await expect(page.locator('[data-summary]')).toContainText('Replacement');
    expect(pack.requests).toHaveLength(1);
  } finally {
    releasePack();
  }
  await expect(page.locator('[data-getready]')).toBeVisible();
  await expect(page.getByRole('progressbar')).toHaveCount(0, { timeout: 60_000 });
  await expect(page.locator('[data-prepare-result]')).toHaveCount(0);
  await expect(prepare).toHaveText('Prepare this route');
  await expect(page.locator('[data-added]')).toContainText('Replacement');
  await page.reload();
  await expect(page.locator('[data-summary]')).toContainText('Replacement');
  await expect(prepare).toHaveText('Prepare this route');
});
