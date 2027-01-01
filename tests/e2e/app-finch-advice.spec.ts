import { expect, test } from '@playwright/test';
import { goOffline, loadApp, preparedTrip, removeBuilds, withStore } from './helpers.ts';
import type { StoreInPage } from './fixtures/store-page.ts';

declare const __store: StoreInPage;
test.afterAll(removeBuilds);

for (const de of [true, false]) test('[FINCH-HISTORY] personal trip advice and a profile-based preview stay local and expire ' + (de ? 'DE' : 'EN'), async ({ page }) => {
  test.setTimeout(120_000);
  const t = (en: string, german: string) => de ? german : en;
  await page.setViewportSize({ width: 320, height: 680 });
  await page.clock.setFixedTime(new Date('2026-06-10T05:10Z'));
  await page.addInitScript(lang => localStorage.setItem('copilot:language:v1', lang), t('en', 'de'));
  const app = await loadApp(page, { launch: true, path: '/#/trip' });
  try {
    const show = page.getByRole('button', { name: t('Ask Finch', 'Finch fragen') });
    const dialog = page.getByRole('dialog', { name: 'Finch' });
    const answer = dialog.getByRole('log').locator('p').last();
    const ask = async (q: string) => {
      await dialog.getByRole('textbox').fill(q);
      await dialog.getByRole('textbox').press('Enter');
    };
    const question = t('Can I manage the whole ride?', 'Schaffe ich die ganze Tour?');
    await show.click();
    await ask(question);
    await expect(answer).toContainText(/GPX/);
    await expect(dialog.getByRole('link')).toHaveAttribute('href', '#/trip');
    await page.keyboard.press('Escape');
    await preparedTrip(page, 'heidelberg-strasbourg', { departureDate: '2026-06-10', nights: 1 });
    await page.evaluate(async () => {
      await __store.writeSettings({ nights: 1 });
      const db = await __store.openDb();
      await db.put('meta', [160, 180, 200, 240].map((minutes, i) => ({
        date: '2026-05-1' + i, km: 40, up: 250, minutes, loaded: true,
      })), 'personal-ride-times');
      await navigator.serviceWorker.ready;
    });
    await goOffline(page);
    await page.reload({ waitUntil: 'domcontentloaded' });
    await withStore(page);
    const original = await page.evaluate(() => __store.readTrip());
    const external: string[] = [];
    page.on('request', r => { if (new URL(r.url()).origin !== app.origin) external.push(r.url()); });
    await page.evaluate(() => {
      const get = IDBObjectStore.prototype.get;
      document.body.dataset.paceReads = '';
      IDBObjectStore.prototype.get = function (key) {
        if (key === 'personal-ride-times') document.body.dataset.paceReads += 'x';
        return get.call(this, key);
      };
    });
    const agree = dialog.getByRole('button', { name: t('With luggage', 'Mit Gepäck') });
    await show.click();
    await ask(question);
    await expect(answer).toContainText(/Whole trip|Gesamte Tour/);
    await expect(page.locator('body')).toHaveAttribute('data-pace-reads', '');
    await agree.click();
    await expect(answer).toContainText(/4 × .*40 km.*164[,.]8 km.*(?:Stage|Etappe) [12].*min.*%/s);
    await expect(answer).not.toContainText('2026');
    await expect.poll(() => answer.evaluate(p => p.getBoundingClientRect().top >=
      p.closest('[role=log]')!.getBoundingClientRect().top)).toBe(true);
    await expect(page.locator('body')).toHaveAttribute('data-pace-reads', 'x');
    expect(await dialog.evaluate(el => el.scrollWidth <= el.clientWidth)).toBe(true);
    await dialog.getByRole('button', { name: /Shorten stage \d by |Etappe \d verkürzen .*km weniger/ }).click();
    await expect(answer).toContainText(/A · .* km.*B · /s);
    await expect(answer).toContainText(/planned pace|Plantempo/i);
    expect(await page.evaluate(() => __store.readTrip())).toEqual(original);
    await ask(question);
    await agree.click();
    await expect(answer).toContainText(/40 km/);
    await ask(t('And tomorrow?', 'Und morgen?'));
    await expect(answer).toContainText(/(?:Stage|Etappe) 2 .*?(?:this question|diese Frage)/);
    await expect(page.locator('body')).toHaveAttribute('data-pace-reads', 'xx');
    await page.clock.setFixedTime(new Date('2026-06-11T05:10Z'));
    await agree.click();
    await expect(answer).toContainText(/changed|geändert/);
    await expect(page.locator('body')).toHaveAttribute('data-pace-reads', 'xx');
    // The suggestion concerns the first riding day. Compare again on
    // that day before handing a fresh proposal to the current plan.
    await page.clock.setFixedTime(new Date('2026-06-10T05:10Z'));
    await ask(question);
    await agree.click();
    await dialog.getByRole('button', { name: t('Review in Trip', 'In Tour prüfen') }).click();
    const form = page.locator('[data-replan]');
    await expect(form.locator('select').last()).toHaveValue('2');
    await expect(form.locator('input').first()).toHaveValue(/44[.,]8/);
    await expect(form.getByText(/New finish|Neues Ziel|Neuer Zieltag/)).toBeVisible();
    await expect(form.locator('li')).toHaveCount(4);
    expect(await page.evaluate(() => __store.readTrip())).toEqual(original);
    expect(external).toEqual([]);
  } finally { await app.close(); }
});
