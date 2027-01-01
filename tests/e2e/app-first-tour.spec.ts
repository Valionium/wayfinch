import { test, expect, type Page } from '@playwright/test';
import { fixtureGpx } from '../fixtures/gpx.ts';
import { atPosition, goOffline, loadApp, preparedTrip, removeBuilds, type LoadedApp } from './helpers.ts';
import type { StoreInPage } from './fixtures/store-page.ts';

declare const __store: StoreInPage;

let app: LoadedApp | undefined;
test.afterEach(async () => { await app?.close(); app = undefined; });
test.afterAll(() => removeBuilds());
test.setTimeout(120_000);

async function start(page: Page, de: boolean, trip = true) {
  const now = new Date('2026-11-02T07:30:00Z');
  await page.clock.setFixedTime(now);
  await page.addInitScript(lang => localStorage.setItem('copilot:language:v1', lang), de ? 'de' : 'en');
  app = await loadApp(page, { launch: true, path: '/#/trip' });
  await page.evaluate(async () => { await navigator.serviceWorker.ready; });
  if (trip) {
    await preparedTrip(page, 'heidelberg-strasbourg', { nights: 3, places: true, departureDate: '2026-11-02', atMs: now.getTime() });
    await page.evaluate(async () => { await __store.readSettings(); await __store.writeSettings({ nights: 3 }); });
    await page.reload();
    await expect.poll(() => page.evaluate(() => !!navigator.serviceWorker.controller)).toBe(true);
    await goOffline(page);
  }
  await page.locator('[data-trip-loaded]').waitFor();
  return app.origin;
}

test('[TRIP-LEAVE] the step shortcut, ride and bag breakdown have separate purposes on a phone', async ({ page }) => {
  await page.setViewportSize({ width: 375, height: 760 });
  await start(page, true);
  const resume = page.locator('[data-resume]');
  await expect(resume).toContainText('Schritt 5');
  await expect(page.locator('[data-ride-now]')).toHaveText('„Unterwegs“ öffnen');
  await resume.click();
  await expect(page.locator('[data-step=go] h2')).toBeFocused();
  const pack = page.locator('[data-actual-pack]');
  const weights = pack.getByText('Volumen und Gewicht je Tasche', { exact: true });
  await expect(weights).toBeVisible();
  const first = pack.locator('[data-load-group]').first();
  await expect(first).toBeVisible();
  const values = weights.locator('..').locator('div').first();
  await expect(values).toBeHidden();
  await weights.click();
  await expect(values).toBeVisible();
  await expect(values).toContainText('kg');
  await weights.click();
  await first.locator('summary').click();
  await expect(first.locator('[data-load-item]').first()).toBeVisible();
  await expect(page.locator('[data-inspection] input')).toHaveCount(5);
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(375);
});

async function step(page: Page, name: string) {
  const block = page.locator('[data-step=' + name + ']');
  await block.waitFor();
  if (await block.getAttribute('data-open') !== 'true') await block.locator('.trip-step-open, .trip-step-change').first().click();
  await expect(block).toHaveAttribute('data-open', 'true');
  return block;
}

for (const de of [true, false]) {
  const language = de ? 'DE' : 'EN';
  test('[TRIP-ROUTE-CHOICE] ' + language + ' two equal ways to start precede optional setup, and the fields follow the route', async ({ page }) => {
    await start(page, de, false);
    const pick = page.locator('label.file-pick').first();
    const plan = page.locator('[data-plan-ab] h3 button');
    const bike = page.locator('.trip-bike');
    const details = page.locator('[data-trip-details] button[aria-expanded]').first();
    await expect(details).toHaveText(de ? 'Tempo und Übernachtungsart' : 'Pace and overnight stay');
    for (const width of [320, 360]) {
      await page.setViewportSize({ width, height: 640 });
      await page.evaluate(() => document.fonts.ready);
      for (const item of [plan, pick]) {
        await expect(item).toBeInViewport({ ratio: 1 });
        const bottom = await item.evaluate(el => el.getBoundingClientRect().bottom);
        expect(bottom).toBeLessThan((await bike.boundingBox())!.y);
        expect(bottom).toBeLessThan((await page.locator('nav.tabs').boundingBox())!.y);
      }
      const style = (el: Element) => [getComputedStyle(el).backgroundColor, getComputedStyle(el).color];
      expect(await pick.evaluate(style)).toEqual(await plan.evaluate(style));
      expect(await page.evaluate(() => window.scrollY)).toBe(0);
    }
    await plan.click();
    await expect(page.locator('#ab-from')).toBeVisible();
    await plan.click();
    await details.click();
    await expect(page.locator('#trip-start')).toBeVisible();
    await expect(page.locator('#trip-date, #trip-nights')).toHaveCount(0);
    await details.click();
    const file = (text: string) => pick.locator('input').setInputFiles({ name: 'tour.gpx', mimeType: 'application/gpx+xml', buffer: Buffer.from(text) });
    await file('not a GPX');
    await expect(page.locator('[data-step=route] [role=alert]').first()).toBeVisible();
    await file(await fixtureGpx('heidelberg-strasbourg'));
    await expect(page.locator('[data-resume]')).toBeVisible();
    await expect(details).toHaveText(de ? 'Datum und Nächte festlegen' : 'Date, nights & settings');
    await expect(page.locator('[data-trip-schedule]')).toContainText(de ? /Nacht|Nächte|Tagestour/ : /night|day ride/);
    await details.click();
    const nights = page.locator('#trip-nights');
    await nights.fill('3');
    await nights.blur();
    await expect(page.locator('[data-trip-schedule]')).toContainText(de ? '3 Nächte' : '3 nights');
    await details.click();
    await page.reload();
    await details.click();
    await expect(nights).toHaveValue('3');
    await step(page, 'route');
    await file(await fixtureGpx('loop'));
    await expect(page.locator('[data-replace]')).toBeVisible();
    await page.locator('[data-replace] button').last().click();
    await expect(page.locator('#trip-nights')).toHaveValue('3');
  });

  test('[TRIP-KIT] ' + language + ' a suggestion, insufficient usable space and an actual saved copy are distinct', async ({ page }) => {
    await start(page, de);
    await step(page, 'bags');
    const card = page.locator('[data-kit-preview]');
    await card.waitFor();
    await expect(card).toHaveAttribute('data-plan', 'suggestion');
    await expect(card.locator('strong').first()).toContainText(de ? 'Vorschlag' : 'Suggested');
    await expect(card.locator('.kit-gap')).toContainText(de ? 'Proviant' : 'Food');
    await expect(card.locator('.kit-gap')).toContainText(de ? '1,92 l' : '1.92 l');
    await expect(card.locator('.kit-meter + div')).toContainText(de ? '26,32 l nutzbar' : '26.32 l usable');
    await expect(card.locator('.kit-meter')).toHaveAttribute('data-over', 'true');
    const copy = () => page.evaluate(() => Object.keys(localStorage).filter(k => k.startsWith('loadcheck:kit-copy:')));
    await card.locator('[data-shortfall] summary').click();
    await expect(card.locator('[data-overflow-item]').first()).toBeVisible();
    expect(await copy()).toHaveLength(0);
    await card.locator('.btn-primary').click();
    await page.locator('#s3').waitFor();
    await page.locator('#backToWayfinch').click();
    await card.waitFor();
    await expect(card).toHaveAttribute('data-plan', 'saved');
    await expect(card.locator('strong').first()).toContainText(de ? 'Gespeicherter Plan' : 'Saved plan');
    expect(await copy()).toHaveLength(1);
    await page.locator('[data-trip-details] button[aria-expanded]').first().click();
    await page.locator('#trip-nights').fill('1');
    await page.locator('#trip-nights').blur();
    await expect(card).toHaveAttribute('data-plan', 'suggestion');
    expect(await copy()).toHaveLength(1);
  });

  test('[TRIP-LEAVE] ' + language + ' maintenance, packing and today’s checks stay separate, including after midnight', async ({ page }) => {
    await page.setViewportSize({ width: 320, height: 640 });
    await start(page, de);
    await expect(page.locator('[data-resume]')).toBeInViewport();
    await expect(page.locator('[data-ride-now]')).toBeInViewport();
    await expect(page.locator('[data-ride-now]')).toHaveAttribute('href', '#/ahead');
    const activeStep = page.locator('[data-resume] small');
    await expect(activeStep).toHaveText(de ? 'Losfahren' : 'Go');
    expect(await activeStep.evaluate(el => {
      const label = document.createRange();
      label.selectNodeContents(el.parentElement!.firstChild!);
      return el.getBoundingClientRect().top >= label.getBoundingClientRect().bottom;
    })).toBe(true);
    await page.locator('[data-resume]').click();
    await expect(page.locator('[data-step=go] h2')).toBeFocused();
    await expect(page.locator('[data-inspection] input:checked')).toHaveCount(0);
    await step(page, 'getready');
    const prep = page.locator('[data-prep]');
    await expect(prep.locator('[data-brake-option]')).toHaveCount(2);
    const bike = await step(page, 'bike');
    await bike.getByRole('button', { name: de ? 'Weiter zum Start' : 'Continue to departure', exact: true }).click();
    const today = page.locator('[data-inspection]');
    const jump = page.locator('[data-check-today]');
    await jump.waitFor();
    await expect(jump).toContainText('5');
    await expect(today.locator('input:checked')).toHaveCount(0);
    await jump.click();
    await expect(today.locator('input').first()).toBeFocused();
    await today.locator('input').first().check();
    await expect(jump).toContainText('4');
    await today.locator('[data-back-to-pack]').click();
    await expect(jump).toBeFocused();
    await page.reload();
    await expect(today.locator('input:checked')).toHaveCount(1);
    await page.clock.setFixedTime(new Date('2026-11-03T07:30:00Z'));
    await page.evaluate(() => document.dispatchEvent(new Event('visibilitychange')));
    await expect(today.locator('input:checked')).toHaveCount(0);
    await expect(jump).toContainText('5');
    await expect(page.locator('[data-summary] [data-trip-group]')).toHaveCount(3);
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
  });

  test('[AH-FROM-START] ' + language + ' the time states its basis until a position is confirmed', async ({ page }) => {
    const origin = await start(page, de, false);
    await preparedTrip(page, 'heidelberg-strasbourg', { nights: 3, departureDate: '2026-11-02' });
    await page.goto(origin + '/#/ahead');
    await page.reload();
    const strip = page.locator('[data-strip]');
    await strip.waitFor();
    await expect(strip.locator('[data-time-basis]')).toContainText(de ? 'Ab Etappenstart geschätzt' : 'Estimated from stage start');
    await expect(page.locator('[data-need-ready] button.btn-primary')).toHaveCount(0);
    await expect(page.locator('[data-emergency-link]')).toBeVisible();
    await page.goto(origin + '/#/trip');
    await preparedTrip(page, 'heidelberg-strasbourg', { nights: 3, places: true, departureDate: '2026-11-02' });
    await atPosition(page, 21);
    await goOffline(page);
    await page.goto(origin + '/#/ahead');
    await page.reload();
    await expect(strip).toBeVisible();
    await expect(strip.locator('[data-time-basis]')).toHaveCount(0);
  });
}
