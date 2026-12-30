import { expect, test, type Page } from '@playwright/test';
import { goOffline, loadApp, preparedTrip, removeBuilds, serveRainyWeather, withStore } from './helpers.ts';
import type { StoreInPage } from './fixtures/store-page.ts';

declare const __store: StoreInPage;
test.afterAll(() => removeBuilds());
test.setTimeout(120_000);

async function overview(page: Page) {
  const step = page.locator('[data-step=getready]');
  await step.waitFor();
  if (await step.getAttribute('data-open') !== 'true') await step.locator('.trip-step-head button').first().click();
  return step.locator('[data-offline-status]');
}

test('[TRIP-OFFLINE-CHECK] a local check survives flight mode and notices partial loss after preparation', async ({ page }) => {
  const errors: string[] = [];
  page.on('pageerror', e => errors.push(e.message));
  const now = new Date('2026-11-02T07:30:00Z');
  await page.clock.setFixedTime(now);
  await page.setViewportSize({ width: 320, height: 640 });
  await page.addInitScript(() => localStorage.setItem('copilot:language:v1', 'de'));
  const app = await loadApp(page, { launch: true, path: '/#/trip' });
  try {
    await serveRainyWeather(page, now.getTime());
    await preparedTrip(page, 'heidelberg-strasbourg', { nights: 3, places: true, weather: true, departureDate: '2026-11-02', atMs: now.getTime() });
    await page.evaluate(async () => {
      const t = (await __store.readTrip())!;
      await __store.saveTrip({ ...t, journey: { id: 'local', days: t.route.stages.map((_, i) => ({
        id: 'd' + i, ride: true, ...(i ? {} : { night: { name: 'Hotel', status: 'booked', bookedFor: '2026-11-02' } }),
      })) } });
      await (await __store.openDb()).put('meta', { checked: ['helmet'], skipped: [], cold: false, cook: false, extra: [] }, 'route:pack-list');
      await navigator.serviceWorker.ready;
    });
    await expect.poll(() => page.evaluate(() => !!navigator.serviceWorker.controller)).toBe(true);
    await goOffline(page);
    expect((await page.reload())?.fromServiceWorker()).toBe(true);
    const card = await overview(page);
    const row = (key: string) => card.locator('[data-offline-item=' + key + '] dd');
    await expect(card).toContainText('Tourdaten offline verfügbar');
    await expect(row('places')).toContainText(/\d+ Orte/);
    await expect(row('hours')).toHaveAttribute('data-stored', 'true');
    await expect(row('weather')).toContainText(/bis /i);
    await expect(row('nights')).toContainText('1 gebucht');
    await expect(row('list')).toContainText('Gespeichert');
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);

    await withStore(page);
    await page.evaluate(async () => {
      const db = await __store.openDb();
      const keys = await db.getAllKeys('hours');
      if (keys.length < 2) throw new Error('need multiple hours records');
      await db.delete('hours', keys[0]!);
      const f = await db.get('forecast', 'current');
      f.grid[0].hours = f.grid[0].hours.filter((h: { at: Date }) => h.at <= new Date('2026-11-03T10:00:00Z'));
      await db.put('forecast', f, 'current');
      await db.put('meta', { checked: 1 }, 'route:pack-list');
    });
    await page.reload();
    await overview(page);
    await expect(row('hours')).toContainText('Teilweise');
    await expect(row('hours')).toContainText('1 Eintrag fehlt');
    await expect(row('weather')).toContainText(/Nur bis (Di\.?|Dienstag)/);
    await expect(row('weather')).toHaveAttribute('data-stored', 'false');
    await expect(row('list')).toContainText('Nicht lesbar');
    await expect(card).not.toContainText('Tourdaten offline verfügbar');
    await expect(row('route')).toHaveAttribute('data-stored', 'true');
    await withStore(page);
    await page.evaluate(async () => {
      const db = await __store.openDb();
      await db.put('forecast', { grid: [null], fetchedAt: new Date(), runs: [] }, 'current');
      document.dispatchEvent(new Event('visibilitychange'));
    });
    await expect(row('weather')).toContainText('Nicht lesbar');
    await expect(row('places')).toHaveAttribute('data-stored', 'true');
    const removed = await page.evaluate(async () => {
      const db = await __store.openDb();
      await db.clear('places');
      const name = (await caches.keys()).find(k => k.startsWith('wayfinch-precache-'))!;
      return (await caches.open(name)).delete('/');
    });
    expect(removed).toBe(true);
    await card.getByRole('button', { name: 'Erneut prüfen' }).click();
    await expect(row('places')).toHaveAttribute('data-stored', 'false');
    await expect(card.locator('[data-offline-start]')).toBeVisible();
    expect(errors).toEqual([]);
    expect(await page.evaluate(async () => (await __store.openDb()).get('meta', 'route:pack-list'))).toEqual({ checked: 1 });
  } finally { await app.close(); }
});
