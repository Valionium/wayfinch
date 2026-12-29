// The smoke set (plan Decision 1, spec section 11.7): a few whole paths that every browser must walk. WebKit runs only these, in
// its own CI job that never blocks a merge; Chromium runs them with the rest. Nothing here needs Chromium's own tools.
import { expect, test } from '@playwright/test';
import { fixtureGpx } from '../fixtures/gpx.ts';
import { goOffline, loadApp, preparedTrip, removeBuilds } from './helpers.ts';
import type { LoadedApp } from './helpers.ts';

let app: LoadedApp | undefined;
test.afterEach(async () => { await app?.close(); app = undefined; });
test.afterAll(() => removeBuilds());
test.setTimeout(180_000);

test('[APP-SWITCH-ON] smoke: the shell opens on Trip with its four tabs, and each tab opens', async ({ page }) => {
  app = await loadApp(page);
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('Trip');
  for (const tab of ['En route', 'Tools', 'You', 'Trip']) {
    await page.locator('nav.tabs').getByRole('link', { name: tab }).click();
    await expect(page.getByRole('heading', { level: 1 })).toHaveText(tab);
  }
});

test('[TRIP-GPX-IOS] smoke: Trip’s GPX picker names no file types (iOS greys out every .gpx otherwise), and a .gpx chosen there becomes the route', async ({ page }) => {
  app = await loadApp(page);
  const input = page.locator('[data-add-route] input[type=file]');
  expect(await input.getAttribute('accept')).toBeNull();
  await input.setInputFiles({ name: 'loop.gpx', mimeType: '', buffer: Buffer.from(await fixtureGpx('loop')) });
  await expect(page.locator('[data-summary]')).toContainText('Heilbronn loop');
});

test.describe('Trip retries when a required script is unavailable', () => {
  // Leave the script uncached, as it can be in a tab open across a release.
  test.use({ serviceWorkers: 'block' });

  test('[TRIP-REPLAN-LOAD] smoke: changing nights offline updates the trip days when the same tab reconnects', async ({ page, context }) => {
    app = await loadApp(page);
    await preparedTrip(page, 'heidelberg-strasbourg');
    await page.reload({ waitUntil: 'domcontentloaded' });
    const days = page.locator('[data-summary] .trip-days > *');
    await expect(days).toHaveCount(1);

    const scripts = /\/assets\/day-stops-[^/?]+\.js(?:\?.*)?$/;
    let blocked = true;
    let blockedRequests = 0;
    await page.route(scripts, (route) => {
      if (!blocked) return route.continue();
      blockedRequests += 1;
      return route.abort('internetdisconnected');
    });
    await page.locator('[data-trip-details]').getByRole('button', { name: 'Date, nights & settings', exact: true }).click();
    const nights = page.locator('#trip-nights');
    await expect(nights).toBeVisible();
    await goOffline(page);
    await nights.fill('1');
    await nights.blur();

    const problem = page.locator('#trip-nights-problem');
    await expect(problem).toHaveText('The days update when Wayfinch can load again.');
    await expect(nights).toHaveValue('1');
    await expect(days).toHaveCount(1);
    expect(blockedRequests).toBeGreaterThan(0);

    blocked = false;
    await context.setOffline(false);
    await expect(days).toHaveCount(2, { timeout: 15_000 });
    await expect(problem).toHaveCount(0);
    await expect(nights).toHaveValue('1');

    await nights.fill('2');
    await nights.blur();
    await expect(days).toHaveCount(3);
    await expect(problem).toHaveCount(0);
  });
});

test('[SW-MOVED-RETURN] smoke: Open the Bag planner on the moved card, then Back: the card is gone, also when the browser brings the page back from its cache', async ({ page }) => {
  app = await loadApp(page, { launch: true, path: '/' });
  await page.evaluate(() => { localStorage.clear(); localStorage.setItem('loadcheck:setups', '[]'); });
  await page.reload({ waitUntil: 'load' });
  await expect(page.locator('.moved-card')).toBeVisible();
  await page.waitForLoadState('networkidle');
  await page.evaluate(() => {
    (window as unknown as { __before: boolean }).__before = true;
    window.addEventListener('pageshow', (e) => { (window as unknown as { __restored: boolean }).__restored = e.persisted; });
  });
  await page.locator('.moved-card').getByRole('link').click();
  await page.waitForURL(/\/tools\/bags\/$/);
  await page.waitForFunction('typeof DRAFT_READY !== "undefined" && DRAFT_READY === true', undefined, { timeout: 30_000 });
  await page.locator('#backToWayfinch').click();
  await page.waitForURL((u) => u.pathname === '/', { waitUntil: 'commit' });
  await page.waitForSelector('#app .shell');
  await expect(page.locator('.moved-card')).toHaveCount(0);
  // Whether this browser kept the page in its cache (WebKit's job log says): the card is gone either way.
  console.log(`SW-MOVED-RETURN restored from the cache: ${await page.evaluate(() => (window as unknown as { __before?: boolean }).__before === true)}`);
});

test('[FLOW-FLIGHT] smoke: a prepared trip opens offline on Ahead, with its six cards and Emergency', async ({ page }) => {
  app = await loadApp(page);
  await preparedTrip(page, 'heidelberg-strasbourg', { departureDate: new Date().toISOString().slice(0, 10), places: true });
  await page.evaluate(async () => { await navigator.serviceWorker.ready; });
  await page.reload({ waitUntil: 'domcontentloaded' });
  await expect.poll(() => page.evaluate(() => navigator.serviceWorker.controller !== null)).toBe(true);
  await goOffline(page);
  await page.goto(`${app.origin}/#/ahead`, { waitUntil: 'domcontentloaded' });
  await expect(page.locator('.ahead[data-ahead]')).toBeVisible();
  await page.locator('.ah-chips').getByRole('button', { name: 'Emergency', exact: true }).click();
  await page.locator('#chip-emergency').getByRole('button', { name: 'Call 112' }).click();   // it asks first (AH-CALL-CONFIRM)
  await expect(page.locator('#chip-emergency').getByRole('link', { name: 'Call 112 now' })).toHaveAttribute('href', 'tel:112');
});

test('[LC-GLIDE] smoke: Tools to the bag planner and Back to Wayfinch, by the rider\'s taps, with no page error (WebKit has the transition too)', async ({ page }) => {
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(String(e)));
  app = await loadApp(page, { launch: true, path: '/#/tools' });
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('Tools');
  for (let i = 0; i < 2; i += 1) {
    await page.locator('main[data-screen="tools"] a[href="/tools/bags/#ride"]').click();
    await page.waitForURL(/\/tools\/bags\/$/);
    await page.waitForFunction('typeof DRAFT_READY !== "undefined" && DRAFT_READY === true');
    await page.locator('#backToWayfinch').click();
    await page.waitForURL(`${app.origin}/#/tools`);
    await expect(page.getByRole('heading', { level: 1 })).toHaveText('Tools');
  }
  expect(errors).toEqual([]);
});
