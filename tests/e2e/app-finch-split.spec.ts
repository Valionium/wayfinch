import { test, expect } from '@playwright/test';
import { goOffline, loadApp, preparedTrip, removeBuilds, withStore } from './helpers.ts';
import type { StoreInPage } from './fixtures/store-page.ts';

declare const __store: StoreInPage;
test.afterAll(() => removeBuilds());

for (const de of [true, false]) test('[FINCH-ACTION] review a shorter day, keep a draft, then apply and undo offline ' + (de ? 'DE' : 'EN'), async ({ page }) => {
  test.setTimeout(120_000);
  const t = (en: string, german: string) => de ? german : en;
  await page.setViewportSize({ width: 320, height: 680 });
  await page.clock.setFixedTime(new Date('2026-06-10T05:10Z'));
  await page.addInitScript(lang => localStorage.setItem('copilot:language:v1', lang), t('en', 'de'));
  const app = await loadApp(page, { launch: true, path: '/#/trip' });
  try {
    await preparedTrip(page, 'heidelberg-strasbourg', { departureDate: '2026-06-10', nights: 1 });
    await page.evaluate(() => __store.writeSettings({ nights: 1 }));
    await page.evaluate(() => navigator.serviceWorker.ready.then(() => undefined));
    await goOffline(page);
    await page.reload({ waitUntil: 'domcontentloaded' });
    await withStore(page);
    const ends = () => page.evaluate(async () => (await __store.readTrip())!.route.stages.map(s => s.endKm));
    const original = await ends();
    const show = page.getByRole('button', { name: t('Ask Finch', 'Finch fragen') });
    const panel = page.getByRole('dialog', { name: 'Finch' });
    const review = panel.getByRole('button', { name: t('Review in Trip', 'In Tour prüfen') });
    const form = page.locator('[data-replan]');
    const field = form.locator('input[inputmode=decimal]');
    const apply = form.getByRole('button', { name: t('Apply new stages', 'Etappen übernehmen') });
    const propose = async (enable: boolean) => {
      await show.click();
      if (enable) await panel.getByRole('button', { name: /Finch settings|Finch-Einstellungen/ }).click();
      if (enable) await panel.getByRole('button', { name: t('Enable Finch', 'Finch einschalten') }).click();
      const entry = panel.getByRole('textbox');
      if (enable) {
        await entry.fill(t('Can I plan an easier ride with less climbing?', 'Ich möchte möglichst wenig Höhenmeter fahren.'));
        await entry.press('Enter');
        await expect(panel.getByRole('log')).toContainText(t('less climbing on stage', 'weniger Höhenmeter auf Etappe'));
        await expect(review).toHaveCount(0);
        await entry.fill(t('I want less climbing on stage two', 'Morgen möchte ich weniger Höhenmeter fahren'));
        await entry.press('Enter');
        await expect(panel.getByRole('log')).toContainText(/(?:total ascent|Gesamtanstieg).*240 m ↑.*199 m ↑.*231 m ↑/s);
        await expect(review).toHaveCount(0);
        expect(await ends()).toEqual(original);
        await page.keyboard.press('Escape');
        await expect(panel).not.toBeVisible();
        await show.click();
      }
      await entry.fill(t("Could you shorten tomorrow's stage a little?", 'Kannst du meine morgige Etappe etwas verkürzen?'));
      await entry.press('Enter');
      await expect(panel.getByRole('log')).toContainText(/(?:Stage|Etappe) 2 .*82[.,]6 km · 240 m ↑ · 270 min.*A · 66[.,]1 km · 199 m ↑ · 217 min.*B · 74[.,]4 km · 231 m ↑ · 245 min/s);
      await expect(review).toHaveCount(0);
      await panel.getByRole('button', { name: /Option A|Variante A/ }).click();
      await expect(review).toBeVisible();
      expect(await ends()).toEqual(original);
      expect(await panel.evaluate(el => el.scrollWidth <= el.clientWidth)).toBe(true);
      await review.click();
      await expect(panel).not.toBeVisible();
      await expect(field).toBeVisible();
      expect(await ends()).toEqual(original);
    };
    await page.evaluate(() => { location.hash = '#/ahead'; });
    await expect(page.locator('[data-summary]')).toHaveCount(0);
    await propose(true);
    await expect(page).toHaveURL(/#\/trip$/);
    await expect(field).toHaveValue(/^66[.,]1$/);
    await expect(form.locator('select').first()).toHaveValue('2');
    await expect(form.locator('li')).toHaveCount(2);
    await form.getByRole('button', { name: t('Discard', 'Verwerfen') }).click();
    expect(await ends()).toEqual(original);
    await field.fill('42');
    await propose(false);
    await expect(field).toHaveValue('42');
    await expect(apply).toHaveCount(0);
    await form.getByRole('button', { name: /Finch/ }).click();
    await expect(field).toHaveValue(/^66[.,]1$/);
    await expect(apply).toBeVisible();
    expect(await ends()).toEqual(original);
    await apply.click();
    await expect.poll(ends).toHaveLength(3);
    const changed = await ends();
    expect(changed[0]).toBe(original[0]);
    expect(changed[1]! - changed[0]!).toBeCloseTo(66.1, 1);
    expect(changed[2]).toBe(original[1]);
    await form.getByRole('button', { name: t('Undo', 'Rückgängig') }).click();
    await expect.poll(ends).toEqual(original);
    expect(await form.evaluate(el => el.scrollWidth <= el.clientWidth)).toBe(true);
  } finally { await app.close(); }
});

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
    await panel.getByRole('button', { name: /Finch settings|Finch-Einstellungen/ }).click();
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
