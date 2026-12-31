import AxeBuilder from '@axe-core/playwright';
import { expect, test } from '@playwright/test';
import { goOffline, loadApp, preparedTrip, removeBuilds, serveRainyWeather, withStore } from './helpers.ts';
import type { StoreInPage } from './fixtures/store-page.ts';

declare const __store: StoreInPage;

test.afterAll(() => removeBuilds());
for (const de of [true, false]) test('[FINCH-HINT] opt-in, choose a topic, reopen, dismiss, switch off ' + (de ? 'DE' : 'EN'), async ({ page }) => {
  const t = (en: string, german: string) => de ? german : en;
  const now = new Date('2026-11-02T06:30:00Z');
  await page.clock.setFixedTime(now);
  await page.setViewportSize({ width: 320, height: 640 });
  await page.addInitScript(lang => localStorage.setItem('copilot:language:v1', lang), t('en', 'de'));
  const app = await loadApp(page, { launch: true, path: '/#/trip' });
  try {
    await preparedTrip(page, 'heidelberg-strasbourg', { nights: 3, departureDate: '2026-11-02' });
    await page.evaluate(async () => { await navigator.serviceWorker.ready; });
    await goOffline(page);
    await page.reload();
    const ask = page.getByRole('button', { name: t('Ask Finch', 'Finch fragen'), exact: true });
    const panel = page.getByRole('dialog', { name: 'Finch' });
    const select = panel.locator('[data-finch-topics]');
    const topic = select.getByRole('button', { name: t('Offline data', 'Offline-Daten'), exact: true });
    const notice = page.locator('[data-finch-trip]');
    const off = panel.getByRole('button', { name: t('Turn off Finch', 'Finch ausschalten') });
    const hidden = () => expect(notice).toHaveCount(0);
    await expect(page.locator('[data-moment]')).toBeVisible();
    await hidden();
    await ask.click();
    await panel.getByRole('button', { name: /Finch settings|Finch-Einstellungen/ }).click();
    await panel.getByRole('button', { name: t('Enable Finch', 'Finch einschalten') }).click();
    await panel.getByRole('checkbox').check();
    await select.locator('summary').click();
    await expect(topic).toHaveAttribute('aria-pressed', 'true');
    await topic.click();
    await expect(topic).toHaveAttribute('aria-pressed', 'false');
    await page.keyboard.press('Escape');
    await hidden();
    await page.reload();
    await ask.click();
    await select.locator('summary').click();
    await expect(topic).toHaveAttribute('aria-pressed', 'false');
    await topic.click();
    await page.keyboard.press('Escape');
    await expect(notice).toHaveCount(1);
    await expect(notice).toContainText(t('Stage 1', 'Etappe 1'));
    expect((await new AxeBuilder({ page }).include('[data-finch-trip]').analyze()).violations).toEqual([]);
    await notice.getByRole('button').first().click();
    await expect(page.locator('[data-step=getready]')).toHaveAttribute('data-open', 'true');
    await notice.getByRole('button', { name: t('Dismiss', 'Ausblenden') }).click();
    await hidden();
    await page.goto(app.origin + '/#/ahead');
    await expect(page.locator('[data-ahead]')).toBeVisible();
    await page.goto(app.origin + '/#/trip');
    await expect(page.locator('[data-moment]')).toBeVisible();
    await hidden();
    await ask.click();
    await off.click();
    await hidden();
    expect(await page.evaluate(() => Object.keys(sessionStorage).filter(k => k.startsWith('wf:finch:')))).toEqual([]);
    await ask.click();
    await panel.getByRole('button', { name: /Finch settings|Finch-Einstellungen/ }).click();
    await panel.getByRole('button', { name: t('Enable Finch', 'Finch einschalten') }).click();
    await expect(panel.getByRole('checkbox')).not.toBeChecked();
    await expect(select).toHaveCount(0);
  } finally { await app.close(); }
});

test('[FINCH-HINT] the saved rainy day points to the jacket, reacts to a tick and honours a hidden item', async ({ page }) => {
  const now = new Date('2026-11-02T06:30:00Z');
  await page.clock.setFixedTime(now);
  await page.setViewportSize({ width: 320, height: 640 });
  await page.addInitScript(() => localStorage.setItem('copilot:language:v1', 'de'));
  const app = await loadApp(page, { launch: true, path: '/#/trip' });
  try {
    await serveRainyWeather(page, now.getTime());
    await preparedTrip(page, 'heidelberg-strasbourg', { nights: 1, places: true, weather: true, departureDate: '2026-11-02', atMs: now.getTime() });
    await page.evaluate(async () => { await navigator.serviceWorker.ready; });
    await goOffline(page);
    await page.reload();
    await page.getByRole('button', { name: 'Finch fragen', exact: true }).click();
    const panel = page.getByRole('dialog', { name: 'Finch', exact: true });
    await panel.getByRole('button', { name: /Finch settings|Finch-Einstellungen/ }).click();
    await panel.getByRole('button', { name: 'Finch einschalten' }).click();
    await panel.getByRole('checkbox').check();
    await page.keyboard.press('Escape');
    const tip = page.locator('[data-finch-trip]');
    const jacket = tip.getByRole('button', { name: /Regenjacke/ });
    await expect(jacket).toContainText('Tag 1');
    await jacket.click();
    const item = page.locator('[data-packlist] [data-item=rain] input');
    await expect(item).toBeVisible();
    await item.check();
    await expect(tip).toHaveCount(0);
    await item.uncheck();
    await expect(jacket).toBeVisible();
    await withStore(page);
    await page.evaluate(async () => {
      const db = await __store.openDb();
      const list = await db.get('meta', 'route:pack-list');
      await db.put('meta', { ...list, checked: [], skipped: ['rain'] }, 'route:pack-list');
    });
    await page.reload();
    await expect(page.locator('[data-packlist]')).toBeVisible();
    await expect(tip).toHaveCount(0);
  } finally { await app.close(); }
});
