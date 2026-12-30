import { expect, test, type Page } from '@playwright/test';
import { atPosition, goOffline, loadApp, preparedTrip, removeBuilds, type LoadedApp } from './helpers.ts';

let app: LoadedApp | undefined;
test.afterEach(async () => { await app?.close(); app = undefined; });
test.afterAll(() => removeBuilds());
test.setTimeout(120_000);

async function start(page: Page, lang: 'de' | 'en' = 'de', fix = false) {
  const now = new Date('2026-11-02T07:30:00Z');
  await page.clock.setFixedTime(now);
  await page.addInitScript(value => localStorage.setItem('copilot:language:v1', value), lang);
  app = await loadApp(page, { launch: true, path: '/#/trip' });
  await preparedTrip(page, 'heidelberg-strasbourg', { nights: 3, places: true, departureDate: '2026-11-02', atMs: now.getTime() });
  if (fix) await atPosition(page, 21, { ageMin: 35, accuracyM: 600 });
  await page.evaluate(() => navigator.serviceWorker.ready.then(() => undefined));
  await page.reload();
  await expect.poll(() => page.evaluate(() => !!navigator.serviceWorker.controller)).toBe(true);
  await goOffline(page);
  return app.origin;
}

async function open(page: Page, id: string) {
  const step = page.locator('[data-step=' + id + ']');
  await step.waitFor();
  if (await step.getAttribute('data-open') !== 'true') await step.locator('.trip-step-open, .trip-step-change').first().click();
}

test('[AH-EMERGENCY] German offline position, outdated fix, call confirmation and sharing are explicit', async ({ page }) => {
  const origin = await start(page, 'de', true);
  await page.goto(origin + '/#/ahead');
  await page.locator('[data-emergency-link]').click();
  const panel = page.locator('[data-emergency]');
  await expect(panel.getByRole('button', { name: 'Position aktualisieren' })).toBeVisible();
  await expect(panel).toContainText('35 Min.');
  await expect(panel).toContainText('600 m');
  await expect(panel.locator('a[href^="tel:"]')).toHaveCount(0);
  await panel.getByRole('button', { name: '112 anrufen', exact: true }).click();
  await expect(panel.getByRole('alertdialog')).toContainText('112 jetzt anrufen');
  await panel.getByRole('button', { name: 'Abbrechen' }).click();
  await panel.getByRole('button', { name: 'Meinen Standort teilen' }).click();
  const draft = panel.locator('textarea');
  await expect(draft).toHaveAttribute('lang', 'de');
  await expect(draft).toHaveValue(/Position[\s\S]*geo:/);
  await expect(panel).not.toContainText(/Share my location|Last position|Update position|All emergencies|Nearest settlement/);
});

test('[AH-STRIP] German grouped stops and bike shop keep their data and their buttons', async ({ page }) => {
  const origin = await start(page, 'de', true);
  await page.goto(origin + '/#/ahead');
  const grouped = page.locator('[data-kms]').first();
  await expect(grouped).toHaveAccessibleName(/bei km/);
  await grouped.click();
  await expect(page.locator('#ah-strip-stops')).toContainText('bei km');
  await page.locator('.ah-chip').first().click();
  const shop = page.locator('[data-chip=bike]');
  await expect(shop).toContainText('Test Bike Shop');
  await expect(shop).toContainText('26. Okt.');
  await expect(shop).not.toContainText(/Nearest bike shop|off route|not checked|hours unknown|repairs not mapped/);
  await expect(shop.locator('[data-call]').first()).toContainText('Anrufen');
});

test('[TRIP-GETREADY] partial preparation leads with local data and names the missing weather', async ({ page }) => {
  await start(page);
  await open(page, 'getready');
  const step = page.locator('[data-step=getready]');
  await expect(step.locator('[data-offline-item] dd[data-stored=true]')).toHaveCount(3);
  await expect(step.locator('[data-offline-status]')).toContainText('Wetter fehlt');
  await expect(step.locator('[data-offline-status]')).toBeInViewport();
  expect(await step.evaluate(el => !!(el.querySelector('[data-offline-status]')!.compareDocumentPosition(el.querySelector('.trip-steps')!) & Node.DOCUMENT_POSITION_FOLLOWING))).toBe(true);
  await expect(step.getByRole('button', { name: 'Erneut versuchen', exact: true })).toBeVisible();
});

for (const lang of ['de', 'en'] as const) {
  test('[TRIP-LEAVE] ' + lang + ' packing totals agree across both screens after checking and reloading', async ({ page }) => {
    await start(page, lang);
    await open(page, 'bags');
    const list = page.locator('[data-packlist]');
    await list.locator('summary').first().click();
    const status = list.locator('[data-pack-progress]');
    // Both the list and the separate packing preview have to finish loading.
    await status.locator('small').waitFor();
    await expect(status).toContainText(lang === 'de' ? 'Listeneinträge' : 'checklist entries');
    await expect(status).toContainText(lang === 'de' ? 'Einzelteile' : 'individual items');
    const numbers = async () => (await status.innerText()).match(/\d+/g)!.map(Number);
    const [, total, pieces] = await numbers();
    await list.locator('[data-item=helmet] input').check();
    await expect.poll(numbers).toEqual([1, total, pieces! - 1]);
    const next = await status.innerText();
    await open(page, 'go');
    const departure = page.locator('[data-actual-pack] [data-pack-progress]');
    await expect(departure).toHaveText(next);
    await page.reload();
    await expect(departure).toHaveText(next);
    await expect(page.locator('[data-inspection] input:checked')).toHaveCount(0);
    const multi = page.locator('[data-load-item]').filter({ has: page.locator('button[aria-label^="+ "]') }).first();
    await multi.locator('xpath=ancestor::details[1]/summary').click();
    await multi.getByRole('button', { name: /^\+ / }).click();
    const totals = async () => (await departure.innerText()).match(/\d+/g)!.map(Number);
    await expect.poll(totals).toEqual([1, total, pieces! - 2]);
    await open(page, 'bags');
    const toggle = list.locator('summary').first();
    if (await list.getAttribute('open') === null) await toggle.click();
    await status.locator('small').waitFor();
    await expect.poll(numbers).toEqual([1, total, pieces! - 2]);
    await list.locator('.pack-controls button').click();
    await list.locator('[data-item=helmet] button').click();
    await expect.poll(numbers).toEqual([0, total! - 1, pieces! - 2]);
    await open(page, 'go');
    await expect.poll(totals).toEqual([0, total! - 1, pieces! - 2]);
  });
}

test('[YOU-EXPORT-UI] optional archive and active ride have distinct preview labels', async ({ page }) => {
  const origin = await start(page);
  await page.goto(origin + '/#/you');
  const scope = page.locator('[data-export-scope]');
  await expect(scope).toContainText('Aktuelle Tour enthalten');
  await expect(scope).toContainText('Tourarchiv nicht enthalten');
  await page.locator('.you-transfer-choice input').first().check();
  await expect(scope).toContainText('Tourarchiv enthalten');
  await expect(scope).toContainText('Aktuelle Tour enthalten');
});

test('[TRIP-KIT] one German trip message, undo and a direct jump to the kit survive offline', async ({ page }) => {
  await page.setViewportSize({ width: 360, height: 800 });
  await start(page);
  await open(page, 'bags');
  await page.locator('[data-kit-preview] .btn-primary').click();
  await page.locator('#s3').waitFor({ state: 'visible' });
  await expect(page.locator('body')).toContainText('Kopie für diese Tour gespeichert');
  await expect(page.locator('body')).not.toContainText(/Trip copy saved|Try other bags freely|plan, with the route from Trip/);
  const jump = page.locator('#jumpToKit');
  await expect(jump).toBeInViewport();
  await jump.click();
  await expect(page.locator('#kitFind')).toBeInViewport();
  await expect(page.locator('#kitList .kititem').first()).toBeInViewport();
  await expect(page.locator('#freePlayStart')).toBeVisible();
  await page.locator('#backToWayfinch').click();
  await expect(page.locator('[data-kit-preview]')).toBeVisible();
  await page.goto(app!.origin + '/#/tools');
  await page.locator('.tool-pack .tool-entry a').click();
  await expect(page.locator('#skipRide')).toBeVisible();
  await page.locator('#skipRide').click();
  await page.locator('#crumbs [data-to="4"]').click();
  await expect(page.locator('#chooseKitBags')).toHaveText('Taschen auswählen');
  await expect(page.locator('#weightLine')).toBeHidden();
  await page.locator('#chooseKitBags').click();
  await expect(page.locator('#s2')).toBeVisible();
});

for (const lang of ['de', 'en'] as const) {
  test('[TRIP-KIT] ' + lang + ' undo removes only the new copy and returns to the preview', async ({ page }) => {
    await start(page, lang);
    const draft = JSON.stringify({
      trip: { nights: 5, sleep: 'camp' }, bags: [{ uid: 3, pos: 'seat', L: 10 }], kit: {},
      packed: { phone: true }, updatedAt: '2026-01-01T04:00:00Z',
    });
    await page.evaluate(value => localStorage.setItem('loadcheck:draft', value), draft);
    await open(page, 'bags');
    const preview = page.locator('[data-kit-preview]');
    await preview.locator('.btn-primary').click();
    const copies = () => page.evaluate(() => Object.keys(localStorage).filter(k => k.startsWith('loadcheck:kit-copy:')));
    const undo = page.locator('#handoffUndo');
    await undo.waitFor({ state: 'visible' });
    await expect(undo).toHaveText(lang === 'de' ? /Rückgängig/ : /Undo/);
    expect(await copies()).toHaveLength(1);
    await undo.click();
    await expect(preview).toBeVisible();
    expect(await copies()).toEqual([]);
    expect(await page.evaluate(() => localStorage.getItem('loadcheck:draft'))).toBe(draft);
  });
}
