import AxeBuilder from '@axe-core/playwright';
import { expect, test } from '@playwright/test';
import { goOffline, loadApp, preparedTrip, removeBuilds, serveRainyWeather } from './helpers.ts';

test.afterAll(() => removeBuilds());

for (const de of [true, false]) test('[AH-DAY-BRIEF] offline computer, position, Finch, emergency and opt-in wake lock ' + (de ? 'DE' : 'EN'), async ({ page }) => {
  const t = (en: string, german: string) => de ? german : en;
  const errors: string[] = [];
  page.on('pageerror', e => errors.push(e.message));
  const now = new Date('2026-11-02T06:30:00Z');
  await page.setViewportSize({ width: 320, height: 640 });
  await page.clock.setFixedTime(now);
  await page.addInitScript(lang => {
    localStorage.setItem('copilot:language:v1', lang);
    const gps = () => { sessionStorage.setItem('gps', 'requested'); throw Error('unexpected GPS'); };
    Object.assign(navigator.geolocation, { getCurrentPosition: gps, watchPosition: gps });
    Object.defineProperty(navigator, 'wakeLock', { value: { request: async (kind: string) => {
      if (sessionStorage.getItem('lock') === 'deny') throw Error('No battery');
      sessionStorage.setItem('lock', kind);
      const token = new EventTarget();
      return Object.assign(token, { release: async () => {
        sessionStorage.setItem('lock', 'released');
        token.dispatchEvent(new Event('release'));
      } });
    } } });
  }, t('en', 'de'));
  const app = await loadApp(page, { launch: true, path: '/#/trip' });
  try {
    await serveRainyWeather(page, now.getTime());
    await preparedTrip(page, 'heidelberg-strasbourg', { nights: 3, places: true, weather: true, departureDate: '2026-11-02', atMs: now.getTime() });
    await page.evaluate(() => navigator.serviceWorker.ready.then(() => undefined));
    // Saving places uses its own temporary lock. Check the release before
    // measuring whether entering the computer triggers a new request.
    expect(await page.evaluate(() => sessionStorage.getItem('lock'))).toBe('released');
    await page.evaluate(() => sessionStorage.removeItem('lock'));
    await goOffline(page);
    await page.goto(app.origin + '/#/ahead');
    const name = t('Bike computer', 'Fahrradcomputer');
    const show = page.getByRole('button', { name, exact: true });
    const panel = page.getByRole('dialog', { name });
    const hold = panel.getByRole('button', { name: t('Keep screen on', 'Bildschirm anlassen') });
    const lock = () => page.evaluate(() => sessionStorage.getItem('lock'));
    await show.click();
    await expect(panel).toBeVisible();
    await expect(panel).toContainText('07:30');
    await expect(panel).toContainText(t('Stage 1', 'Etappe 1'));
    await expect(panel).toContainText(t('From stage start', 'Ab Etappenstart'));
    await expect(panel).toContainText(de ? /Gewitter/ : /thunder/i);
    await expect(panel.getByRole('button', { name: t('Update position', 'Position aktualisieren') })).toBeVisible();
    const distance = panel.locator('[data-remaining]');
    await expect(distance).toContainText('km');
    expect(await lock()).toBeNull();
    expect(await panel.evaluate(el => el.scrollWidth <= el.clientWidth)).toBe(true);
    const audit = await new AxeBuilder({ page }).include('[data-computer]').analyze();
    expect(audit.violations.map(v => v.id)).toEqual([]);
    await hold.click();
    await expect(hold).toHaveAttribute('aria-pressed', 'true');
    expect(await lock()).toBe('screen');
    await panel.getByRole('button', { name: t('Ask Finch', 'Finch fragen') }).click();
    await expect(page.getByRole('dialog', { name: 'Finch', exact: true })).toBeVisible();
    await page.keyboard.press('Escape');
    await expect(panel).toBeVisible();
    await page.keyboard.press('Escape');
    await expect(panel).toHaveCount(0);
    await expect.poll(lock).toBe('released');
    await expect(show).toBeFocused();
    await page.evaluate(() => sessionStorage.setItem('lock', 'deny'));
    await show.click();
    await hold.click();
    await expect(panel).toContainText(t('Screen lock unavailable', 'Bildschirm kann nicht wach bleiben'));
    await expect(hold).toHaveAttribute('aria-pressed', 'false');
    const previous = await distance.textContent();
    await panel.getByRole('button', { name: t('Set position by hand', 'Position von Hand setzen'), exact: true }).click();
    const picker = panel.getByRole('group', { name: t('Set your position by hand', 'Position von Hand setzen'), exact: true });
    await picker.locator('input[inputmode=decimal]').fill(t('12.5', '12,5'));
    await picker.getByRole('button', { name: t('Use this position', 'Position übernehmen') }).click();
    await expect(panel.locator('.bc-position')).toContainText(/12[.,]5/);
    await expect(distance).not.toHaveText(previous!);
    expect(await panel.evaluate(el => el.scrollWidth <= el.clientWidth)).toBe(true);
    await panel.getByRole('button', { name: t('Emergency', 'Notfall') }).click();
    await expect(panel).toHaveCount(0);
    await expect(page.locator('#chip-emergency')).toBeVisible();
    expect(await page.evaluate(() => sessionStorage.getItem('gps'))).toBeNull();
    expect(errors).toEqual([]);
  } finally { await app.close(); }
});
