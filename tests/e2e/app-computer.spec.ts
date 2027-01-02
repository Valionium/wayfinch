import AxeBuilder from '@axe-core/playwright';
import { flatRoute, pointAtKm } from '../fixtures/build.ts';
import type { StoreInPage } from './fixtures/store-page.ts';
import { expect, test } from '@playwright/test';
import { goOffline, loadApp, preparedTrip, removeBuilds, serveRainyWeather } from './helpers.ts';

test.afterAll(() => removeBuilds());

declare const __store: StoreInPage;

for (const de of [true, false]) test('[AH-GUIDANCE] [AH-NO-AUTO-POS] navigate offline, leave and rejoin without writing or sending a trace ' + (de ? 'DE' : 'EN'), async ({ page }) => {
  const t = (en: string, german: string) => de ? german : en;
  await page.setViewportSize({ width: 320, height: 640 });
  await page.clock.setFixedTime(new Date('2026-11-02T06:30:00Z'));
  await page.addInitScript(lang => {
    localStorage.setItem('copilot:language:v1', lang);
    let active = 0;
    Object.assign(navigator.geolocation, {
      watchPosition(ok: PositionCallback, error: PositionErrorCallback, options: PositionOptions) {
        Object.assign(window, { locate: ok, deny: error });
        document.body.dataset.started = String(++active);
        document.body.dataset.high = String(options.enableHighAccuracy);
        return active;
      },
      clearWatch(id: number) { document.body.dataset.cleared = String(id); },
    });
  }, t('en', 'de'));
  const app = await loadApp(page, { launch: true, path: '/#/trip' });
  try {
    await preparedTrip(page, 'heidelberg-strasbourg', { departureDate: de ? '2026-11-02' : null });
    const route = flatRoute(2);
    route.points[2] = { ...route.points[2]!, ...pointAtKm(1, 1000) };
    await page.evaluate(async route => {
      const trip = (await __store.readTrip())!;
      await __store.saveTrip({ ...trip, route });
      await navigator.serviceWorker.ready;
    }, route);
    await goOffline(page);
    await page.goto(app.origin + '/#/ahead');
    const sent: string[] = [];
    page.on('request', r => { if (!r.url().startsWith(app.origin + '/')) sent.push(r.url()); });
    const button = (name: string) => page.getByRole('button', { name, exact: true });
    const body = page.locator('body');
    const fix = (metres: number, accuracy = 5, age = 0) => page.evaluate(({ p, accuracy, age }) => {
      (window as unknown as { locate: (value: unknown) => void }).locate({
        timestamp: Date.now() - age, coords: { latitude: p.lat, longitude: p.lon, accuracy },
      });
    }, { p: pointAtKm(.77, metres, 'west'), accuracy, age });
    const computer = t('Bike computer', 'Fahrradcomputer');
    await button(computer).click();
    const panel = page.getByRole('dialog', { name: computer });
    const guide = panel.locator('[data-guidance]');
    await button('Navigation').click();
    await expect(guide).toContainText(t('GPS stays on', 'GPS läuft'));
    await expect(body).not.toHaveAttribute('data-started');
    const start = button(t('Start GPS', 'GPS starten'));
    await start.click();
    await expect(body).toHaveAttribute('data-high', 'true');
    await fix(0, 5, 60000);
    await expect(guide).not.toContainText('230 m');
    await fix(0);
    await expect(guide).toContainText('230 m');
    await expect(guide).toContainText(t('Right', 'Rechts'));
    await fix(0, 300);
    await expect(guide).toContainText(t('Weak GPS', 'GPS ungenau'));
    await expect(guide).not.toContainText('230 m');
    await fix(0);
    await fix(78);
    await expect(guide).toContainText(t('Check course', 'Kurs prüfen'));
    await expect(guide).toContainText(t('Your trail', 'Deine Rückspur'));
    await expect(guide).toContainText('80 m');
    await expect(guide.locator('[data-trail]')).toBeVisible();
    await fix(400);
    await expect(guide).toContainText(t('Off route', 'Abseits der Route'));
    await expect(guide).toContainText(t('400 m east', '400 m östlich'));
    await expect(guide).toContainText(t('straight line', 'Luftlinie'));
    await expect(guide.locator('[data-trail]')).toHaveCount(0);
    expect(await panel.evaluate(el => el.scrollWidth <= el.clientWidth)).toBe(true);
    expect((await new AxeBuilder({ page }).include('[data-computer]').analyze()).violations.map(v => v.id)).toEqual([]);
    await fix(5);
    await expect(guide).toContainText(t('Back on route', 'Wieder auf der Route'));
    await page.evaluate(() => {
      Object.defineProperty(document, 'hidden', { value: true, configurable: true });
      document.dispatchEvent(new Event('visibilitychange'));
      Reflect.deleteProperty(document, 'hidden');
      document.dispatchEvent(new Event('visibilitychange'));
    });
    await expect(body).toHaveAttribute('data-cleared', '1');
    await fix(400);
    await expect(guide).not.toContainText('400 m');
    await expect(body).toHaveAttribute('data-started', '1');
    await start.click();
    await page.evaluate(() => (window as unknown as { deny: (e: unknown) => void }).deny({ code: 1 }));
    await expect(guide).toContainText(t('Location denied', 'Standortzugriff verweigert'));
    await expect(guide).toContainText(t('browser', 'Browser'));
    await expect(body).toHaveAttribute('data-cleared', '2');
    await start.click();
    await button(t('Stop GPS', 'GPS stoppen')).click();
    await expect(body).toHaveAttribute('data-cleared', '3');
    await start.click();
    await page.keyboard.press('Escape');
    await expect(body).toHaveAttribute('data-cleared', '4');
    await button(computer).click();
    await expect(panel).toContainText(t('From stage start', 'Ab Etappenstart'));
    expect(await page.evaluate(async () => (await __store.readInputs(new Date(), 'readonly'))?.positions)).toEqual([]);
    expect(sent).toEqual([]);
  } finally { await app.close(); }
});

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
