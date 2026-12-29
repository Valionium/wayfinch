import { expect, test, type Page } from '@playwright/test';
import type { StoreInPage } from './fixtures/store-page.ts';
import { loadApp, preparedTrip, goOffline, removeBuilds, type LoadedApp } from './helpers.ts';

declare const __store: StoreInPage;
let app: LoadedApp | undefined;
test.afterEach(async () => { await app?.close(); app = undefined; });
test.afterAll(() => removeBuilds());
test.setTimeout(120_000);
test.use({ actionTimeout: 15_000 });

async function start(page: Page, path: string, de = true) {
  await page.addInitScript(lang => {
    if (location.protocol === 'http:' && !localStorage.getItem('copilot:language:v1')) localStorage.setItem('copilot:language:v1', lang);
  }, de ? 'de' : 'en');
  app = await loadApp(page, { launch: true, path: '/#/' + path });
  await page.evaluate(async () => { await navigator.serviceWorker.ready; });
}

async function tour(page: Page, de = true) {
  const now = new Date('2026-11-02T07:30:00Z');
  await page.clock.setFixedTime(now);
  await start(page, 'trip', de);
  await preparedTrip(page, 'heidelberg-strasbourg', { nights: 3, places: true, departureDate: '2026-11-02', atMs: now.getTime() });
  await page.evaluate(async () => { await __store.readSettings(); await __store.writeSettings({ nights: 3 }); });
  await page.reload();
  await expect.poll(() => page.evaluate(() => !!navigator.serviceWorker.controller)).toBe(true);
  await goOffline(page);
}

for (const de of [true, false]) {
  const lang = de ? 'DE' : 'EN';
  test('[TRIP-LIBRARY] ' + lang + ' trips, imported tracks, companions and gear review have distinct entries', async ({ page }) => {
    await tour(page, de);
    await expect(page.locator('[data-library] > button').first()).toHaveText(de ? 'Gespeicherte Reisen' : 'Saved trips');
    await page.locator('[data-step=route] .trip-step-change').first().click();
    await expect(page.locator('[data-add-route] .trip-saved-routes button').first()).toHaveText(de ? 'Importierte GPX-Strecken' : 'Imported GPX tracks');
    await page.locator('[data-together]').click();
    const group = page.locator('.proposals').getByRole('button', { name: de ? 'Gruppe & Gepäck' : 'Group & luggage', exact: true });
    await expect(group).toBeInViewport();
    await group.click();
    await expect(page.locator('.proposals .group-plan[tabindex]')).toBeVisible();
    await page.locator('[data-journal] > summary').click();
    const review = page.locator('[data-journal] [data-review-gear]');
    await review.click();
    await expect(page.locator('.gl-review')).toBeVisible();
    if (de) await page.keyboard.press('Escape');
    else await page.locator('#gearDialog button[aria-label="Close"]').click();
    await expect(review).toBeFocused();
    await expect(review).toBeInViewport();
    await expect(page.locator('[data-trip-line]')).toContainText('Heidelberg');
  });

  test('[TRIP-TOUR-CHECK] ' + lang + ' distinguish today from the limiting stage across midnight', async ({ page }) => {
    await tour(page, de);
    const check = page.locator('[data-tour-check]');
    await expect(check.locator('[data-today-stage]')).toHaveText(de ? 'Heute · Etappe 1' : 'Today · Stage 1');
    await expect(check.locator('[data-limiting-stage]')).toContainText(de ? 'Kleinste Zeitreserve · Etappe 3' : 'Least time to spare · Stage 3');
    await expect(check.locator('time')).toHaveAttribute('datetime', '2026-11-04');
    await page.clock.setFixedTime(new Date('2026-11-04T06:00:00Z'));
    await page.evaluate(() => document.dispatchEvent(new Event('visibilitychange')));
    await expect(check.locator('[data-today-stage]')).toHaveText(de ? 'Heute · Etappe 3' : 'Today · Stage 3');
    await expect(check.locator('[data-limiting-stage]')).toContainText(de ? 'Kleinste Zeitreserve' : 'Least time to spare');
  });

  test('[BK-RETURN] ' + lang + ' no empty bike, size alone is enough and a second save edits the same bike', async ({ page }) => {
    await start(page, 'trip', de);
    await page.locator('.trip-bike a[href*="bike-details=new"]').first().click();
    const close = page.locator('#bikeDetailsClose');
    await expect(close).toBeVisible();
    const save = page.locator('#bikeSave');
    await save.click();
    await expect(page.locator('#bikeProfileStatus')).toContainText(de ? 'Noch keine Angaben' : 'No details yet');
    const bikes = () => page.evaluate(() => JSON.parse(localStorage.getItem('loadcheck:bikeProfiles') ?? '[]') as { name: string }[]);
    expect(await bikes()).toEqual([]);
    await expect(page.locator('#bikeName')).toHaveValue(de ? 'Mein Fahrrad' : 'My bike');
    await close.click();
    await page.locator('#bikeTiles .bd-tile[aria-controls="bikeQuickGroup"]').click();
    await page.locator('#fitSizeChips [data-size="M"]').click();
    await close.click();
    await save.click();
    await expect.poll(bikes).toHaveLength(1);
    expect((await bikes())[0]!.name).toBe(de ? 'Mein Fahrrad' : 'My bike');
    await save.click();
    await close.click();
    await expect(page.locator('[data-trip-loaded]')).toBeVisible();
    expect(await bikes()).toHaveLength(1);
  });
}

test('[BK-RETURN] tools return to the exact launching card and scroll position, including Escape and browser Back', async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 640 });
  await start(page, 'tools');
  for (const [tool, method] of [['care', 'link'], ['finder', 'escape'], ['learn', 'back'], ['pressure', 'link']] as const) {
    const link = page.locator('[data-tool-icon=' + tool + '] h2 a');
    await link.evaluate(el => el.scrollIntoView({ block: 'center' }));
    const y = await page.evaluate(() => scrollY);
    await link.click();
    const back = page.locator('.wf-bar a');
    await expect(back).toHaveText(/Werkzeuge/);
    await expect(back).toBeInViewport();
    await page.locator('.app-feedback-link').click({ trial: true });
    if (method === 'escape') await page.keyboard.press('Escape');
    else if (method === 'back') await page.goBack();
    else await back.click();
    await expect(link).toBeFocused();
    await expect.poll(() => page.evaluate(() => scrollY)).toBeCloseTo(y, -1);
  }
});

test('[BK-RETURN] Trip to care and pressure returns to maintenance, not the tool list', async ({ page }) => {
  await tour(page);
  await page.locator('[data-step=bike] h2 button').click();
  for (const tool of ['care', 'tyre']) {
    const link = page.locator('[data-step=bike] a[href="#/tools/' + tool + '"]');
    await link.click();
    const back = page.locator('.wf-bar a');
    await expect(back).toHaveAttribute('href', '#/trip');
    await back.click();
    await expect(link).toBeFocused();
    await expect(link).toBeInViewport();
  }
});

test('[BK-RETURN] You keeps the bike and focus through care, including a long name at 320px with large type', async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 640 });
  await start(page, 'you');
  const bike = { id: 'bike_m2k9x1_4f7a2c9d', name: 'Alpenüberquerung mit dem langen Reiserad' };
  await page.evaluate(b => {
    localStorage.setItem('loadcheck:bikeProfiles', JSON.stringify([b]));
    localStorage.setItem('loadcheck:bikeProfile', JSON.stringify(b));
  }, bike);
  await page.reload();
  await page.addStyleTag({ content: 'html {font-size:150% !important}' });
  const care = page.locator('a[href^="#/tools/care?bike="]').first();
  await care.click();
  const back = page.locator('.wf-bar a');
  await expect(back).toHaveText('← Du');
  const search = page.locator('#care-search');
  await expect(search).toHaveAttribute('placeholder', 'Aufgabe suchen');
  await expect.poll(() => search.evaluate(input => input.clientWidth)).toBeGreaterThan(180);
  await page.keyboard.press('Escape');
  await expect(care).toBeFocused();
  await expect(care).toBeInViewport();
  const pressure = page.locator('a[href="#/tools/tyre"]').first();
  await pressure.click();
  await expect(back).toHaveText('← Du');
  await expect(page.locator('#tyre-bike option').last()).toHaveText('Ohne Radprofil');
  await page.locator('#tyre-bike').selectOption(bike.id);
  const name = page.locator('[data-active-bike]');
  await expect(name).toHaveText(bike.name);
  expect(await name.evaluate(el => el.scrollWidth <= el.clientWidth)).toBe(true);
  for (const what of ['pressure', 'rim']) {
    const help = page.locator('[data-tyre-help=' + what + ']');
    await help.locator('summary').click();
    await expect(help.locator('p').first()).toBeVisible();
  }
  await expect(page.locator('#tyre-max')).toHaveValue('');
  await expect(page.locator('#tyre-max')).toHaveAttribute('required', '');
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(320);
  await back.click();
  await expect(pressure).toBeFocused();
});

test('[BK-RETURN] the standalone bag planner opens on Ride and returns to the same Tools card', async ({ page }) => {
  await start(page, 'tools');
  await page.evaluate(() => localStorage.setItem('loadcheck:walkthrough:v1', 'done'));
  const opener = page.locator('a[href="/tools/bags/#ride"]');
  for (const method of ['escape', 'back']) {
    await opener.click();
    const back = page.locator('#backToWayfinch');
    await expect(back).toHaveText('← Werkzeuge');
    await expect(page.locator('#s1')).toBeVisible();
    if (method === 'escape') await page.keyboard.press('Escape');
    else await back.click();
    await expect(opener).toBeFocused();
    await expect(opener).toBeInViewport();
  }
});

test('[TRIP-ROUTE-CHOICE] live language change covers theme control, route choices and legal links', async ({ page }) => {
  await start(page, 'trip');
  const theme = page.locator('.theme-btn');
  await expect(theme).toHaveAccessibleName(/Modus/);
  const old = await theme.getAttribute('aria-label');
  await theme.click();
  await expect(theme).not.toHaveAttribute('aria-label', old!);
  await page.locator('.trip-language').click();
  await expect(theme).toHaveAccessibleName(/Switch to/);
  await expect(page.locator('.trip-saved-routes button').first()).toHaveText('Imported GPX tracks');
  await page.locator('.trip-language').click();
  await expect(theme).toHaveAccessibleName(/Modus/);
  await page.locator('nav a[href="#/you"]').click();
  await expect(page.locator('[data-legal-links] a[href="/legal/licences/"]')).toContainText('Englisch');
  await expect(page.locator('[data-legal-links] a[href="/legal/privacy/#de"]')).toContainText('Datenschutz');
});

for (const motion of ['no-preference', 'reduce'] as const) {
  test('[FB-PAGE] ' + motion + ' feedback returns to the opener without a navigation error or submitting', async ({ page }) => {
    const errors: string[] = [];
    page.on('pageerror', e => errors.push(e.message));
    page.on('request', req => { if (req.method() === 'POST') errors.push(req.url()); });
    await page.emulateMedia({ reducedMotion: motion });
    await start(page, 'tools');
    const feedback = page.locator('.app-feedback-link');
    await feedback.click();
    await expect(page.locator('.page-feedback-form textarea')).toBeFocused();
    await page.locator('[data-feedback-back]').click();
    await expect(feedback).toBeFocused();
    await expect(page.locator('[data-tool-icon=care]')).toBeVisible();
    expect(errors).toEqual([]);
  });
}
