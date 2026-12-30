import AxeBuilder from '@axe-core/playwright';
import { expect, test } from '@playwright/test';
import { goOffline, loadApp, preparedTrip, removeBuilds, serveRainyWeather, withStore } from './helpers.ts';
import type { StoreInPage } from './fixtures/store-page.ts';

declare const __store: StoreInPage;
test.afterAll(() => removeBuilds());
test.setTimeout(120_000);

test('[TRIP-CHANGES] a preview leaves the plan alone, a saved time updates it in place and undo clears the change', async ({ page }) => {
  const now = new Date('2026-06-09T14:00:00Z');
  await page.clock.setFixedTime(now);
  await page.addInitScript(() => localStorage.setItem('copilot:language:v1', 'de'));
  const app = await loadApp(page, { launch: true, path: '/#/trip' });
  try {
    await preparedTrip(page, 'loop', { departureDate: '2026-06-10', places: true, atMs: now.getTime() });
    await page.evaluate(async () => { await navigator.serviceWorker.ready; });
    await expect.poll(() => page.evaluate(() => !!navigator.serviceWorker.controller)).toBe(true);
    await goOffline(page);
    expect((await page.reload())?.fromServiceWorker()).toBe(true);
    await withStore(page);
    const saved = () => page.evaluate(async () => (await __store.openDb()).get('meta', 'route:plan-review-v1'));
    await expect.poll(saved, { timeout: 15_000 }).toBeTruthy();
    const before = await saved();
    const check = page.locator('[data-tour-check]');
    const card = page.locator('[data-plan-changes]');
    await check.locator('[data-start-compare] summary').click();
    await expect(check.locator('[data-preview]')).toContainText('09:15 Uhr');
    await expect(card).toHaveCount(0);
    expect(await saved()).toEqual(before);
    await check.getByRole('button', { name: 'Startzeit prüfen' }).click();
    const start = page.locator('#trip-start');
    await start.fill('09:05');
    await start.blur();
    await expect(check).toContainText('Geplanter Start 09:05 Uhr');
    await expect(card).toContainText('35 Min. später');
    await start.fill('08:30');
    await start.blur();
    await expect(check).toContainText('Geplanter Start 08:30 Uhr');
    await expect(card).toHaveCount(0);
    expect(await saved()).toEqual(before);
  } finally { await app.close(); }
});

for (const de of [true, false]) test('[TRIP-CHANGES] compare and acknowledge an offline plan, ' + (de ? 'DE' : 'EN'), async ({ page }) => {
  const now = new Date('2026-11-02T06:30:00Z');
  const errors: string[] = [];
  page.on('pageerror', e => errors.push(e.message));
  await page.clock.setFixedTime(now);
  if (de) await page.setViewportSize({ width: 320, height: 640 });
  await page.addInitScript(lang => localStorage.setItem('copilot:language:v1', lang), de ? 'de' : 'en');
  const app = await loadApp(page, { launch: true, path: '/#/trip' });
  try {
    await serveRainyWeather(page, now.getTime() - 6 * 3_600_000);
    await preparedTrip(page, 'heidelberg-strasbourg', { nights: 1, places: true, weather: true, departureDate: '2026-11-03', atMs: now.getTime() });
    await page.evaluate(async () => {
      const t = (await __store.readTrip())!;
      await __store.saveTrip({ ...t, journey: { id: 'my-trip', days: [
        { id: 'a', ride: true, night: { name: 'Camping am See', status: 'booked', bookedFor: '2026-11-03' } },
        { id: 'b', ride: true },
      ] } });
    });
    await page.evaluate(async () => { await navigator.serviceWorker.ready; });
    await expect.poll(() => page.evaluate(() => !!navigator.serviceWorker.controller)).toBe(true);
    await goOffline(page);
    expect((await page.reload())?.fromServiceWorker()).toBe(true);
    await withStore(page);
    const card = page.locator('[data-plan-changes]');
    const saved = () => page.evaluate(async () => (await __store.openDb()).get('meta', 'route:plan-review-v1'));
    await expect.poll(saved, { timeout: 15_000 }).toBeTruthy();
    const first = await saved();
    await expect(card).toHaveCount(0);

    await page.evaluate(async () => {
      const t = (await __store.readTrip())!;
      await __store.saveTrip({ ...t, startTime: '09:05', departureDate: '2026-11-02' });
      const db = await __store.openDb();
      const f = await db.get('forecast', 'current');
      for (const point of f.grid) {
        for (const h of point.hours) if (h.at.toISOString().startsWith('2026-11-03')) {
          Object.assign(h, { pp: 90, code: 63, mm: 4 });
        }
        delete point.rain15;
      }
      f.has15 = false;
      f.fetchedAt = new Date();
      await db.put('forecast', f, 'current');
    });
    await page.reload();
    await expect(card).toContainText(de ? 'Tag 2 · Regen wahrscheinlich' : 'Trip day 2 · Rain likely');
    await expect(card).toContainText(de ? 'Buchungsdatum' : 'booking date');
    await expect(card).toContainText('Camping am See');
    await expect(card).toContainText(de ? '35 Min. später' : '35 min later');
    const jacket = de ? 'Regenjacke' : 'Rain jacket';
    await expect(card).toContainText(jacket);
    await card.locator('summary').click({ timeout: 5000 });
    await expect(card.locator('details li').first()).toBeVisible();
    await expect(card.locator('li')).toHaveCount(5);
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
    const audit = await new AxeBuilder({ page }).include('[data-plan-changes]').analyze();
    expect(audit.violations.map(v => v.id)).toEqual([]);
    await card.getByRole('button', { name: de ? 'Packliste' : 'Packing list' }).click();
    const rain = page.locator('[data-packlist] [data-item=rain] input');
    await expect(rain).toBeVisible();
    await expect(rain).toBeFocused();
    if (!de) {
      const list = page.locator('[data-packlist]');
      await list.getByRole('button', { name: 'Customise' }).click();
      await list.getByRole('button', { name: 'Hide Rain jacket' }).click();
      await expect(card).toContainText('Rain jacket is hidden');
      await page.reload();
      await withStore(page);
      await card.getByRole('button', { name: 'Packing list' }).click();
      const restore = list.getByRole('button', { name: 'Show Rain jacket again' });
      await expect(restore).toBeFocused();
      await expect(rain).toBeDisabled();
      await restore.click();
      await expect(rain).toBeEnabled();
    }
    await rain.check();
    await expect(card).not.toContainText(jacket);
    await page.reload();
    await withStore(page);
    await expect(card).toContainText(de ? '35 Min. später' : '35 min later');
    await expect(card).not.toContainText(jacket);
    expect(await saved()).toEqual(first);
    await card.getByRole('button', { name: de ? 'Gesehen' : 'Got it' }).click();
    await expect(page.locator('[data-resume]')).toBeFocused();
    await expect(card).toHaveCount(0);
    expect(await saved()).not.toEqual(first);
    await page.reload();
    await page.locator('[data-tour-check]').first().waitFor();
    await expect(card).toHaveCount(0);
    expect(errors).toEqual([]);
  } finally { await app.close(); }
});
