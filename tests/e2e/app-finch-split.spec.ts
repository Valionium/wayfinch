import { test, expect } from '@playwright/test';
import { goOffline, loadApp, preparedTrip, removeBuilds, withStore } from './helpers.ts';
import type { StoreInPage } from './fixtures/store-page.ts';

declare const __store: StoreInPage;
test.afterAll(() => removeBuilds());

for (const de of [true, false]) test('[FINCH-TALK] follow a ranked stage through two alternatives and a camping question without saving ' + (de ? 'DE' : 'EN'), async ({ page }) => {
  test.setTimeout(120_000);
  const t = (en: string, german: string) => de ? german : en;
  await page.clock.setFixedTime(new Date('2026-06-10T05:10Z'));
  await page.addInitScript(lang => localStorage.setItem('copilot:language:v1', lang), t('en', 'de'));
  const app = await loadApp(page, { launch: true, path: '/#/trip' });
  try {
    await preparedTrip(page, 'heidelberg-strasbourg', { departureDate: '2026-06-10', nights: 1 });
    await page.evaluate(() => navigator.serviceWorker.ready.then(() => undefined));
    await goOffline(page);
    await page.reload({ waitUntil: 'domcontentloaded' });
    await withStore(page);
    const read = () => page.evaluate(() => __store.readTrip());
    const before = await read();
    const errors: string[] = [];
    page.on('pageerror', e => errors.push(e.message));
    const show = page.getByRole('button', { name: t('Ask Finch', 'Finch fragen') });
    await show.click();
    const panel = page.getByRole('dialog', { name: 'Finch' });
    await panel.getByRole('button', { name: t('Enable Finch', 'Finch einschalten') }).click();
    const entry = panel.getByRole('textbox');
    const last = panel.getByRole('log').locator('p').last();
    const ask = async (q: string, expected: RegExp) => {
      await entry.fill(q);
      await entry.press('Enter');
      await expect(last).toHaveText(expected);
      expect(await panel.evaluate(el => el.scrollWidth <= el.clientWidth)).toBe(true);
    };
    await ask(t('Which stage is longest?', 'Welche Etappe ist die längste?'), /(?:Stage|Etappe) 2 .*82[.,]6 km/);
    const question = t('What if I split it?', 'Und wenn ich die aufteile?');
    await ask(question, /(?:Stage|Etappe) 2 .*A · 41[.,]3 km.*B · 33 km/s);
    await panel.getByRole('button', { name: /less climbing|weniger Höhenmeter/ }).click();
    // Both figures already appear in the overview. Wait for the comparison
    // to finish, then check the selected variant against the fixture.
    await expect(last).not.toContainText('A · 41');
    await expect(last).toHaveText(/B · 33 km · 97 m ↑ · 108 min/);
    await expect(last).toHaveText(/(?:B · 33 km|Same ascent|Gleiche Höhenmeter)/);
    if (!/B · 33 km/.test(await last.innerText())) await panel.getByRole('button', { name: /Option B|Variante B/ }).click();
    await ask(t('And can I camp there?', 'Und kann ich da zelten?'), /B · 33 km.*(?:No matching campsite|Kein passender Campingplatz)/s);
    await panel.getByRole('button', { name: /Option A|Variante A/ }).click();
    await expect(last).toHaveText(/A · 41[.,]3 km · 122 m ↑ · 135 min/);
    await expect(last).toHaveText(/A · 41[.,]3 km/);
    expect(await read()).toEqual(before);
    await page.keyboard.press('Escape');
    await expect(panel).not.toBeVisible();
    await show.click();
    await ask(question, /Which stage|Welche Etappe/);
    expect(await read()).toEqual(before);
    expect(errors).toEqual([]);
  } finally { await app.close(); }
});
