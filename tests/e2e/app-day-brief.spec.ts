import AxeBuilder from '@axe-core/playwright';
import { expect, test } from '@playwright/test';
import { atPosition, goOffline, loadApp, preparedTrip, removeBuilds, serveRainyWeather, withStore } from './helpers.ts';
import type { StoreInPage } from './fixtures/store-page.ts';

declare const __store: StoreInPage;
test.afterAll(() => removeBuilds());
test.setTimeout(120_000);

for (const de of [true, false]) test('[AH-DAY-BRIEF] start a prepared day offline without requesting GPS, ' + (de ? 'DE' : 'EN'), async ({ page }) => {
  const errors: string[] = [];
  page.on('pageerror', e => errors.push(e.message));
  const now = new Date('2026-11-02T06:30:00Z');
  await page.clock.setFixedTime(now);
  if (de) await page.setViewportSize({ width: 320, height: 640 });
  await page.addInitScript(lang => {
    localStorage.setItem('copilot:language:v1', lang);
    const gps = () => {
      sessionStorage.setItem('test:gps-requested', 'yes');
      throw Error('unexpected GPS request');
    };
    Object.assign(navigator.geolocation, { getCurrentPosition: gps, watchPosition: gps });
  }, de ? 'de' : 'en');
  const app = await loadApp(page, { launch: true, path: '/#/trip' });
  try {
    await serveRainyWeather(page, now.getTime());
    await preparedTrip(page, 'heidelberg-strasbourg', { nights: 3, places: true, weather: true, departureDate: '2026-11-02', atMs: now.getTime() });
    await page.evaluate(async () => {
      const t = (await __store.readTrip())!;
      await __store.saveTrip({ ...t, journey: { id: 'local', days: t.route.stages.map((_, i) => ({
        id: 'd' + i, ride: true, ...(i ? {} : { night: { name: 'Camping am See', status: 'booked', bookedFor: '2026-11-02' } }),
      })) } });
      await navigator.serviceWorker.ready;
    });
    await expect.poll(() => page.evaluate(() => !!navigator.serviceWorker.controller)).toBe(true);
    await page.goto(app.origin + (de ? '/' : '/#/ahead'));
    await goOffline(page);
    expect((await page.reload())?.fromServiceWorker()).toBe(true);
    const plan = page.locator('[data-day-brief]');
    const start = plan.getByRole('button', { name: de ? 'Tag starten' : 'Start day', exact: true });
    await expect(start).toBeVisible();
    await expect(plan).toContainText('Camping am See');
    await expect(plan).toContainText(de ? 'Guten Morgen' : 'Good morning');
    await expect(plan).toContainText(/\d+ km/);
    await expect(plan).toContainText(de ? 'Fahrzeit' : 'riding');
    await expect(plan).toContainText(de ? /Gewitter/ : /thunder/i);
    await expect(plan.locator('.ah-stamp')).toContainText(de ? 'hier' : 'here');
    await expect(plan).not.toContainText(de ? 'Empfohlene Abfahrt' : 'Suggested departure');
    await expect(plan.locator('.btn-primary')).toHaveCount(1);
    await expect(plan.locator('[data-card=weather]')).toHaveCount(1);
    await expect(page.locator('[data-card=weather]')).toHaveCount(1);
    await expect(page.locator('[data-emergency-link]')).toBeVisible();
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
    const audit = await new AxeBuilder({ page }).include('[data-day-brief]').analyze();
    expect(audit.violations.map(v => v.id)).toEqual([]);
    expect(await plan.locator('button').evaluateAll(buttons => buttons.every(b => b.getBoundingClientRect().height >= 44))).toBe(true);
    await plan.locator('footer .ah-day-hint').click();
    await expect(page.locator('#card-daylight .ah-toggle')).toHaveAttribute('aria-expanded', 'true');
    await expect(page.locator('#card-daylight .ah-toggle')).toBeFocused();
    await start.click();
    await expect(page.locator('[data-update-position]')).toBeFocused();
    await expect(start).toBeHidden();
    expect(await page.evaluate(() => sessionStorage.getItem('test:gps-requested'))).toBeNull();
    await withStore(page);
    expect(await page.evaluate(async () => (await __store.readInputs(new Date()))!.positions)).toHaveLength(0);
    await page.reload();
    await plan.getByRole('button', { name: de ? 'Tagesplan anzeigen' : 'Show day plan' }).click();
    await expect(start).toBeVisible();
    await start.click();
    await page.clock.setFixedTime(new Date('2026-11-03T06:30:00Z'));
    await page.reload();
    await expect(start).toBeVisible();
    await expect(plan).not.toContainText('Camping am See');
    await withStore(page);
    await atPosition(page, 95);
    await page.reload();
    await expect(page.locator('[data-strip]')).toBeVisible();
    await expect(plan).toHaveCount(0);
    await expect(page.locator('[data-card=weather]')).toBeVisible();
    expect(errors).toEqual([]);
  } finally { await app.close(); }
});

test('[AH-DAY-BRIEF] on a calm morning Start day clears the navigation on a 320 px phone', async ({ page }) => {
  const now = new Date('2026-11-02T06:30:00Z');
  await page.clock.setFixedTime(now);
  await page.setViewportSize({ width: 320, height: 640 });
  await page.addInitScript(() => localStorage.setItem('copilot:language:v1', 'de'));
  const app = await loadApp(page, { launch: true, path: '/#/trip' });
  try {
    // Both wet periods are in the past.
    await serveRainyWeather(page, now.getTime() - 6 * 3_600_000);
    await preparedTrip(page, 'heidelberg-strasbourg', { nights: 3, places: true, weather: true, departureDate: '2026-11-02', atMs: now.getTime() });
    await page.goto(app.origin + '/#/ahead');
    const plan = page.locator('[data-day-brief]');
    await expect(plan).toContainText('Empfohlene Abfahrt um 08:30 Uhr');
    const start = plan.getByRole('button', { name: 'Tag starten' });
    expect(await start.evaluate(async button => {
      await document.fonts.ready;
      const { x, width, bottom } = button.getBoundingClientRect();
      return document.elementFromPoint(x + width / 2, bottom - 2) === button;
    })).toBe(true);
    await plan.getByRole('button', { name: /Wasserstelle/ }).click();
    await expect(page.locator('#card-water .ah-toggle')).toBeFocused();
    await expect(page.locator('#card-water .ah-toggle')).toHaveAttribute('aria-expanded', 'true');
  } finally { await app.close(); }
});
