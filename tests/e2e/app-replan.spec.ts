import AxeBuilder from '@axe-core/playwright';
import { expect, test, type Page } from '@playwright/test';
import type { StoreInPage } from './fixtures/store-page.ts';
import { atPosition, goOffline, loadApp, preparedTrip, removeBuilds, withStore, type LoadedApp } from './helpers.ts';

declare const __store: StoreInPage;
let app: LoadedApp | undefined;
test.afterEach(async () => { await app?.close(); app = undefined; });
test.afterAll(() => removeBuilds());
test.setTimeout(150_000);
test.use({ actionTimeout: 18_000 });

async function start(page: Page, nights: number, picked = false) {
  await page.clock.setFixedTime(new Date('2026-06-11T09:00:00Z'));
  app = await loadApp(page);
  const trip = await preparedTrip(page, 'heidelberg-strasbourg', { departureDate: '2026-06-11', nights });
  await page.evaluate(async ({ n, pin }) => {
    await __store.readSettings();
    await __store.writeSettings({ nights: n });
    if (pin) {
      const t = (await __store.readTrip())!;
      const basis = t.route.stages.slice(0, -1).map(s => s.endKm);
      const days = basis.map((km, i) => ({ km, placeId: 'picked-' + i, name: 'Inn ' + (i + 1), town: null, by: 'rider' as const }));
      await __store.saveTrip({ ...t, stops: { routeId: t.route.id, basis, days } });
    }
  }, { n: nights, pin: picked });
  if (nights === 2 && !picked) await atPosition(page, 25.5);
  await page.evaluate(() => navigator.serviceWorker.ready.then(() => undefined));
  await page.goto(app.origin + '/#/trip');
  await page.reload({ waitUntil: 'domcontentloaded' });
  await expect.poll(() => page.evaluate(() => !!navigator.serviceWorker.controller)).toBe(true);
  await goOffline(page);
  await withStore(page);
  const panel = page.locator('[data-replan]');
  await panel.locator(':scope > summary').click();
  return { panel, trip };
}

test('[TRIP-REPLAN] plan 20 km less, compare the stage finish and extra day, change nothing on discard', async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 680 });
  const { panel, trip } = await start(page, 2);
  const ends = () => page.evaluate(async () => (await __store.readTrip())!.route.stages.map(s => s.endKm));
  const before = trip.route.stages.map(s => s.endKm);
  const shortcut = panel.getByRole('button', { name: /20 km less/i });
  await shortcut.click();
  const preview = panel.locator('.rp-compare');
  await expect(preview).toContainText(/arrival.*\d\d:\d\d.*→.*\d\d:\d\d/i);
  await expect(preview).toContainText(/m ↑.*→.*m ↑/);
  await expect(preview).toContainText(/nights to review/i);
  expect(Number(await panel.locator('input[inputmode=decimal]').inputValue())).toBeCloseTo(before[0]! - 20, 1);
  await expect(panel.getByRole('listitem')).toHaveCount(3);
  expect(await ends()).toEqual(before);
  await panel.getByRole('button', { name: /compare.*extra day/i }).click();
  await expect(panel.getByRole('listitem')).toHaveCount(4);
  await expect(preview).toContainText(/arrival/i);
  await expect(panel.getByRole('button', { name: /compare.*same finish/i })).toBeVisible();
  expect(await ends()).toEqual(before);
  await panel.getByRole('button', { name: 'Discard' }).click();
  await expect(preview).toHaveCount(0);
  expect(await ends()).toEqual(before);
  expect(await panel.evaluate(el => el.scrollWidth <= el.clientWidth)).toBe(true);
});

test('[TRIP-REPLAN] German phone preview is optional, apply and undo keep the route, added day survives reload offline', async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 680 });
  await page.addInitScript(() => localStorage.setItem('copilot:language:v1', 'de'));
  const { panel, trip } = await start(page, 2);
  const button = (name: string) => panel.getByRole('button', { name, exact: true });
  const ends = () => page.evaluate(async () => (await __store.readTrip())!.route.stages.map(s => s.endKm));
  const original = trip.route.stages.map(s => s.endKm);
  const field = panel.getByLabel('Neue Tagesstrecke (km)');
  await field.fill('-3');
  await button('Neue Etappen ansehen').click();
  await expect(panel.getByRole('alert')).toContainText('mindestens');
  await panel.getByRole('button', { name: /Letzten Standort nutzen/ }).click();
  await expect(field).toHaveValue('25,5');
  await button('Neue Etappen ansehen').click();
  await expect(panel.locator('li')).toHaveCount(3);
  await expect(panel.locator('li').first()).toContainText('25,5 km');
  expect(await ends()).toEqual(original);
  await button('Verwerfen').click();
  await expect(panel.locator('li')).toHaveCount(0);
  expect(await ends()).toEqual(original);
  await button('Neue Etappen ansehen').click();
  await expect(button('Etappen übernehmen')).toBeVisible();
  expect(await panel.evaluate(el => el.scrollWidth <= el.clientWidth)).toBe(true);
  const scan = await new AxeBuilder({ page }).include('[data-replan]').analyze();
  expect(scan.violations.map(v => v.id)).toEqual([]);
  await button('Etappen übernehmen').click();
  await expect(panel.getByRole('status')).toContainText('als Variante gesichert');
  expect((await ends())[0]).toBe(25.5);
  await button('Rückgängig').click();
  await expect(panel.getByRole('status')).toContainText('wiederhergestellt');
  expect(await ends()).toEqual(original);
  await field.fill('25,5');
  await panel.getByLabel('Zeit für die restliche Strecke').selectOption('1');
  await button('Neue Etappen ansehen').click();
  await expect(panel.locator('li')).toHaveCount(4);
  await button('Etappen übernehmen').click();
  await expect(page.locator('.trip-days > li')).toHaveCount(4);
  const saved = await ends();
  await page.reload({ waitUntil: 'domcontentloaded' });
  await expect(page.locator('.trip-days > li')).toHaveCount(4);
  await withStore(page);
  expect(await ends()).toEqual(saved);
  expect(await page.evaluate(async () => (await __store.readTrip())!.route.hash)).toBe(trip.route.hash);
});

test('[TRIP-REPLAN] changing a chosen night needs acknowledgement, another night stays fixed', async ({ page }) => {
  const { panel, trip } = await start(page, 2, true);
  await panel.getByLabel('New distance for this day').fill('20');
  await panel.getByRole('button', { name: 'Preview new stages' }).click();
  const apply = panel.getByRole('button', { name: 'Apply new stages' });
  await expect(apply).toBeDisabled();
  await expect(panel.locator('li').nth(1)).toContainText('Inn 2');
  await panel.getByRole('checkbox', { name: /Inn 1/ }).check();
  await apply.click();
  await expect(panel.getByRole('status')).toContainText('previous plan');
  const current = await page.evaluate(() => __store.readTrip());
  expect(current?.route.stages[1]?.endKm).toBe(trip.route.stages[1]?.endKm);
  expect(current?.stops?.days[1]?.name).toBe('Inn 2');
  await panel.getByRole('button', { name: 'Undo' }).click();
  await expect(panel.getByRole('status')).toContainText('restored');
  expect(await page.evaluate(async () => (await __store.readTrip())?.stops?.days[0]?.name)).toBe('Inn 1');
});

test('[TRIP-REPLAN] an unfinished day ride can continue tomorrow', async ({ page }) => {
  const { panel } = await start(page, 0);
  await expect(panel.getByLabel('Time for the remaining route')).toHaveValue('1');
  await panel.getByLabel('New distance for this day').fill('55');
  await panel.getByRole('button', { name: 'Preview new stages' }).click();
  await expect(panel.locator('li')).toHaveCount(2);
  await panel.getByRole('button', { name: 'Apply new stages' }).click();
  await expect(page.locator('.trip-days > li')).toHaveCount(2);
  await expect(panel.getByLabel('Time for the remaining route')).toHaveValue('0');
});
