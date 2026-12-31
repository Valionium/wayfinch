// The Trip tab in a real browser, built with the launch switch on (plan Tasks 12 to 14).
import { readFileSync } from 'node:fs';
import AxeBuilder from '@axe-core/playwright';
import { expect, test } from '@playwright/test';
import type { Page } from '@playwright/test';
import { fixtureGpx, gpxText } from '../fixtures/gpx.ts';
import { placeAt } from '../fixtures/places.ts';
import { pointAtRouteKm } from '../../src/core/geo/project.ts';
import { loadFixtureRoute } from '../fixtures/packs/index.ts';
import { goOffline, loadApp, preparedTrip, removeBuilds, servePack, serveRainyWeather, withStore } from './helpers.ts';
import type { LoadedApp } from './helpers.ts';
import type { StoreInPage } from './fixtures/store-page.ts';

declare const __store: StoreInPage;

const json = (path: string) => JSON.parse(readFileSync(new URL(`../../contracts/${path}`, import.meta.url), 'utf8'));
const sample = json('bike-library/sample.json') as Record<string, unknown>[];
const full = json('load-summary/full.json') as Record<string, unknown>;
const SEED: Record<string, string> = {
  'loadcheck:bikeProfile': JSON.stringify(sample[0]),
  'loadcheck:bikeProfiles': JSON.stringify(sample),
  'loadcheck:summary:v1': JSON.stringify({ ...full, bikeId: sample[0]!.id }),
};

let app: LoadedApp | undefined;
test.afterEach(async () => { await app?.close(); app = undefined; });
test.afterAll(() => removeBuilds());

/** Everything the page says to its console as an error, or throws. */
function watch(page: Page): string[] {
  const problems: string[] = [];
  page.on('pageerror', (e) => problems.push(`pageerror: ${e.message}`));
  page.on('console', (m) => { if (m.type() === 'error') problems.push(`console: ${m.text()}`); });
  return problems;
}

const gpx = async (id: 'heidelberg-strasbourg' | 'alpine-pass' | 'loop', heights = true) => ({
  name: `${id}.gpx`, mimeType: 'application/gpx+xml', buffer: Buffer.from(await fixtureGpx(id, { heights })),
});

test('[TRIP-FIRST] with no trip the app opens on Trip, with route choices before the bike, at most 120 px tall', async ({ page }) => {
  const problems = watch(page);
  app = await loadApp(page);
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('Trip');
  // A new rider gets the first-run card here (wish 17, owner's answers of 9 Nov 2026), as tall as HINT-NEW allows; Later gives today's
  // line, which the 120 px hold for.
  await page.getByRole('button', { name: 'Later: show this smaller' }).click();
  const list = page.locator('.trip-main > *').first();
  await expect(list).toHaveClass(/trip-steps-list/);
  await expect(list.locator('> li').first()).toHaveAttribute('data-step', 'route');
  const first = list.locator('.trip-optional > .trip-bike');
  const route = (await list.locator('[data-add-route]').boundingBox())!;
  await expect(first.locator('svg.bk')).toBeVisible();
  const box = (await first.boundingBox())!;
  expect(box.y).toBeGreaterThanOrEqual(route.y + route.height);
  expect(box.height).toBeLessThanOrEqual(120);
  const top = (await page.locator('.trip-bike').boundingBox())!.y;
  for (const card of await page.locator('.trip-main .card').all()) expect((await card.boundingBox())!.y).toBeGreaterThan(top);
  expect(problems).toEqual([]);
});

test('[TRIP-FIRST] with a running trip (prepared, departing today) the app opens on Ahead; an address of its own is kept', async ({ page }) => {
  app = await loadApp(page);
  await preparedTrip(page, 'heidelberg-strasbourg', { departureDate: new Date().toISOString().slice(0, 10) });
  await page.evaluate(async () => {
    const db = await __store.openDb();
    await db.put('meta', { at: new Date(), steps: [], build: null, forecastFetchedAt: null, baselineYears: null }, 'route:preparedSteps');
  });
  await page.goto(`${app.origin}/`, { waitUntil: 'domcontentloaded' });
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('En route');
  await page.goto(`${app.origin}/#/trip`, { waitUntil: 'domcontentloaded' });
  await page.reload({ waitUntil: 'domcontentloaded' });
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('Trip');
});

test('[WIDE-RAIL] the bottom tabs cover Trip step markers as they scroll behind the bar', async ({ page }) => {
  await page.setViewportSize({ width: 360, height: 480 });
  app = await loadApp(page);
  const marker = page.locator('[data-step="bags"] .trip-dot');
  await expect(marker).toBeVisible();
  await expect.poll(() => marker.evaluate((dot) => {
    const tabs = document.querySelector('.tabs')!;
    const barTop = tabs.getBoundingClientRect().top;
    const rect = dot.getBoundingClientRect();
    window.scrollBy(0, rect.top - barTop - 8);
    const moved = dot.getBoundingClientRect();
    const x = moved.left + moved.width / 2;
    const y = moved.top + moved.height / 2;
    return y > tabs.getBoundingClientRect().top && tabs.contains(document.elementFromPoint(x, y));
  })).toBe(true);
});

test('[BK-WHERE-TRIP] Trip draws the bike with its bags and caption at its top, at most 120 px tall, and a tap goes to Look', async ({ page }) => {
  app = await loadApp(page);
  await page.evaluate((e) => { localStorage.clear(); for (const [k, v] of Object.entries(e)) localStorage.setItem(k, v); }, SEED);
  // The bike is a transition target before IndexedDB resolves. Keep that exact link through the first read.
  await page.addInitScript(() => {
    const observer = new MutationObserver(() => {
      const link = document.querySelector('.trip-bike .bike-tap');
      if (!link) return;
      link.setAttribute('data-first-bike', '');
      observer.disconnect();
    });
    observer.observe(document, { childList: true, subtree: true });
  });
  await page.reload({ waitUntil: 'domcontentloaded' });
  const figure = page.locator('.trip-bike figure');
  await expect(figure.locator('svg.bk')).toBeVisible();
  expect(await figure.locator('.bk-bag').count()).toBeGreaterThan(0);
  await expect(figure.locator('figcaption')).toBeVisible();
  expect((await figure.boundingBox())!.height).toBeLessThanOrEqual(120);
  const link = figure.getByRole('link', { name: /^Your bike: / });
  await expect(page.locator('[data-trip-loaded]')).toBeVisible();
  await expect(link).toHaveAttribute('data-first-bike', '');
  await expect(link).toHaveAttribute('href', `/tools/bags/#bike-details=${sample[0]!.id as string}&back=trip&section=look`);
  await link.click();
  // The bag planner opens that bike at Look and then removes the fragment (LC-LOOK-DEEP, sub-project 6).
  await expect(page).toHaveURL(`${app.origin}/tools/bags/`);
  await expect(page.locator('#bikeLookTitle')).toBeFocused();
  expect(await page.evaluate('BIKE_PROFILE_EDITOR_ID')).toBe(sample[0]!.id);
  await expect(page.locator('#bikeDetailsBack')).toHaveAttribute('href', '/#/trip');
});

test('[TRIP-ROUTE-CHOICE] first visit on a short phone: all three ways to add a route clear the tabs and each search sits beside its field', async ({ page }) => {
  await page.setViewportSize({ width: 360, height: 640 });
  app = await loadApp(page);
  const add = page.locator('[data-add-route]');
  const plan = add.getByRole('button', { name: 'Plan from A to B' });
  await expect(page.locator('.bike-hint-try')).toBeVisible();
  await expect(plan).toBeVisible();
  const choice = add.getByText('or sketch a route between towns', { exact: true });
  await expect(choice).toBeVisible();
  await page.evaluate(() => document.fonts.ready);
  for (const width of [360, 320]) {
    await page.setViewportSize({ width, height: 640 });
    const tabs = (await page.locator('nav.tabs').boundingBox())!;
    const hint = (await choice.boundingBox())!;
    expect(hint.y + hint.height).toBeLessThan((await plan.boundingBox())!.y);
    for (const target of [add.locator('label.file-pick'), plan, add.getByRole('button', { name: 'Imported GPX tracks' })]) {
      const box = (await target.boundingBox())!;
      expect(box.height).toBeGreaterThanOrEqual(44);
      expect(box.y).toBeGreaterThan(0);
      expect(box.y + box.height, `${width} px: ${await target.innerText()}`).toBeLessThanOrEqual(tabs.y);
    }
    await plan.click();
    for (const label of ['Start', 'End']) {
      const field = page.getByLabel(label, { exact: true });
      const input = (await field.boundingBox())!;
      const submit = (await field.locator('..').getByRole('button').boundingBox())!;
      expect(submit.x).toBeGreaterThanOrEqual(input.x + input.width);
      expect(Math.abs(input.y - submit.y)).toBeLessThan(1);
    }
    await plan.click();
    await page.evaluate(() => window.scrollTo(0, 0));
  }
});

test('[TRIP-ROUTE-CHOICE] the German route hint explains A-to-B before the rider opens it at 320 px', async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 640 });
  await page.addInitScript(() => localStorage.setItem('copilot:language:v1', 'de'));
  app = await loadApp(page);
  const add = page.locator('[data-add-route]');
  await expect(add.locator('#gpx-meaning')).toHaveText('Eine GPX-Datei enthält deinen genauen Streckenverlauf.');
  const choice = add.getByText('Grobe Strecke zwischen Orten', { exact: true });
  await expect(choice).toBeVisible();
  await page.evaluate(() => document.fonts.ready);
  const plan = add.locator('[data-plan-ab] button').first();
  const label = (await choice.boundingBox())!;
  const tabs = (await page.locator('nav.tabs').boundingBox())!;
  const button = (await plan.boundingBox())!;
  expect(label.y + label.height).toBeLessThan(button.y);
  expect(button.y + button.height).toBeLessThanOrEqual(tabs.y);
});

test('[TRIP-SUMMARY] the phone shortcut above the checklist takes focus to the route profile and days without leaving Trip', async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 640 });
  app = await loadApp(page);
  await page.locator('input[type=file]').setInputFiles(await gpx('heidelberg-strasbourg'));
  const step = page.locator('[data-getready]');
  await expect(step.locator('[data-prep]')).toBeVisible();
  const skip = step.getByRole('button', { name: 'Route profile and days' });
  await expect(skip).toBeVisible();
  const box = (await skip.boundingBox())!;
  expect(box.height).toBeGreaterThanOrEqual(44);
  // The worker can add or remove a warning while the rider reaches for this shortcut.
  expect(box.y + box.height).toBeLessThanOrEqual((await step.locator('[data-offline-status]').boundingBox())!.y);
  expect(box.y + box.height).toBeLessThanOrEqual((await step.locator('[data-prep]').boundingBox())!.y);
  const before = page.url();
  await skip.press('Enter');
  await expect(page.getByRole('heading', { name: 'Your route', exact: true })).toBeFocused();
  await expect(page.locator('[data-summary] svg[role=img]')).toBeInViewport();
  await expect(page.locator('[data-summary] li').first()).toBeInViewport();
  const firstDay = (await page.locator('[data-summary] .trip-days li').first().boundingBox())!;
  expect(firstDay.y).toBeLessThan((await page.locator('nav.tabs').boundingBox())!.y);
  await expect(page).toHaveURL(before);
});

test('[TRIP-TOUR-CHECK] [TRIP-START-COMPARE] a German offline check previews a later start, resets and responds to an edit', async ({ page }) => {
  const now = new Date('2026-06-09T14:00:00Z');
  await page.clock.setFixedTime(now);
  await page.addInitScript(() => localStorage.setItem('copilot:language:v1', 'de'));
  app = await loadApp(page);
  await preparedTrip(page, 'loop', { departureDate: '2026-06-10', places: true, atMs: now.getTime() });
  await page.evaluate(() => navigator.serviceWorker.ready.then(() => undefined));
  await page.goto(`${app.origin}/#/trip`);
  await page.reload({ waitUntil: 'domcontentloaded' });
  await expect.poll(() => page.evaluate(() => navigator.serviceWorker.controller !== null)).toBe(true);
  await goOffline(page);
  await page.reload({ waitUntil: 'domcontentloaded' });
  const check = page.locator('[data-tour-check]');
  await expect(check).toContainText('Tourcheck · Etappe 1');
  await expect(check).toContainText('Geplanter Start 08:30 Uhr');
  const comparison = check.locator('[data-start-compare]');
  const toggle = comparison.locator('summary');
  const preview = comparison.locator('[data-preview]');
  await expect(toggle).toBeVisible();
  await expect(preview).toBeHidden();
  await toggle.click();
  await expect(preview).toContainText('09:15 Uhr');
  await expect(preview).toContainText('Ankunft');
  await expect(check).toContainText('Geplanter Start 08:30 Uhr');
  expect(await check.evaluate((el) => el.scrollWidth <= el.clientWidth)).toBe(true);
  await toggle.press('Enter');
  await expect(preview).toBeHidden();
  await toggle.click();
  await check.getByRole('button', { name: 'Startzeit prüfen' }).click();
  const start = page.locator('#trip-start');
  await expect(start).toBeFocused();
  await expect(start).toHaveValue('08:30');
  await start.fill('09:00');
  await start.blur();
  await expect(check).toContainText('Geplanter Start 09:00 Uhr');
  await expect(preview).toBeHidden();
  await toggle.click();
  await expect(preview).toContainText('09:45 Uhr');
  await page.reload({ waitUntil: 'domcontentloaded' });
  await expect(check).toContainText('Geplanter Start 09:00 Uhr');
  await expect(preview).toBeHidden();
  await expect(check).toHaveCount(1);
  expect(await check.evaluate((el) => el.scrollWidth <= el.clientWidth)).toBe(true);
});

test('[TRIP-JOURNAL] offline photos, entered distances, correction and removal at 320px', async ({ page }) => {
  test.setTimeout(120_000);
  await page.setViewportSize({ width: 320, height: 680 });
  await page.clock.setFixedTime(new Date('2026-06-11T11:00:00Z'));
  await page.addInitScript(() => localStorage.setItem('copilot:language:v1', 'de'));
  app = await loadApp(page, { launch: true, path: '/#/trip' });
  await preparedTrip(page, 'heidelberg-strasbourg', { departureDate: '2026-06-10', nights: 2 });
  await page.evaluate(() => navigator.serviceWorker.ready.then(() => undefined));
  await page.reload({ waitUntil: 'domcontentloaded' });
  await expect.poll(() => page.evaluate(() => !!navigator.serviceWorker.controller)).toBe(true);
  await goOffline(page);
  const panel = page.locator('[data-journal]');
  const button = (name: string) => panel.getByRole('button', { name, exact: true });
  await panel.locator('summary').click();
  await button('Tag eintragen').click();
  await panel.getByLabel('Höhepunkt des Tages').fill('Flussufer');
  await panel.getByLabel('Gefahren (km)').fill('43,2');
  await panel.getByLabel('Anstieg (m)').fill('480');
  const png = await page.evaluate(() => {
    const canvas = document.createElement('canvas');
    canvas.width = 1800;
    canvas.height = 1200;
    return canvas.toDataURL().split(',')[1]!;
  });
  await panel.locator('[type=file]').setInputFiles({ name: 'private.png', mimeType: 'image/png', buffer: Buffer.from(png, 'base64') });
  await expect(panel.locator('img')).toHaveAttribute('src', /^data:image\/jpeg;base64,/);
  await page.evaluate(() => { document.documentElement.style.fontSize = '200%'; });
  await expect.poll(() => page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
  await button('Eintrag speichern').click();
  await expect(panel.locator('dl')).toContainText('43,2 km');
  await page.reload({ waitUntil: 'domcontentloaded' });
  await panel.locator('summary').click();
  const day = panel.locator('article');
  await expect(day).toContainText('Flussufer');
  await day.locator('img').scrollIntoViewIfNeeded();
  await expect.poll(() => day.locator('img').evaluate((img: HTMLImageElement) => img.naturalWidth)).toBe(1120);
  await expect(panel.locator('dl')).toContainText('480 m');
  const scan = await new AxeBuilder({ page }).include('[data-journal]').analyze();
  expect(scan.violations.map((v) => [v.id, v.nodes.map((n) => n.target)])).toEqual([]);
  await button('Eintrag bearbeiten').click();
  await button('Foto 1 entfernen').click();
  await panel.getByLabel('Gefahren (km)').fill('44');
  await button('Eintrag speichern').click();
  await expect(panel.locator('dl')).toContainText('44 km');
  await expect(day.locator('img')).toHaveCount(0);
  await button('Eintrag entfernen').click();
  await button('Entfernen bestätigen').click();
  await expect(day).toHaveCount(0);
});

test('[TRIP-BUDGET] estimate, record and correct expenses offline on a 320px German phone', async ({ page }) => {
  test.setTimeout(120_000);
  await page.setViewportSize({ width: 320, height: 680 });
  await page.clock.setFixedTime(new Date('2026-06-11T11:00:00Z'));
  await page.addInitScript(() => localStorage.setItem('copilot:language:v1', 'de'));
  app = await loadApp(page, { launch: true, path: '/#/trip' });
  await preparedTrip(page, 'heidelberg-strasbourg', { departureDate: '2026-06-10', nights: 2 });
  await page.evaluate(() => navigator.serviceWorker.ready.then(() => undefined));
  await page.reload({ waitUntil: 'domcontentloaded' });
  await expect.poll(() => page.evaluate(() => navigator.serviceWorker.controller !== null)).toBe(true);
  await goOffline(page);
  await page.addInitScript(() => Object.defineProperty(navigator, 'onLine', { value: false }));
  await page.reload({ waitUntil: 'domcontentloaded' });
  const panel = page.locator('[data-trip-budget]');
  const open = panel.locator(':scope > summary');
  const button = (name: string) => panel.getByRole('button', { name, exact: true });
  const planned = panel.locator('[data-cost-plan]');
  const spent = panel.locator('[data-cost-spent]');
  await open.click();
  await expect(open).toHaveText('Tagesbudget und Reisekosten');
  await expect(panel).toContainText('3 Etappen · 2 Nächte');
  await panel.getByLabel('Tagesbudget').fill('40');
  await panel.getByLabel('Essen und Trinken pro Tag').fill('12,50');
  await panel.getByLabel('Preis pro Nacht').fill('20');
  await panel.locator('[data-cost-nights] summary').click();
  await panel.getByLabel('Nacht 2').fill('0');
  await panel.locator('[data-cost-more] summary').click();
  await panel.getByLabel('An- und Abreise').fill('35.004');
  await expect(button('Plan speichern')).toBeDisabled();
  await panel.getByLabel('An- und Abreise').fill('35.00');
  await expect(planned).toContainText('92,50');
  await expect(planned).toContainText('27,50 € unter Budget');
  await button('Plan speichern').click();
  await button('Ausgabe eintragen').click();
  await expect(panel.getByLabel('Etappe', { exact: true })).toHaveValue('2');
  await panel.getByLabel('Betrag (EUR)').fill('49,90');
  await panel.getByLabel('Notiz (optional)').fill('<b>Fähre</b>');
  await panel.getByLabel('Kategorie').selectOption('travel');
  await expect(panel.getByRole('status')).toContainText('Über dem Tagesbudget · 9,90');
  await button('Ausgabe speichern').click();
  await expect(spent).toContainText('49,90');
  await expect(planned).toContainText('92,50');
  await page.reload({ waitUntil: 'domcontentloaded' });
  await open.click();
  await expect(spent).toContainText('70,10 € übrig');
  await expect(panel.locator('.expense-list')).toContainText('<b>Fähre</b>');
  await panel.locator('[data-cost-stages] summary').click();
  const days = panel.locator('tbody tr');
  await expect(days).toHaveCount(4);
  await expect(days.nth(1)).toContainText('49,90');
  await expect(days.nth(2)).toContainText('12,50');
  await expect(days.last()).toContainText('35,00');
  expect(await panel.evaluate((el) => el.scrollWidth <= el.clientWidth)).toBe(true);
  const scan = await new AxeBuilder({ page }).include('[data-trip-budget]').analyze();
  expect(scan.violations.map((v) => v.id)).toEqual([]);
  await button('Plan ändern').click();
  await expect(panel.getByLabel('Währung')).toBeDisabled();
  await button('Abbrechen').click();
  await button('Bearbeiten').click();
  await panel.getByLabel('Betrag (EUR)').fill('30');
  await expect(panel.getByRole('status')).toContainText('Vom Tagesbudget übrig · 10,00');
  await button('Ausgabe speichern').click();
  await expect(spent).toContainText('30,00');
  await button('Bearbeiten').click();
  await button('Ausgabe löschen').click();
  await button('Behalten').click();
  await button('Ausgabe löschen').click();
  await button('Ausgabe löschen').click();
  await expect(spent).toHaveCount(0);
  await expect(planned).toContainText('92,50');
});

test('[TRIP-BUDGET] a day ride skips lodging, supports a different currency and clearly shows overspending', async ({ page }) => {
  app = await loadApp(page, { launch: true, path: '/#/trip' });
  await preparedTrip(page, 'loop');
  await page.reload({ waitUntil: 'domcontentloaded' });
  const panel = page.locator('[data-trip-budget]');
  await panel.locator(':scope > summary').click();
  await panel.getByLabel('Currency').selectOption('GBP');
  await expect(panel.getByLabel('Cost per night')).toHaveCount(0);
  await expect(panel.locator('[data-cost-nights]')).toHaveCount(0);
  await panel.getByLabel('Daily budget').fill('10');
  await panel.getByLabel('Food and drink per day').fill('12.10');
  await expect(panel.getByRole('status')).toContainText('£2.10 over budget');
  await panel.getByRole('button', { name: 'Save plan' }).click();
  await panel.getByRole('button', { name: 'Add expense' }).click();
  await panel.getByLabel('Amount (GBP)').fill('0');
  await expect(panel.getByRole('button', { name: 'Save expense' })).toBeDisabled();
  await panel.getByLabel('Amount (GBP)').fill('15');
  await panel.getByRole('button', { name: 'Save expense' }).click();
  await expect(panel.locator('[data-cost-spent]')).toContainText('£5.00 over budget');
  expect(await panel.evaluate((el) => el.scrollWidth <= el.clientWidth)).toBe(true);
});

test('[TRIP-ALTERNATIVES] stage-specific Plan B, weather and map pins work offline without changing the route', async ({ page }) => {
  test.setTimeout(120_000);
  await page.setViewportSize({ width: 320, height: 680 });
  await page.clock.setFixedTime(new Date('2026-06-10T05:30:00Z'));
  await page.addInitScript(() => localStorage.setItem('copilot:language:v1', 'de'));
  app = await loadApp(page, { launch: true, path: '/#/trip' });
  const trip = await preparedTrip(page, 'heidelberg-strasbourg', { departureDate: '2026-06-10', nights: 1 });
  const km = trip.route.stages[1]!.startKm + 10;
  const station = pointAtRouteKm(trip.route, km);
  const start = pointAtRouteKm(trip.route, 0);
  const roof = pointAtRouteKm(trip.route, 5);
  const rail = placeAt('station', station.lat + 0.001, station.lon, { id: 'n161', name: 'Südbahnhof' });
  const shelter = placeAt('shelter', roof.lat, roof.lon, { id: 'n162', name: 'Offene Hütte', tags: { shelter_type: 'lean_to' } });
  await page.evaluate(async ({ rail, shelter, start, km, length }) => {
    const db = await __store.openDb();
    await db.put('places', rail);
    await db.put('places', shelter);
    await db.put('matches', { placeId: rail.id, km, offRouteM: 110 });
    await db.put('matches', { placeId: shelter.id, km: 5, offRouteM: 0 });
    await db.put('meta', [{ fromKm: 0, toKm: length }], 'route:savedKm');
    await db.put('meta', [{ fromKm: 0, toKm: length, timeZone: 'Europe/Berlin', country: 'DE', holidayZone: null }], 'route:zones');
    const hours = Array.from({ length: 10 }, (_, i) => ({
      at: new Date(Date.parse('2026-06-10T06:00:00Z') + i * 3600000), t: 17, pp: 80, mm: 1, code: 95,
      windMs: 1, gustMs: 3, windFrom: 0, rh: 80, ghi: 0,
    }));
    await db.put('forecast', { grid: [{ ...start, km: 0, hours }], fetchedAt: new Date(), has15: false, runs: [] }, 'current');
  }, { rail, shelter, start, km, length: trip.route.lengthKm });
  await page.evaluate(() => navigator.serviceWorker.ready.then(() => undefined));
  await page.reload({ waitUntil: 'domcontentloaded' });
  await expect.poll(() => page.evaluate(() => navigator.serviceWorker.controller !== null)).toBe(true);
  await goOffline(page);
  await page.addInitScript(() => Object.defineProperty(navigator, 'onLine', { value: false }));
  await page.reload({ waitUntil: 'domcontentloaded' });
  const panel = page.locator('[data-alternatives]');
  await panel.locator(':scope > summary').click();
  await expect(panel).toContainText('Gewitter möglich');
  await expect(panel).toContainText('keinen Blitzschutz');
  await expect(panel).not.toContainText('Offene Hütte');
  await panel.locator('#alt-kind').selectOption('train');
  await expect(panel).not.toContainText('Südbahnhof');
  await panel.getByLabel('Etappe für Plan B').selectOption('1');
  await panel.locator('#alt-kind').selectOption('train');
  await expect(panel).toContainText('Südbahnhof');
  await expect(panel).toContainText('Fahrradmitnahme prüfen');
  await expect(panel).toContainText('110 m abseits');
  expect(await panel.evaluate((el) => el.scrollWidth <= el.clientWidth)).toBe(true);
  const scan = await new AxeBuilder({ page }).include('[data-alternatives]').analyze();
  expect(scan.violations.map((v) => v.id)).toEqual([]);
  await panel.getByRole('button', { name: 'Auf Karte zeigen' }).click();
  const map = page.locator('[data-route-map]');
  await expect(map.locator('.wf-map-stop')).toContainText('Südbahnhof');
  await expect(map.locator('select').first()).toHaveValue('2');
  await expect(map.locator('.leaflet-container canvas')).toBeVisible();
  await expect(map.locator('[data-map-rain]')).toHaveCount(0);
  await map.getByLabel('Kartenausschnitt').selectOption('1');
  await expect(map.locator('[data-map-rain]')).toHaveCount(1);
  await expect(map.locator('[data-map-rain]')).toContainText('Gewitter möglich');
  await map.locator('[data-map-rain]').click();
  await expect(map.getByRole('slider')).toHaveValue('0');
  await map.getByLabel('Kartenausschnitt').selectOption('2');
  await expect(map.locator('[data-map-rain]')).toHaveCount(0);
  const ask = page.getByRole('button', { name: 'Finch fragen' });
  const dialog = page.getByRole('dialog', { name: 'Finch' });
  const entry = dialog.getByRole('textbox');
  await ask.click();
  await dialog.getByRole('button', { name: /Finch settings|Finch-Einstellungen/ }).click();
  await dialog.getByRole('button', { name: 'Finch einschalten' }).click();
  await entry.fill('Mein Campingplatz ist geschlossen');
  await entry.press('Enter');
  await dialog.getByRole('link', { name: /Zum Bereich/ }).click();
  await expect(panel.locator('#alt-kind')).toHaveValue('bed');
  await expect(panel.getByLabel('Etappe für Plan B')).toHaveValue('0');
  await ask.click();
  await entry.fill('Ich möchte auf Etappe 2 zum nächsten Bahnhof');
  await entry.press('Enter');
  await dialog.getByRole('link', { name: /Zum Bereich/ }).click();
  await expect(panel.locator('#alt-kind')).toHaveValue('train');
  await expect(panel.getByLabel('Etappe für Plan B')).toHaveValue('1');
  await expect(panel).toContainText('Südbahnhof');
  await withStore(page);
  expect((await page.evaluate(() => __store.readTrip()))?.route.hash).toBe(trip.route.hash);
  await panel.getByRole('link', { name: 'Unterwegs prüfen' }).click();
  await expect(page.locator('#chip-train')).toBeVisible();
});

test('[TRIP-ALTERNATIVES] no preparation or date still allows explicit emergency access without calling', async ({ page }) => {
  app = await loadApp(page, { launch: true, path: '/#/trip' });
  await preparedTrip(page, 'loop', { departureDate: null });
  await page.reload({ waitUntil: 'domcontentloaded' });
  const panel = page.locator('[data-alternatives]');
  await panel.locator('summary').click();
  await expect(panel).toContainText('Set a start date');
  await expect(panel).toContainText('Prepare offline');
  await expect(panel.locator('li, a[href^="tel:"]')).toHaveCount(0);
  await panel.getByRole('link', { name: 'Open emergency panel' }).click();
  await expect(page.locator('#chip-emergency')).toBeVisible();
  await expect(page.locator('#chip-emergency a[href^="tel:"]')).toHaveCount(0);
});

const openPackingList = async (page: Page) => {
  const bags = page.locator('[data-step=bags]');
  await bags.waitFor();
  if (!await bags.getAttribute('data-open')) await bags.locator('button').first().click();
  const panel = bags.locator('[data-packlist]');
  await panel.locator(':scope > summary').click();
  await expect(panel.locator('[data-item=helmet]')).toBeVisible();
  return panel;
};

test('[TRIP-PACKLIST] customise a camping list, calculate stage amounts and check items offline at 320px', async ({ page }) => {
  test.setTimeout(120_000);
  const now = new Date('2026-06-09T14:00:00Z');
  await page.setViewportSize({ width: 320, height: 680 });
  await page.clock.setFixedTime(now);
  await page.addInitScript(() => localStorage.setItem('copilot:language:v1', 'de'));
  app = await loadApp(page);
  const trip = await preparedTrip(page, 'heidelberg-strasbourg', { departureDate: '2026-06-10', places: true, nights: 1, atMs: now.getTime() });
  await page.evaluate(() => navigator.serviceWorker.ready.then(() => undefined));
  await page.goto(`${app.origin}/#/trip`);
  await page.reload({ waitUntil: 'domcontentloaded' });
  await expect.poll(() => page.evaluate(() => navigator.serviceWorker.controller !== null)).toBe(true);
  await goOffline(page);
  await page.addInitScript(() => Object.defineProperty(navigator, 'onLine', { value: false }));
  await page.reload({ waitUntil: 'domcontentloaded' });
  const panel = await openPackingList(page);
  const count = panel.getByRole('status');
  const helmet = panel.getByLabel('Helm', { exact: true });
  const kit = panel.locator('[data-kit=night]');
  await expect(panel).toContainText('Keine Vorhersage');
  await helmet.check();
  await expect(count).toContainText('1 von');
  await panel.getByRole('button', { name: 'Anpassen' }).click();
  await panel.getByLabel('Ich koche selbst').check();
  await kit.locator('summary').click();
  await expect(kit.locator('[data-item=stove]')).toBeVisible();
  await expect(kit.locator('[data-item=tent]')).toBeVisible();
  await panel.getByRole('button', { name: 'Proviant ausblenden' }).click();
  await expect(panel.getByRole('button', { name: 'Proviant wieder anzeigen' })).toBeVisible();
  await panel.getByRole('button', { name: 'Fertig' }).click();
  await expect(panel.locator('[data-item=food]')).toHaveCount(0);
  await panel.locator('#pack-extra').fill('<b>Brille</b>');
  await panel.getByRole('button', { name: 'Hinzufügen' }).click();
  const glasses = panel.getByLabel('<b>Brille</b>', { exact: true });
  await glasses.check();
  await expect(count).toContainText('2 von');
  const supplies = panel.locator('[data-pack-supply]');
  await supplies.locator('summary').click();
  await supplies.locator('button').click();
  const notes = page.locator('[data-stage-packing]');
  await notes.locator('[data-stage-supply] summary').click();
  const rate = notes.getByLabel('Wasser pro Stunde (Liter)');
  await rate.fill('0,6');
  await rate.blur();
  const total = new Intl.NumberFormat('de-DE', { maximumFractionDigits: 2 }).format(0.6 * trip.route.stages[1]!.ridingHours);
  await supplies.locator('select').selectOption({ index: 1 });
  await expect(supplies).toContainText(total + ' L');
  expect(await panel.evaluate((el) => el.scrollWidth <= el.clientWidth)).toBe(true);
  const scan = await new AxeBuilder({ page }).include('[data-packlist]').analyze();
  expect(scan.violations.map((v) => v.id)).toEqual([]);
  await page.reload({ waitUntil: 'domcontentloaded' });
  await openPackingList(page);
  await expect(helmet).toBeChecked();
  await expect(glasses).toBeChecked();
  await expect(kit.locator('[data-item=stove]')).toHaveCount(1);
  await expect(panel.locator('[data-item=food]')).toHaveCount(0);
  await panel.locator('.pack-controls input').check();
  await expect(helmet).toHaveCount(0);
  await panel.getByRole('button', { name: 'Anpassen' }).click();
  await panel.getByRole('button', { name: 'Häkchen entfernen' }).click();
  await expect(helmet).toBeChecked();
  await panel.getByRole('button', { name: 'Häkchen entfernen' }).click();
  await expect(helmet).not.toBeChecked();
  await expect(glasses).not.toBeChecked();
  await panel.getByRole('button', { name: 'Proviant wieder anzeigen' }).click();
  await expect(panel.locator('[data-item=food] input')).toBeEnabled();
  await panel.getByRole('button', { name: '<b>Brille</b> entfernen' }).click();
  await panel.getByRole('button', { name: 'Behalten' }).click();
  await expect(glasses).toBeVisible();
  await panel.getByRole('button', { name: '<b>Brille</b> entfernen' }).click();
  await panel.getByRole('button', { name: 'Eintrag löschen' }).click();
  await expect(panel.locator('[data-kit=personal]')).toHaveCount(0);
});

test('[TRIP-PACKLIST] English day ride before preparation uses the matching bag plan without changing it', async ({ page }) => {
  const plan = JSON.stringify({ ...full, bikeId: sample[0]!.id, departureDate: null, nights: 0, kit: { waterFilter: true } });
  await page.addInitScript((seed) => {
    for (const [k, v] of Object.entries(seed)) localStorage.setItem(k, v);
  }, { ...SEED, 'loadcheck:summary:v1': plan });
  app = await loadApp(page, { launch: true, path: '/#/trip' });
  await preparedTrip(page, 'loop');
  await page.reload({ waitUntil: 'domcontentloaded' });
  const panel = await openPackingList(page);
  await expect(panel).toContainText('Set a date');
  await expect(panel).toContainText('3 bags');
  await expect(panel.locator('[data-kit=night]')).toHaveCount(0);
  await panel.locator('[data-item=filter] input').check();
  await expect(panel.getByRole('status')).toContainText('1 of');
  expect(await page.evaluate(() => localStorage.getItem('loadcheck:summary:v1'))).toBe(plan);
  await page.locator('[data-planner-options] > summary').click();
  await expect(page.locator('[data-handoff] button').first()).toBeVisible();
});

test('[TRIP-MAP] explore a saved stage offline, link the map, profile, stops and gaps even at 320px', async ({ page }) => {
  test.setTimeout(120_000);
  const now = new Date('2026-06-09T14:00:00Z');
  await page.setViewportSize({ width: 320, height: 680 });
  await page.clock.setFixedTime(now);
  await page.addInitScript(() => localStorage.setItem('copilot:language:v1', 'de'));
  app = await loadApp(page);
  const trip = await preparedTrip(page, 'heidelberg-strasbourg', { departureDate: '2026-06-10', places: true, nights: 1, atMs: now.getTime() });
  const { points } = trip.route;
  trip.route.gpxStops = [points[3]!, points[points.length - 4]!].map(({ lat, lon }, i) =>
    ({ lat, lon, name: i ? '<b>Treffpunkt</b>' : 'Nur am ersten Tag' }));
  await page.evaluate(async (t) => { await __store.readTrip(); await __store.saveTrip(t); }, trip);
  await page.evaluate(() => navigator.serviceWorker.ready.then(() => undefined));
  await page.goto(`${app.origin}/#/trip`);
  await page.reload({ waitUntil: 'domcontentloaded' });
  await expect.poll(() => page.evaluate(() => navigator.serviceWorker.controller !== null)).toBe(true);
  await goOffline(page);
  // The phone's separate CPU-throttling CDP session can leave onLine true
  // across a reload even though network requests are blocked.
  await page.addInitScript(() => Object.defineProperty(navigator, 'onLine', { value: false }));
  await page.reload({ waitUntil: 'domcontentloaded' });
  const panel = page.locator('[data-route-map]');
  await panel.getByText('Streckenkarte', { exact: true }).click();
  await expect(panel.locator('.leaflet-container canvas')).toBeVisible();
  await expect(panel.getByRole('checkbox')).toBeDisabled();
  const scale = panel.locator('.leaflet-control-scale-line');
  const before = await scale.textContent();
  const group = panel.locator('.wf-cluster').nth(1);
  await expect(group).toHaveAttribute('title', /Stopps näher ansehen/);
  await group.click();
  await expect(scale).not.toHaveText(before!);
  await panel.getByLabel('Kartenausschnitt').selectOption('2');
  await expect(panel.locator('.leaflet-container canvas')).toBeVisible();
  await panel.locator('[data-kind=gpx]').click();
  const stop = panel.getByLabel('Stopp auf der Karte zeigen');
  await expect(stop).not.toContainText('Nur am ersten Tag');
  await stop.selectOption('0');
  await expect(panel.locator('.wf-map-stop')).toContainText('<b>Treffpunkt</b>');
  await expect(panel.locator('.wf-map-stop b')).toHaveCount(0);
  const slider = panel.getByRole('slider');
  await slider.press('Home');
  await expect(slider).toHaveValue('0');
  await slider.press('ArrowRight');
  await expect(slider).not.toHaveValue('0');
  await expect(panel.locator('.wf-map-profile svg')).toBeVisible();
  await panel.locator('[data-gap=water]').click();
  await expect(panel.locator('.wf-map-gap[role=status]')).toContainText('Trinkwasser · km');
  await expect(panel.locator('.wf-map-profile rect')).toBeVisible();
  await panel.getByRole('button', { name: 'Vergrößern' }).click();
  await panel.getByRole('button', { name: 'Ganze Strecke zeigen' }).click();
  await expect(panel.locator('.wf-map-profile rect')).toHaveCount(0);
  const preview = panel.locator('[data-map-time]');
  await preview.locator('summary').click();
  const time = preview.getByRole('slider', { name: 'Geplante Uhrzeit' });
  const distance = panel.getByLabel('Entfernung auf der Strecke');
  // Browsers serialise a range value at a different precision to the max attribute.
  const endpoint = await distance.evaluate((el: HTMLInputElement) => {
    const probe = el.cloneNode() as HTMLInputElement;
    probe.value = el.max;
    return probe.value;
  });
  await time.press('End');
  await expect(distance).toHaveValue(endpoint);
  await time.press('Home');
  await expect(distance).toHaveValue('0');
  await expect(time).toHaveAttribute('aria-valuetext', new RegExp(trip.startTime));
  await time.press('ArrowRight');
  await expect(distance).not.toHaveValue('0');
  await distance.press('End');
  await expect(time).toHaveValue((await time.getAttribute('max'))!);
  await expect(preview).toContainText('2026-06-11');
  expect(await panel.evaluate((el) => el.scrollWidth <= el.clientWidth)).toBe(true);
  const scan = await new AxeBuilder({ page }).include('[data-route-map]').analyze();
  expect(scan.violations.map((v) => v.id)).toEqual([]);
});

test('[TRIP-MAP] a dated single stage can be scrubbed offline before downloading places or weather', async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 680 });
  await page.clock.setFixedTime(new Date('2026-06-09T14:00:00Z'));
  app = await loadApp(page, { launch: true, path: '/#/trip' });
  const trip = await preparedTrip(page, 'alpine-pass', { departureDate: '2026-06-10' });
  await page.evaluate(() => navigator.serviceWorker.ready.then(() => undefined));
  await goOffline(page);
  await page.reload({ waitUntil: 'domcontentloaded' });
  const panel = page.locator('[data-route-map]');
  await panel.getByText('Route map', { exact: true }).click();
  await panel.locator('[data-map-time] summary').click();
  const time = panel.getByRole('slider', { name: 'Planned time' });
  await expect(time).toHaveAttribute('aria-valuetext', /08:30/);
  await expect(panel.locator('.wf-map-profile [data-grade]')).toHaveCount(trip.route.climbs.length);
  expect(trip.route.climbs.length).toBeGreaterThan(0);
  await expect(panel.locator('[data-map-grade]')).toContainText('%');
  await expect(panel).toContainText('No forecast');
  await expect(panel.locator('[data-gap], [data-map-rain]')).toHaveCount(0);
  await time.press('End');
  await expect(time).toHaveAttribute('aria-valuetext', new RegExp(String(Math.round(trip.route.lengthKm * 10) / 10) + ' km'));
  expect(await panel.evaluate(el => el.scrollWidth <= el.clientWidth)).toBe(true);
});

test('[TRIP-MAP] missing heights and places leave the route usable, streets require an explicit choice each time', async ({ page }) => {
  test.setTimeout(90_000);
  app = await loadApp(page, { launch: true, path: '/#/trip' });
  let tiles = 0;
  let outage = true;
  await page.route('https://tile.openstreetmap.org/**', (route) => {
    tiles++;
    if (outage) return route.abort();
    return route.fulfill({ contentType: 'image/svg+xml', body: '<svg xmlns="http://www.w3.org/2000/svg" width="256" height="256"/>' });
  });
  await page.locator('input[type=file]').first().setInputFiles(await gpx('loop', false));
  const panel = page.locator('[data-route-map]');
  const toggle = panel.getByText('Route map', { exact: true });
  await toggle.click();
  await expect(panel.locator('.leaflet-container canvas')).toBeVisible();
  await expect(panel).toContainText('No elevation profile');
  await expect(panel).toContainText('Save places');
  await expect(panel.locator('[data-gap]')).toHaveCount(0);
  const slider = panel.getByRole('slider');
  await slider.press('End');
  const end = await slider.inputValue();
  await panel.locator('.wf-map-host').click();
  await expect(slider).not.toHaveValue(end);
  expect(tiles).toBe(0);
  const streets = panel.getByRole('checkbox');
  await streets.click();
  await expect(panel).toContainText('Streets unavailable');
  await expect(streets).not.toBeChecked();
  await expect(panel.locator('.leaflet-container canvas')).toBeVisible();
  const failed = tiles;
  outage = false;
  await streets.check();
  await expect.poll(() => tiles).toBeGreaterThan(failed);
  await expect(panel.locator('.leaflet-tile-loaded').first()).toBeVisible();
  await toggle.click();
  await expect(panel.locator('.wf-map-host')).toHaveCount(0);
  await toggle.click();
  await expect(panel.locator('.leaflet-container canvas')).toBeVisible();
  await expect(streets).not.toBeChecked();
});

test('[TRIP-DAY-PLAN] share only the previewed stage offline, with personal stops by choice and a copy fallback', async ({ page }) => {
  test.setTimeout(120_000);
  await page.setViewportSize({ width: 320, height: 680 });
  const now = new Date('2026-06-09T14:00:00Z');
  await page.clock.setFixedTime(now);
  await page.addInitScript(() => {
    localStorage.setItem('copilot:language:v1', 'de');
    Object.defineProperty(navigator, 'share', { value: async (data: ShareData) => {
      localStorage.setItem('test-share', JSON.stringify(data));
    } });
    Object.defineProperty(navigator, 'clipboard', { value: { writeText: async (text: string) => {
      if (localStorage.getItem('deny')) throw new Error('denied');
      localStorage.setItem('test-copy', text);
    } } });
  });
  app = await loadApp(page);
  const trip = await preparedTrip(page, 'heidelberg-strasbourg', { departureDate: '2026-06-10', places: true, nights: 1, atMs: now.getTime() });
  const { points } = trip.route;
  trip.route.gpxStops = [points[3]!, points[points.length - 4]!].map(({ lat, lon }, i) =>
    ({ lat, lon, name: i ? 'Privater Treffpunkt' : 'Nur am ersten Tag' }));
  await page.evaluate(async (t) => { await __store.readTrip(); await __store.saveTrip(t); }, trip);
  await page.evaluate(() => navigator.serviceWorker.ready.then(() => undefined));
  await page.goto(`${app.origin}/#/trip`);
  await page.reload({ waitUntil: 'domcontentloaded' });
  await expect.poll(() => page.evaluate(() => navigator.serviceWorker.controller !== null)).toBe(true);
  await goOffline(page);
  await page.reload({ waitUntil: 'domcontentloaded' });
  const panel = page.locator('[data-day-plan]');
  await panel.getByText('Tagesplan teilen').click();
  const preview = panel.locator('[data-day-preview]');
  await expect(preview).toContainText('10. Juni 2026');
  await expect(preview).toContainText('08:30 Uhr');
  await expect(preview).not.toContainText('Nur am ersten Tag');
  await panel.getByRole('checkbox').check();
  await expect(preview).toContainText('Nur am ersten Tag');
  await panel.getByRole('combobox').selectOption('2');
  await expect(preview).toContainText('11. Juni 2026');
  await expect(preview).toContainText('Etappe 2');
  await expect(preview).toContainText('Ankunft');
  await expect(panel.getByRole('checkbox')).not.toBeChecked();
  await expect(preview).not.toContainText('Privater Treffpunkt');
  await panel.getByRole('checkbox').check();
  await expect(preview).toContainText('Privater Treffpunkt');
  await expect(preview).not.toContainText('Nur am ersten Tag');
  await panel.getByLabel('Nachricht ergänzen').fill('Treffen am Tor');
  await expect(preview).toContainText('Treffen am Tor');
  const text = await preview.textContent();
  expect(text).not.toContain(String(points[3]!.lat));
  expect(await page.evaluate(() => localStorage.getItem('test-share'))).toBeNull();
  await panel.getByRole('button', { name: 'Teilen …' }).click();
  expect(await page.evaluate(() => localStorage.getItem('test-share'))).toBe(JSON.stringify({ text }));
  const copy = panel.getByRole('button', { name: 'Kopieren' });
  await copy.click();
  await expect(panel.getByRole('status')).toHaveText('Kopiert.');
  expect(await page.evaluate(() => localStorage.getItem('test-copy'))).toBe(text);
  const file = page.waitForEvent('download');
  await panel.getByRole('button', { name: 'Als Text speichern' }).click();
  expect(readFileSync(await (await file).path(), 'utf8')).toBe(text);
  await page.evaluate(() => localStorage.setItem('deny', '1'));
  await copy.click();
  await expect(panel.getByRole('status')).toContainText('Markiere');
  expect(await panel.evaluate((el) => el.scrollWidth <= el.clientWidth)).toBe(true);
  const scan = await new AxeBuilder({ page }).include('[data-day-plan]').analyze();
  expect(scan.violations.map((v) => v.id)).toEqual([]);
});

test('[TRIP-DAY-PLAN] on a browser without sharing, an unprepared day still has a useful plan and no invented arrival', async ({ page }) => {
  await page.addInitScript(() => Object.defineProperty(navigator, 'share', { value: undefined }));
  app = await loadApp(page);
  await preparedTrip(page, 'loop', { departureDate: null });
  await page.reload({ waitUntil: 'domcontentloaded' });
  const panel = page.locator('[data-day-plan]');
  await panel.getByText('Share day plan').click();
  const preview = panel.locator('[data-day-preview]');
  await expect(preview).toContainText('No date yet');
  await expect(preview).toContainText('Riding time');
  await expect(preview).not.toContainText('Est. finish');
  await expect(panel.getByRole('button', { name: 'Share…' })).toHaveCount(0);
  await expect(panel.getByRole('button', { name: 'Save as text' })).toBeVisible();
});

test('[TRIP-VARIANTS] save, compare, switch and undo a start offline without replacing the active route', async ({ page }) => {
  const now = new Date('2026-06-09T14:00:00Z');
  await page.clock.setFixedTime(now);
  await page.addInitScript(() => localStorage.setItem('copilot:language:v1', 'de'));
  app = await loadApp(page);
  await preparedTrip(page, 'loop', { departureDate: '2026-06-10', places: true, atMs: now.getTime() });
  await page.evaluate(() => navigator.serviceWorker.ready.then(() => undefined));
  await page.goto(`${app.origin}/#/trip`);
  await page.reload({ waitUntil: 'domcontentloaded' });
  await expect.poll(() => page.evaluate(() => navigator.serviceWorker.controller !== null)).toBe(true);
  await goOffline(page);
  const panel = page.locator('[data-variants]');
  const check = page.locator('[data-tour-check]');
  const table = panel.getByRole('table');
  const a = panel.getByRole('combobox').first();
  const b = panel.getByRole('combobox').last();
  await panel.getByText('Tourvarianten vergleichen').click();
  await panel.getByLabel('Name der Variante').fill('Später los');
  await panel.getByLabel('Tägliche Startzeit').fill('09:15');
  await panel.getByRole('button', { name: 'Variante speichern' }).click();
  await expect(table).toContainText('08:30');
  await expect(table).toContainText('09:15');
  await expect(table).toContainText('Ankunft');
  await expect(check).toContainText('Geplanter Start 08:30 Uhr');
  await page.reload({ waitUntil: 'domcontentloaded' });
  await panel.locator('summary').click();
  await expect(b.locator('option:checked')).toHaveText('Später los');
  await panel.getByRole('button', { name: 'Neue Variante' }).click();
  await panel.getByLabel('Name der Variante').fill('Früh starten auf der langen Strecke');
  await panel.getByLabel('Tägliche Startzeit').fill('06:30');
  await panel.getByRole('button', { name: 'Variante speichern' }).click();
  await a.selectOption({ label: 'Später los' });
  await expect(table).toContainText('06:30');
  await expect(table).toContainText('09:15');
  await expect(table).not.toContainText('08:30 Uhr');
  expect(await panel.evaluate((el) => el.scrollWidth <= el.clientWidth)).toBe(true);
  await a.selectOption({ label: 'Aktueller Plan' });
  await b.selectOption({ label: 'Später los' });
  await panel.getByRole('button', { name: 'Start übernehmen' }).click();
  await expect(check).toContainText('Geplanter Start 09:15 Uhr');
  await expect(table).toContainText('08:30');
  await panel.getByRole('button', { name: 'Start übernehmen' }).click();
  await expect(check).toContainText('Geplanter Start 08:30 Uhr');
  await panel.getByRole('button', { name: 'Variante löschen' }).click();
  await panel.getByRole('button', { name: 'Abbrechen' }).click();
  await expect(b.locator('option:checked')).toHaveText('Später los');
  await panel.getByRole('button', { name: 'Variante löschen' }).click();
  await panel.getByRole('button', { name: 'Endgültig löschen' }).click();
  await expect(b.locator('option')).toHaveCount(2);
  await expect(b.locator('option:checked')).toHaveText('Früh starten auf der langen Strecke');
});

test('[TRIP-VARIANT-PLAN] switch offline, share the checked second day and restore the old plan after reload', async ({ page }) => {
  const now = new Date('2026-06-09T14:00:00Z');
  await page.clock.setFixedTime(now);
  if (test.info().project.name !== 'app-laptop') await page.setViewportSize({ width: 320, height: 680 });
  await page.addInitScript(() => localStorage.setItem('copilot:language:v1', 'de'));
  app = await loadApp(page);
  await preparedTrip(page, 'loop', { departureDate: '2026-06-10', places: true, atMs: now.getTime() });
  await page.evaluate(() => navigator.serviceWorker.ready.then(() => undefined));
  await page.goto(`${app.origin}/#/trip`);
  await page.reload({ waitUntil: 'domcontentloaded' });
  await expect.poll(() => page.evaluate(() => navigator.serviceWorker.controller !== null)).toBe(true);
  await goOffline(page);
  const panel = page.locator('[data-variants]');
  const days = page.locator('.trip-days > li');
  const check = page.locator('[data-tour-check]');
  const use = panel.getByRole('button', { name: 'Variante übernehmen' });
  await panel.locator('summary').click();
  await panel.getByLabel('Name der Variante').fill('Entspannt');
  await panel.getByLabel('Tägliche Startzeit').fill('07:15');
  await panel.getByText('Fahrtage oder Tempo ändern').click();
  await panel.getByLabel('Fahrtage', { exact: true }).fill('2');
  await panel.locator('#variant-speed').fill('20');
  await panel.getByRole('button', { name: 'Variante speichern' }).click();
  await expect(days).toHaveCount(1);
  await expect(panel.getByRole('table')).toContainText('20 km/h');
  await use.click();
  await expect(days).toHaveCount(2);
  await expect(check).toContainText('Geplanter Start 07:15 Uhr');
  await expect(panel.getByRole('status')).toContainText('Variante übernommen');
  await expect(panel.getByRole('table')).toContainText('Vorheriger Plan');
  expect(await panel.evaluate((el) => el.scrollWidth <= el.clientWidth)).toBe(true);
  await panel.getByRole('button', { name: 'Tagesplan öffnen' }).click();
  const share = page.locator('[data-day-plan]');
  await share.getByRole('combobox').selectOption('2');
  const preview = share.locator('[data-day-preview]');
  await expect(preview).toContainText('11. Juni 2026');
  await expect(preview).toContainText('07:15 Uhr');
  await expect(preview).toContainText('Ankunft');
  await page.reload({ waitUntil: 'domcontentloaded' });
  await expect(days).toHaveCount(2);
  await panel.locator('summary').click();
  await expect(panel.getByRole('table')).toContainText('Vorheriger Plan');
  await panel.getByRole('button', { name: 'Zum vorherigen Plan' }).click();
  await expect(days).toHaveCount(1);
  await expect(check).toContainText('Geplanter Start 08:30 Uhr');
  await expect(panel.getByRole('table')).toContainText('Entspannt');
});

test('[TRIP-VARIANT-PLAN] choose either saved alternative on an unprepared mountain route without inventing a check', async ({ page }) => {
  app = await loadApp(page);
  await page.locator('input[type=file]').setInputFiles(await gpx('alpine-pass'));
  const panel = page.locator('[data-variants]');
  const days = page.locator('.trip-days > li');
  await panel.locator('summary').click();
  const save = async (label: string, count: string, speed: string) => {
    await panel.getByLabel('Variant name').fill(label);
    await panel.getByLabel('Departure date').fill('');
    await panel.getByText('Change days or speed').click();
    await panel.getByLabel('Riding days').fill(count);
    await panel.locator('#variant-speed').fill(speed);
    await panel.getByRole('button', { name: 'Save variant' }).click();
    await expect(panel.getByRole('table')).toContainText(label);
  };
  await save('Five days', '5', '20');
  await panel.getByRole('button', { name: 'New variant' }).click();
  await save('Seven days', '7', '17');
  await panel.getByRole('combobox').first().selectOption({ label: 'Five days' });
  await expect(panel.getByRole('button', { name: 'Use plan B' })).toBeVisible();
  await panel.getByRole('button', { name: 'Use plan A' }).click();
  await expect(days).toHaveCount(5);
  await panel.getByRole('button', { name: 'Open day plan' }).click();
  const share = page.locator('[data-day-plan]');
  await share.getByRole('combobox').selectOption('5');
  await expect(share.locator('[data-day-preview]')).toContainText('No date yet');
  await expect(share.locator('[data-day-preview]')).not.toContainText('Finish around');
  await panel.getByRole('combobox').last().selectOption({ label: 'Seven days' });
  await panel.getByRole('button', { name: 'Use this plan' }).click();
  await expect(days).toHaveCount(7);
  await expect(share.getByRole('option')).toHaveCount(7);
  await expect(panel.getByRole('table')).toContainText('Five days');
  await expect(panel.getByRole('table')).toContainText('17 km/h');
});

test('[TRIP-VARIANTS] preview a new stage split then compare a different GPX without mixing their checks', async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 640 });
  app = await loadApp(page);
  await page.locator('input[type=file]').setInputFiles(await gpx('loop'));
  const panel = page.locator('[data-variants]');
  const days = page.locator('.trip-days > li');
  await panel.getByText('Compare trip variants').click();
  await panel.getByLabel('Variant name').fill('Two easy days');
  await panel.getByText('Change days or speed').click();
  await panel.getByLabel('Riding days').fill('2');
  await panel.getByLabel('Flat speed, unloaded (km/h)').fill('20');
  await panel.getByRole('button', { name: 'Save variant' }).click();
  const table = panel.getByRole('table');
  await expect(table).toContainText('20 km/h');
  await expect(table).toContainText('Day 2');
  await expect(days).toHaveCount(1);
  await expect(panel.getByRole('button', { name: 'Use this start' })).toHaveCount(0);
  await page.locator('[data-step="route"]').getByRole('button', { name: 'Change: Route' }).click();
  await page.locator('input[type=file]').setInputFiles(await gpx('alpine-pass'));
  await page.locator('[data-replace]').getByRole('button', { name: 'Replace route' }).click();
  await expect(page.locator('[data-summary]')).toContainText('Gotthard');
  await page.reload({ waitUntil: 'domcontentloaded' });
  await panel.locator('summary').click();
  await expect(table).toContainText('Heilbronn loop');
  await expect(table).toContainText('Gotthard');
  await expect(panel.getByRole('button', { name: 'Use this plan' })).toHaveCount(0);
  await expect(panel).toContainText('Open the route for “Two easy days”');
  await expect(table).toContainText('Elevation gain');
  await expect(table).not.toContainText('Est. finish');
  expect(await panel.evaluate((el) => el.scrollWidth <= el.clientWidth)).toBe(true);
  const scan = await new AxeBuilder({ page }).include('[data-variants]').analyze();
  expect(scan.violations.map((v) => v.id)).toEqual([]);
  await panel.getByRole('button', { name: 'New variant' }).click();
  await panel.getByLabel('Variant name').fill('Mountain days');
  await panel.getByText('Change days or speed').click();
  await panel.getByLabel('Riding days').fill('5');
  await panel.getByRole('button', { name: 'Save variant' }).click();
  await expect(table).toContainText('Longest stage');
  const last = table.getByRole('rowheader', { name: 'Day 5', exact: true });
  await expect(last).toHaveCount(0);
  await panel.getByRole('button', { name: 'Compare all stages' }).click();
  await expect(last).toBeVisible();
  await panel.getByRole('button', { name: 'Hide stages' }).click();
  await expect(last).toHaveCount(0);
});

test('[W-BAG-REACH] check bottles offline, keep the actual water and review a new bag on return', async ({ page }) => {
  const now = new Date('2026-06-09T14:00:00Z');
  await page.clock.setFixedTime(now);
  if (test.info().project.name !== 'app-laptop') await page.setViewportSize({ width: 320, height: 680 });
  app = await loadApp(page);
  await preparedTrip(page, 'loop', { departureDate: '2026-06-10', atMs: now.getTime() });
  await page.evaluate(async ({ seed, at }) => {
    localStorage.setItem('copilot:language:v1', 'de');
    for (const [k, v] of Object.entries(seed)) localStorage.setItem(k, v);
    const db = await __store.openDb();
    await db.put('meta', { capacityL: 3 }, 'profile');
    await db.put('waterLeft', { at: new Date(at), confirmed: true, litres: 0.4 }, 'current');
  }, { seed: SEED, at: now.getTime() });
  await page.goto(`${app.origin}/#/trip`);
  await page.evaluate(() => navigator.serviceWorker.ready.then(() => undefined));
  await page.reload({ waitUntil: 'domcontentloaded' });
  await expect.poll(() => page.evaluate(() => navigator.serviceWorker.controller !== null)).toBe(true);
  await goOffline(page);
  await page.reload({ waitUntil: 'domcontentloaded' });
  const check = page.locator('[data-carry-check]');
  await expect(check).toContainText('Welche Flaschen erreichst du?');
  await expect(check).toContainText('Profilwert von 3 L');
  await check.getByLabel(/Unterrohr/).check();
  await check.getByRole('button', { name: '0,75 L bestätigen' }).click();
  await expect(check).toContainText('0,75 L erreichbar');
  await page.reload({ waitUntil: 'domcontentloaded' });
  await expect(check).toContainText('0,75 L erreichbar');
  await withStore(page);
  const amounts = () => page.evaluate(async () => {
    const i = (await __store.readInputs(new Date()))!;
    return [i.reachableL, i.waterLeft?.litres, i.profile.capacityL];
  });
  expect(await amounts()).toEqual([0.75, 0.4, 3]);
  // A second tab saves a changed frame bag. The bottle sizes themselves stay the same.
  const other = await page.context().newPage();
  await other.goto(`${app.origin}/#/tools`);
  await other.evaluate(() => {
    const key = 'loadcheck:summary:v1';
    const plan = JSON.parse(localStorage.getItem(key)!);
    plan.bags.items[0].shape = 0;
    localStorage.setItem(key, JSON.stringify(plan));
  });
  await other.close();
  await expect(check.getByLabel(/Unterrohr/)).not.toBeChecked();
  await expect(check).toContainText('Welche Flaschen erreichst du?');
  expect(await amounts()).toEqual([null, 0.4, 3]);
  await check.getByLabel(/Sitzrohr/).check();
  await check.getByRole('button', { name: '0,5 L bestätigen' }).click();
  await expect(check).toContainText('0,5 L erreichbar');
  expect(await amounts()).toEqual([0.5, 0.4, 3]);
  await page.goto(`${app.origin}/#/you`);
  await expect(check).toContainText('0,5 L erreichbar');
  await check.getByRole('button').click();
  await expect(check.getByLabel(/Sitzrohr/)).toBeChecked();
  expect(await check.evaluate((el) => el.scrollWidth <= el.clientWidth)).toBe(true);
});

test('[TRIP-GPX] a real GPX file becomes the route: figures, profile and days show, and they are still there after a reload', async ({ page }) => {
  const problems = watch(page);
  app = await loadApp(page);
  const help = page.getByRole('button', { name: 'How do I get a GPX file?' });
  const guide = page.locator('dialog[aria-label="How do I get a GPX file?"]');
  await expect(page.locator('[data-choose-hint]')).toBeHidden();
  await expect(page.locator('.trip-route-or')).toHaveText('or sketch a route between towns');
  const plan = page.getByRole('button', { name: 'Plan from A to B', exact: true });
  const saved = page.getByRole('button', { name: 'Imported GPX tracks', exact: true });
  await expect(saved).toBeVisible();
  await expect(saved).toHaveAttribute('aria-expanded', 'false');
  await expect(plan).toHaveAttribute('aria-expanded', 'false');
  await expect(page.getByLabel('Start', { exact: true })).toBeHidden();
  await plan.click();
  await expect(page.getByLabel('Start', { exact: true })).toBeVisible();
  await page.getByRole('button', { name: 'Choosing start and end points' }).click();
  await expect(page.getByRole('dialog')).toContainText('For a rough plan of a longer trip, start with two towns.');
  await page.getByRole('button', { name: 'Close', exact: true }).click();
  await plan.click();
  await expect(guide).toBeHidden();
  await help.click();
  await expect(guide.locator('[data-choose-hint]')).toContainText('trip prep, bike repairs and stops');
  await expect(guide.getByText('Download GPX file', { exact: false })).toBeVisible();
  await expect(guide.getByText('Strava website', { exact: false })).toBeVisible();
  await expect(guide.getByText('Ride with GPS app', { exact: false })).toBeVisible();
  await expect(guide.getByText('Downloads in your Files app', { exact: false })).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(guide).toBeHidden();
  await expect(help).toBeFocused();
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
  await page.locator('input[type=file]').setInputFiles(await gpx('heidelberg-strasbourg'));
  const summary = page.locator('[data-summary]');
  await expect(summary).toContainText('Fixture: Heidelberg to Strasbourg');
  await expect(summary).toContainText(/\d+(\.\d)? km · [\d,]+ m up/);
  await expect(summary.locator('svg[role=img]')).toBeVisible();
  expect(await summary.locator('ol li').count()).toBeGreaterThanOrEqual(1);
  await expect(page.getByText('Day 1 ·').first()).toBeVisible();
  await page.getByRole('button', { name: 'Date, nights & settings', exact: true }).click();
  await expect(page.getByText(/Suggested: \d+ days? · \d+ nights?/)).toBeVisible();
  const nights = page.getByRole('spinbutton', { name: 'Nights', exact: true });
  await nights.fill('3');
  await nights.press('Tab');
  await expect(summary.locator('ol li')).toHaveCount(4);
  await page.reload({ waitUntil: 'domcontentloaded' });
  await expect(page.locator('[data-summary]')).toContainText('Fixture: Heidelberg to Strasbourg');
  await expect(summary.locator('ol li')).toHaveCount(4);
  expect(problems).toEqual([]);
});

test('[TRIP-GPX] Android offers a document filter and a fallback, and an external GPX uses the same replacement confirmation', async ({ page }) => {
  await page.addInitScript(() => {
    Object.defineProperty(navigator, 'userAgent', { value: 'Mozilla/5.0 (Linux; Android 15) Chrome/145.0 Mobile Safari/537.36' });
    type Launch = { files: { getFile: () => Promise<File> }[] };
    const pending: Launch[] = [];
    let consume: ((launch: Launch) => void) | undefined;
    Object.defineProperty(window, 'launchQueue', { value: { setConsumer(fn: (launch: Launch) => void) {
      consume = fn;
      pending.splice(0).forEach(fn);
    } } });
    window.addEventListener('test-open-file', (event) => {
      const { name, text } = (event as CustomEvent<{ name: string; text: string }>).detail;
      const launch = { files: [{ getFile: async () => new File([text], name, { type: 'application/gpx+xml' }) }] };
      if (consume) consume(launch);
      else pending.push(launch);
    });
  });
  app = await loadApp(page);
  const primary = page.getByLabel('Choose a GPX file', { exact: true });
  await expect(primary).toHaveAttribute('accept', /application\/gpx\+xml/);
  await expect(page.getByText('A GPX file contains your exact route.')).toBeVisible();
  const help = page.getByRole('button', { name: 'How do I get a GPX file?' });
  const guide = page.getByRole('dialog', { name: 'How do I get a GPX file?' });
  const fallback = page.getByLabel('Browse all files', { exact: true });
  await expect(guide).toBeHidden();
  await expect(page.getByText('Browse all files', { exact: true })).toBeVisible();
  expect(await fallback.getAttribute('accept')).toBeNull();
  await help.click();
  await expect(guide.getByText(/start region must be unlocked/i)).toBeVisible();
  await expect(guide.getByRole('link', { name: 'Komoot export help' })).toHaveAttribute('href', /^https:\/\/support\.komoot\.com\/hc\/en-us\/articles\/10115477099674/);
  await page.keyboard.press('Escape');
  await expect(help).toBeFocused();
  const chooser = page.waitForEvent('filechooser');
  await page.getByText('Browse all files', { exact: true }).click();
  const downloaded = await gpx('loop');
  await (await chooser).setFiles({ ...downloaded, name: 'download', mimeType: 'application/octet-stream' });
  const summary = page.locator('[data-summary]');
  await expect(summary).toContainText('Fixture: Heilbronn loop');

  await page.getByRole('navigation').getByRole('link', { name: 'You' }).click();
  await page.getByLabel('Language for trip planning').selectOption('de');
  await page.reload();
  await expect(page.getByLabel('Sprache für Tourplanung')).toHaveValue('de');

  const next = await gpx('heidelberg-strasbourg');
  await page.evaluate((detail) => window.dispatchEvent(new CustomEvent('test-open-file', { detail })), { name: next.name, text: next.buffer.toString() });
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('Tour');
  await expect(page.getByText('Eine GPX-Datei enthält deinen genauen Streckenverlauf.')).toBeVisible();
  await expect(page.getByText('Alle Dateien durchsuchen', { exact: true })).toBeVisible();
  await expect(page.getByLabel('Alle Dateien durchsuchen', { exact: true })).not.toHaveAttribute('accept');
  const confirm = page.getByRole('alertdialog', { name: 'Deine Strecke ersetzen?' });
  await expect(confirm).toBeVisible();
  await expect(summary).toContainText('Fixture: Heilbronn loop');
  await confirm.getByRole('button', { name: 'Strecke ersetzen' }).click();
  await expect(summary).toContainText('Fixture: Heidelberg to Strasbourg');
});

test('[AB-FORM] German route entry covers place search, privacy help and saving an A-to-B route', async ({ page }) => {
  test.skip(!['app-phone', 'app-phone-light'].includes(test.info().project.name), 'narrow phone in both themes');
  await page.addInitScript(() => localStorage.setItem('copilot:language:v1', 'de'));
  await page.route('https://geocoding-api.open-meteo.com/**', async (route) => {
    const name = new URL(route.request().url()).searchParams.get('name');
    const [longitude, latitude] = name === 'Heidelberg' ? [8.69, 49.4] : [8.44, 49.32];
    await route.fulfill({ json: { results: [{ name, country: 'Deutschland', latitude, longitude }] } });
  });
  await page.route('https://routing.openstreetmap.de/**', (route) => route.fulfill({ json: {
    code: 'Ok', routes: [{ geometry: { type: 'LineString', coordinates: [[8.69, 49.4], [8.58, 49.36], [8.44, 49.32]] } }],
  } }));
  app = await loadApp(page);
  const form = page.locator('[data-plan-ab]');
  await expect(form).toHaveAttribute('lang', 'de');
  await form.getByRole('button', { name: 'Start und Ziel eingeben', exact: true }).click();
  await form.getByRole('button', { name: 'Welche Daten werden gesendet?' }).click();
  const help = form.getByRole('dialog', { name: 'Welche Daten werden gesendet?' });
  await expect(help).toContainText('Der Routenplaner erhält die beiden ausgewählten Punkte.');
  await help.getByRole('button', { name: 'Schließen' }).click();
  await form.getByRole('searchbox', { name: 'Start' }).fill('Heidelberg');
  await form.getByRole('searchbox', { name: 'Start' }).press('Enter');
  await form.getByRole('button', { name: /Heidelberg/ }).click();
  const end = form.getByRole('searchbox', { name: 'Ziel' });
  await expect(end).toBeFocused();
  await end.fill('Speyer');
  await end.press('Enter');
  await form.getByRole('button', { name: /Speyer/ }).click();
  await form.getByRole('button', { name: 'Strecke planen', exact: true }).click();
  await expect(page.locator('[data-summary]')).toContainText('Heidelberg – Speyer');
  await expect(page.locator('[data-step="getready"] h2')).toBeFocused();
});

test('[TRIP-DETAILS-ALL] German trip details keep a date, nights and pace after reopening', async ({ page }) => {
  test.skip(!['app-phone', 'app-phone-light'].includes(test.info().project.name), 'narrow phone in both themes');
  await page.addInitScript(() => localStorage.setItem('copilot:language:v1', 'de'));
  app = await loadApp(page);
  await page.locator('[data-add-route] input[type=file]').first().setInputFiles({
    name: 'heidelberg-strasbourg.gpx', mimeType: 'application/gpx+xml', buffer: Buffer.from(await fixtureGpx('heidelberg-strasbourg')),
  });
  const route = page.locator('[data-step="route"]');
  await route.getByRole('button', { name: 'Ändern: Strecke' }).click();
  const panel = route.locator('[data-trip-details]');
  await panel.getByRole('button', { name: 'Datum und Nächte festlegen', exact: true }).click();
  const date = panel.getByLabel('Abreisedatum');
  await date.fill('2026-12-20');
  await date.blur();
  const nights = panel.getByRole('spinbutton', { name: 'Nächte', exact: true });
  await nights.fill('1');
  await nights.blur();
  await panel.getByRole('radio', { name: 'Gemütlich' }).check();
  await expect(panel.getByText('Vorschlag:', { exact: false })).toBeVisible();
  await expect(panel.getByLabel('Tempo in der Ebene, ohne Gepäck (km/h)')).toHaveAttribute('inputmode', 'decimal');

  const helpButton = panel.getByRole('button', { name: 'Tourdetails', exact: true });
  await helpButton.click();
  const help = panel.getByRole('dialog', { name: 'Tourdetails' });
  await expect(help).toContainText(/20\. Dez.*1 Nacht.*Gemütlich/);
  await page.reload({ waitUntil: 'domcontentloaded' });
  await route.getByRole('button', { name: 'Ändern: Strecke' }).click();
  await helpButton.click();
  await expect(help).toContainText(/20\. Dez.*1 Nacht.*Gemütlich/);
  await help.getByRole('button', { name: 'Schließen' }).click();
  await panel.getByRole('button', { name: 'Datum und Nächte festlegen', exact: true }).click();
  await expect(date).toHaveValue('2026-12-20');
  await expect(nights).toHaveValue('1');
  await expect(panel.getByRole('radio', { name: 'Gemütlich' })).toBeChecked();
});

// The owner's device check of 5 November: the link opened #/you/legal, which showed only the heading "You".
test('[TRIP-ATTRIBUTION] Licences under the route opens the licences page, in flight mode too; #/you/legal shows You at its legal links', async ({ page }) => {
  const problems = watch(page);
  app = await loadApp(page);
  await expect.poll(() => page.evaluate(async () => (await navigator.serviceWorker.getRegistrations()).length)).toBe(1);
  await page.evaluate(() => navigator.serviceWorker.ready);
  await page.reload({ waitUntil: 'domcontentloaded' });
  await expect.poll(() => page.evaluate(() => navigator.serviceWorker.controller !== null)).toBe(true);
  await page.locator('input[type=file]').setInputFiles(await gpx('loop'));
  await goOffline(page);
  await page.locator('[data-summary]').getByRole('link', { name: 'Licences', exact: true }).click();
  await expect(page).toHaveURL(`${app.origin}/legal/licences/`);
  await expect(page.getByRole('heading', { level: 1 })).toContainText(/Licences and data/);
  await expect(page.locator('main').getByRole('navigation', { name: 'Legal pages' })).toBeVisible();
  await expect(page.locator('main')).not.toContainText('Drafted by an AI'); // LEGAL-NO-AI-LINE (the owner's ruling of 14 Nov 2026)
  await page.goto(`${app.origin}/#/you/legal`, { waitUntil: 'domcontentloaded' });
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('You');
  await expect(page.locator('[data-legal-links]').getByRole('link', { name: 'Licences and data', exact: true })).toBeInViewport();
  expect(problems).toEqual([]);
});

test('[TRIP-GPX] after import the prepare button is above the tabs and step two has focus on a short phone', async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 640 });
  await page.addInitScript(() => localStorage.setItem('copilot:language:v1', 'de'));
  app = await loadApp(page);
  await page.locator('[data-add-route] input[type=file]').first().setInputFiles(await gpx('heidelberg-strasbourg'));
  const step = page.locator('[data-step="getready"]');
  await expect(step.locator('h2')).toBeFocused();
  const prepare = step.getByRole('button', { name: 'Strecke für offline vorbereiten', exact: true });
  await expect(prepare).toBeInViewport({ ratio: 1 });
  expect((await prepare.boundingBox())!.y + (await prepare.boundingBox())!.height).toBeLessThan((await page.locator('.tabs').boundingBox())!.y);
});

test('[TRIP-GPX-BAD] a bad file is refused in words and the route stays; a second route asks first', async ({ page }) => {
  app = await loadApp(page);
  await page.locator('input[type=file]').setInputFiles(await gpx('loop'));
  await expect(page.locator('[data-summary]')).toContainText('Heilbronn loop');
  // With a route, the file picker is in the Route step, which its Change opens (TRIP-STEPS).
  await page.locator('[data-step="route"]').getByRole('button', { name: 'Change: Route' }).click();
  await page.locator('input[type=file]').setInputFiles({ name: 'notes.gpx', mimeType: 'application/gpx+xml', buffer: Buffer.from('<gpx><oops') });
  await expect(page.getByRole('alert').filter({ hasText: 'did not read as a GPX' })).toContainText('Your current route is unchanged.');
  await expect(page.locator('[data-summary]')).toContainText('Heilbronn loop');
  await page.locator('input[type=file]').setInputFiles(await gpx('alpine-pass'));
  const ask = page.locator('[data-replace]');
  await expect(ask).toContainText('Replace your route?');
  await ask.getByRole('button', { name: 'Cancel' }).click();
  await expect(ask).toHaveCount(0);
  await expect(page.locator('[data-summary]')).toContainText('Heilbronn loop');
  await page.locator('input[type=file]').setInputFiles(await gpx('alpine-pass'));
  await page.locator('[data-replace]').getByRole('button', { name: 'Replace route' }).click();
  await expect(page.locator('[data-summary]')).toContainText('Gotthard');
});

test('[TRIP-FIRST-REVIEW] a first ride from GPX to the offline bike computer export in German', async ({ page }) => {
  test.setTimeout(180_000);
  if (test.info().project.name.startsWith('app-phone')) await page.setViewportSize({ width: 320, height: 680 });
  await page.clock.setFixedTime(new Date('2026-06-09T04:30:00Z'));
  await page.addInitScript(() => localStorage.setItem('copilot:language:v1', 'de'));
  app = await loadApp(page);
  await servePack(page, 'heidelberg-strasbourg');
  await serveRainyWeather(page);
  const { lat, lon } = (await loadFixtureRoute('heidelberg-strasbourg')).points[5]!;
  const xml = (await fixtureGpx('heidelberg-strasbourg')).replace('<trk>', `<wpt lat="${lat}" lon="${lon}"><name>Mein Brunnen</name></wpt><trk>`);
  const add = page.locator('[data-add-route]');
  await add.locator('input[type=file]').first().setInputFiles({ name: 'reise.gpx', mimeType: 'application/gpx+xml', buffer: Buffer.from(xml) });
  await expect(page.locator('[data-added]')).toContainText('1 eigener Stopp');
  await expect(page.locator('[data-prep]')).not.toContainText('Roadside repairs');
  await page.locator('[data-added] button.btn-primary').click();
  await expect(page.locator('[data-prepare-result]')).toBeVisible({ timeout: 120_000 });
  await page.evaluate((summary) => localStorage.setItem('loadcheck:summary:v1', JSON.stringify(summary)), full);
  await page.evaluate(() => navigator.serviceWorker.ready.then(() => undefined));
  await expect.poll(() => page.evaluate(() => navigator.serviceWorker.controller !== null)).toBe(true);
  await goOffline(page);
  await page.reload({ waitUntil: 'domcontentloaded' });
  // Today's prepared ride opens on En route once the store has loaded.
  await expect(page.locator('a[href="#/ahead"][aria-current="page"]')).toHaveText('Unterwegs');
  await page.locator('a[href="#/trip"]').filter({ hasText: /^Tour$/ }).first().click();
  const check = page.locator('[data-tour-check]');
  if (test.info().project.name.startsWith('app-phone')) {
    await expect(page.locator('.trip-jump')).toHaveText('Tourcheck und Stopps');
    await page.getByRole('button', { name: /Tourcheck und Stopps/ }).click();
    await expect(check).toBeInViewport();
  }
  await expect(check).toContainText('45 Min.');
  await check.locator('summary').click();
  await expect(check.locator('table')).toContainText('Ziel');
  await expect(check.locator('table')).toContainText('+45 Min.');
  await check.locator('summary').click();
  const capacity = page.locator('[data-carry-check]');
  await expect(page.locator('.trip-bike .bike-caption')).toContainText('Reiserad mit deinen Packtaschen');
  await capacity.getByLabel(/Unterrohr/).check();
  await capacity.getByRole('button', { name: '0,75 L bestätigen' }).click();
  await expect(capacity).toContainText('0,75 L erreichbar');
  const own = page.locator('[data-gpx-stops]');
  await own.locator('summary').click();
  await expect(own.getByText('Mein Brunnen')).toBeVisible();
  await expect(own.locator('.gpx-location')).toBeHidden();
  await own.getByLabel('Koordinaten anzeigen').check();
  await expect(own.locator('.gpx-location')).toBeVisible();
  const nav = page.locator('[data-nav-export]');
  await nav.locator('summary').click();
  const stop = nav.locator('li').filter({ hasText: 'Mein Brunnen' });
  await expect(stop).toContainText('Auf der Strecke');
  await expect(stop.getByRole('button', { name: /Umweg prüfen/ })).toHaveCount(0);
  await stop.getByRole('checkbox').check();
  const file = page.waitForEvent('download');
  await nav.getByRole('button', { name: 'GPX speichern' }).click();
  const gpx = readFileSync(await (await file).path(), 'utf8');
  expect(gpx.match(/<wpt /g)).toHaveLength(1);
  expect(gpx).toContain('<name>Mein Brunnen</name>');
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
});

test('[TRIP-NAV] [TRIP-DETOUR] check one stop on request and download only the chosen locations offline', async ({ page }) => {
  await page.addInitScript(() => localStorage.setItem('copilot:language:v1', 'de'));
  if (test.info().project.name.startsWith('app-phone')) await page.setViewportSize({ width: 320, height: 680 });
  app = await loadApp(page);
  let requests = 0;
  await page.context().route('https://routing.openstreetmap.de/**', async (r) => {
    requests++;
    const path = new URL(r.request().url()).pathname;
    const waypoints = path.split('/').at(-1)!.split(';').map((p) => ({ location: p.split(',').map(Number) }));
    await r.fulfill({ json: { code: 'Ok', waypoints, routes: [{ legs: [
      { distance: 620, duration: 180 }, { distance: 1070, duration: 240 },
    ] }] } });
  });
  const xml = '<gpx><wpt lat="49.05" lon="8.002"><name>Café &amp; Markt</name></wpt>'
    + '<wpt lat="49.01" lon="8"><name>Brunnen</name></wpt><wpt lat="50" lon="9"><name>Privat</name></wpt>'
    + '<trk><trkseg><trkpt lat="49" lon="8"/><trkpt lat="49.1" lon="8"/></trkseg></trk></gpx>';
  await page.locator('input[type=file]').first().setInputFiles({ name: 'tour.gpx', mimeType: 'application/gpx+xml', buffer: Buffer.from(xml) });
  const nav = page.locator('[data-nav-export]');
  await nav.locator('summary').click();
  await nav.getByRole('button', { name: /Umweg prüfen.*Café/ }).click();
  await expect(nav).toContainText('Luftlinie');
  await expect(nav).toContainText('FOSSGIS');
  await expect(nav).toContainText('protokolliert die Anfrage');
  expect(requests).toBe(0);
  await nav.getByRole('button', { name: 'Radweg prüfen' }).click();
  await expect(nav).toContainText('1,7 km hin und zurück · ca. 7 Min.');
  expect(requests).toBe(1);
  await expect.poll(() => page.evaluate(() => navigator.serviceWorker.controller !== null)).toBe(true);
  await goOffline(page);
  await page.reload({ waitUntil: 'domcontentloaded' });
  await nav.locator('summary').click();
  await nav.getByRole('checkbox', { name: /Café/ }).check();
  await nav.getByRole('checkbox', { name: /Brunnen/ }).check();
  await expect(nav).toContainText('2 von 3 Stopps');
  expect(await nav.evaluate((el) => el.scrollWidth <= el.clientWidth)).toBe(true);
  const download = async (label: string) => {
    const pending = page.waitForEvent('download');
    await nav.getByRole('button', { name: label }).click();
    return readFileSync(await (await pending).path(), 'utf8');
  };
  const gpx = await download('GPX speichern');
  expect(gpx).toContain('<wpt lat="49.05" lon="8.002"><name>Café &amp; Markt</name>');
  expect(gpx.indexOf('Brunnen')).toBeLessThan(gpx.indexOf('Café'));
  expect(gpx.match(/<wpt /g)).toHaveLength(2);
  expect(gpx.match(/<trkpt /g)).toHaveLength(2);
  const sheet = await download('Stoppliste speichern');
  expect(sheet).toContain('Café & Markt');
  expect(sheet).toContain('Brunnen');
  expect(gpx + sheet).not.toContain('Privat');
  expect(requests).toBe(1);
});

test('[TRIP-GPX-STOPS] personal stops reopen offline in Trip and En route, separate from map suggestions', async ({ page }) => {
  app = await loadApp(page);
  const file = page.locator('input[type=file]').first();
  const markup = '<gpx><wpt lat="49.04" lon="8.002"><name>Café &amp; Bakery</name></wpt>'
    + '<wpt lat="49.01" lon="8"><name>Tap</name></wpt><wpt lat="50" lon="9"><name>Far away</name></wpt>'
    + '<trk><trkseg><trkpt lat="49" lon="8"/><trkpt lat="49.1" lon="8"/></trkseg></trk></gpx>';
  await file.setInputFiles({ name: 'stops.gpx', mimeType: 'application/gpx+xml', buffer: Buffer.from(markup) });
  const list = page.locator('[data-gpx-stops]');
  await expect(list.locator('summary')).toHaveText('My GPX stops (3)');
  await list.locator('summary').click();
  await expect(list.locator('li bdi')).toHaveText(['Tap', 'Café & Bakery', 'Far away']);
  await expect(list.locator('li').nth(1)).toContainText('49.04, 8.002');
  await expect(list.locator('li').last()).toContainText('No match within 1 km');
  await expect(page.locator('[data-resupply]')).toHaveCount(0);
  await page.evaluate(() => navigator.serviceWorker.ready.then(() => undefined));
  await page.reload({ waitUntil: 'domcontentloaded' });
  await expect.poll(() => page.evaluate(() => navigator.serviceWorker.controller !== null)).toBe(true);
  await goOffline(page);
  await page.goto(`${app.origin}/#/ahead`, { waitUntil: 'domcontentloaded' });
  await page.reload({ waitUntil: 'domcontentloaded' });
  await expect(page.locator('[data-ahead="answers"]')).toBeVisible();
  await list.locator('summary').click();
  await expect(list.locator('li').first()).toContainText('Tap');
  await expect(list.locator('li').first()).toContainText('km ahead');
  await expect(list.locator('li')).toHaveCount(3);
});

test('[YOU-TRANSFER] a private backup moves a saved GPX trip between offline browsers without duplicating it', async ({ page, browser }) => {
  test.setTimeout(120_000);
  await page.addInitScript(() => localStorage.setItem('copilot:language:v1', 'de'));
  app = await loadApp(page, { launch: true, path: '/#/trip' });
  const companion = await browser.newContext({ viewport: { width: 320, height: 680 } });
  try {
    const other = await companion.newPage();
    await other.goto(app.origin + '/#/you');
    await page.locator('input[type=file]').setInputFiles(await gpx('loop'));
    await expect(page.locator('[data-summary]')).toContainText('Heilbronn loop');
    for (const p of [page, other]) {
      await p.evaluate(async () => { await navigator.serviceWorker.ready; });
      await expect.poll(() => p.evaluate(() => !!navigator.serviceWorker.controller)).toBe(true);
      await goOffline(p);
    }
    const lib = page.locator('[data-library]');
    await lib.locator('.trip-ab-toggle').click();
    await lib.getByRole('button', { name: 'Aktuelle Tour speichern' }).click();
    await lib.getByLabel('Name der Tour').fill('Neckar am Morgen');
    await lib.getByRole('button', { name: 'Speichern', exact: true }).click();
    await expect(lib.getByRole('status')).toContainText('gespeichert');
    const variants = page.locator('[data-variants]');
    await variants.locator('summary').click();
    await variants.getByLabel('Name der Variante').fill('Später los');
    await variants.getByLabel('Tägliche Startzeit').fill('09:15');
    await variants.getByRole('button', { name: 'Variante speichern' }).click();
    await expect(variants.getByRole('table')).toContainText('09:15');
    await page.goto(app.origin + '/#/you');
    const data = page.locator('[data-export-import]');
    await data.getByLabel('Gespeicherte Reisen, GPX-Strecken und Varianten mitsichern').check();
    await expect(data).toContainText('unverschlüsselt');
    await expect(data).toContainText('Du → Daten');
    const download = page.waitForEvent('download');
    await data.getByRole('button', { name: 'Daten exportieren' }).click();
    const file = await download;
    expect(file.suggestedFilename()).toMatch(/^wayfinch-transfer-.*\.json$/);
    const path = await file.path();
    const picker = other.locator('#you-import');
    const preview = other.locator('[data-import-preview]');
    const imported = other.locator('[data-imported]');
    const damaged = JSON.parse(readFileSync(path, 'utf8')) as { library: { tracks: unknown[] } };
    damaged.library.tracks = [];
    await picker.setInputFiles({ name: 'bad.json', mimeType: 'application/json', buffer: Buffer.from(JSON.stringify(damaged)) });
    await expect(preview.getByRole('alert')).toContainText('could not be verified');
    await expect(preview.getByRole('button', { name: 'Import this file' })).toHaveCount(0);
    await picker.setInputFiles(path);
    await expect(preview).toContainText('Backup from');
    await expect(preview).toContainText('Saved trips · 1');
    await expect(preview).toContainText('GPX routes · 1');
    await expect(preview).toContainText('Variants · 1');
    await expect(preview).toContainText('3 new');
    await other.evaluate(() => { document.documentElement.style.fontSize = '200%'; });
    await expect.poll(() => other.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
    await other.evaluate(() => { document.documentElement.style.fontSize = ''; });
    const audit = await new AxeBuilder({ page: other }).include('[data-export-import]').analyze();
    expect(audit.violations.map((v) => [v.id, v.nodes.map((n) => n.target)])).toEqual([]);
    await preview.getByRole('button', { name: 'Import this file' }).click();
    await expect(imported).toContainText('Added 3');
    await expect(imported).toContainText('Prepare this route');
    await picker.setInputFiles(path);
    await expect(preview).toContainText('3 already here');
    await expect(preview.locator('[data-import-warnings]')).toBeVisible();
    await preview.getByLabel('Add only the library').check();
    await expect(preview.locator('[data-import-warnings]')).toHaveCount(0);
    await preview.getByRole('button', { name: 'Import this file' }).click();
    await expect(imported).toContainText('Added 0');
    await other.goto(app.origin + '/#/trip');
    await expect(other.locator('[data-summary]')).toContainText('Heilbronn loop');
    await other.locator('[data-library] .trip-ab-toggle').click();
    await expect(other.locator('.tour-entry')).toHaveCount(1);
    await expect(other.locator('.tour-entry')).toContainText('Neckar am Morgen');
    await other.locator('[data-variants] summary').click();
    await expect(other.locator('[data-variants] table')).toContainText('09:15');
  } finally { await companion.close(); }
});

test('[TRIP-PROPOSAL] two separate browsers exchange a proposal and a revised start offline without replacing the active trip', async ({ page, browser }) => {
  test.setTimeout(120_000);
  await page.addInitScript(() => localStorage.setItem('copilot:language:v1', 'de'));
  app = await loadApp(page, { launch: true, path: '/#/trip' });
  const companion = await browser.newContext({ viewport: { width: 320, height: 680 } });
  try {
    const other = await companion.newPage();
    await other.goto(app.origin + '/#/trip');
    await page.locator('input[type=file]').setInputFiles(await gpx('loop'));
    await expect(page.locator('[data-summary]')).toContainText('Heilbronn loop');
    for (const p of [page, other]) {
      await expect.poll(() => p.evaluate(() => !!navigator.serviceWorker.controller)).toBe(true);
      await goOffline(p);
      await p.locator('[data-library] .trip-ab-toggle').click();
      await p.locator('.proposals summary').click();
    }
    const sender = page.locator('.proposals');
    const receiver = other.locator('.proposals');
    await sender.getByRole('button', { name: 'Diese Reise vorschlagen' }).click();
    await sender.getByLabel('Name des Vorschlags').fill('Neckar');
    await sender.getByLabel('Nachricht an die Gruppe').fill('Coffee?');
    await sender.getByLabel('Vorgeschlagene Startzeit').fill('08:00');
    await expect(sender).toContainText('GPS-Strecke');
    const audit = await new AxeBuilder({ page }).include('.proposals').analyze();
    expect(audit.violations.map((v) => [v.id, v.nodes.map((n) => n.target)])).toEqual([]);
    const file = page.waitForEvent('download');
    await sender.getByRole('button', { name: 'Vorschlagsdatei speichern' }).click();
    const proposal = await (await file).path();
    const upload = receiver.locator('input[type=file]');
    await upload.setInputFiles({ name: 'test.json', mimeType: 'application/json', buffer: Buffer.from('{}') });
    await expect(receiver.getByRole('alert')).toBeVisible();
    await upload.setInputFiles(proposal);
    await expect(receiver).toContainText('Coffee?');
    await expect(receiver).toContainText('08:00');
    await expect(other.locator('.tour-entry')).toHaveCount(0);
    await receiver.getByRole('button', { name: 'Suggest a change' }).click();
    await receiver.getByLabel('Proposed start').fill('09:30');
    await receiver.getByLabel('Riding days').selectOption('2');
    await receiver.getByLabel('Message to the group').fill('See you later');
    await other.evaluate(() => { document.documentElement.style.fontSize = '200%'; });
    await expect.poll(() => other.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
    const reply = other.waitForEvent('download');
    await receiver.getByRole('button', { name: 'Save proposal file' }).click();
    await sender.getByRole('button', { name: 'Abbrechen' }).click();
    await sender.locator('input[type=file]').setInputFiles(await (await reply).path());
    await expect(sender).toContainText('09:30');
    await expect(sender).toContainText('See you later');
    await sender.getByRole('button', { name: 'Als Variante speichern' }).click();
    await expect(sender.getByRole('status')).toContainText('Zum Vergleich gespeichert');
    await expect(page.locator('[data-summary]')).toContainText('Heilbronn loop');
    await receiver.getByRole('button', { name: 'Cancel' }).click();
    await receiver.getByRole('button', { name: 'Save in Saved trips' }).click();
    await expect(other.locator('.tour-entry')).toContainText('Neckar');
    await expect(other.locator('[data-summary]')).toHaveCount(0);
  } finally { await companion.close(); }
});

test('[TRIP-LIBRARY] reopen a past trip offline on a new date without losing the next trip or the original', async ({ page }) => {
  await page.clock.setFixedTime(new Date('2026-06-10T09:00:00Z'));
  await page.addInitScript(() => localStorage.setItem('copilot:language:v1', 'de'));
  if (test.info().project.name !== 'app-laptop') await page.setViewportSize({ width: 320, height: 680 });
  app = await loadApp(page);
  const lib = page.locator('[data-library]');
  const toggle = lib.getByRole('button', { name: 'Gespeicherte Reisen', exact: true });
  const summary = page.locator('[data-summary]');
  const save = async (name: string) => {
    await toggle.click();
    await lib.getByRole('button', { name: 'Aktuelle Tour speichern' }).click();
    await lib.getByLabel('Name der Tour').fill(name);
    await lib.getByRole('button', { name: 'Speichern', exact: true }).click();
    await expect(lib.getByRole('status')).toContainText('gespeichert');
  };
  await toggle.click();
  await expect(lib).toContainText('Füge zuerst eine Strecke hinzu');
  await toggle.click();
  await page.locator('input[type=file]').setInputFiles(await gpx('loop'));
  await expect(summary).toContainText('Heilbronn loop');
  const changeDate = async (value: string) => {
    const step = page.locator('[data-step="route"]');
    await step.getByRole('button', { name: 'Ändern: Strecke' }).click();
    await step.getByRole('button', { name: 'Datum und Nächte festlegen', exact: true }).click();
    const date = step.getByLabel('Abreisedatum');
    await date.fill(value);
    await date.blur();
    await expect(page.locator('[data-trip-line]').first()).toContainText(value === '2026-05-01' ? 'Mai' : 'Sep');
  };
  await changeDate('2026-05-01');
  await save('Mai am Neckar');
  await expect(lib.locator('[data-period="past"]')).toContainText('Mai am Neckar');
  await page.evaluate(() => navigator.serviceWorker.ready.then(() => undefined));
  await page.reload({ waitUntil: 'domcontentloaded' });
  await expect.poll(() => page.evaluate(() => navigator.serviceWorker.controller !== null)).toBe(true);
  await goOffline(page);
  await changeDate('2026-09-10');
  await save('Spätsommer');
  await expect(lib.locator('[data-period="upcoming"]')).toContainText('Spätsommer');
  await lib.getByRole('button', { name: /Mai am Neckar/ }).click();
  await expect(lib.getByLabel('Abreisedatum')).toHaveValue('2026-05-01');
  await lib.getByLabel('Abreisedatum').fill('2026-10-12');
  await expect(lib).toContainText('Fahrtfortschritt und Offline-Daten');
  expect(await lib.evaluate((el) => el.scrollWidth <= el.clientWidth)).toBe(true);
  const scan = await new AxeBuilder({ page }).include('[data-library]').analyze();
  expect(scan.violations.map((v) => v.id)).toEqual([]);
  await lib.getByRole('button', { name: 'Tour öffnen' }).click();
  await expect(lib).toContainText('Tour geöffnet');
  await expect(page.locator('[data-trip-line]').first()).toContainText('Okt');
  await page.reload({ waitUntil: 'domcontentloaded' });
  await toggle.click();
  await expect(lib.locator('[data-period="upcoming"]')).toContainText('Spätsommer');
  await expect(lib.locator('[data-period="past"]')).toContainText('Mai am Neckar');
  await expect(lib.locator('li')).toHaveCount(2);
  await lib.getByRole('button', { name: /Mai am Neckar/ }).click();
  await expect(lib.getByLabel('Abreisedatum')).toHaveValue('2026-05-01');
  await lib.getByRole('button', { name: /Aus .* entfernen/ }).click();
  await lib.getByRole('button', { name: 'Abbrechen' }).click();
  await lib.getByRole('button', { name: /Aus .* entfernen/ }).click();
  await lib.getByRole('button', { name: 'Kopie löschen' }).click();
  await expect(lib.locator('li')).toHaveCount(1);
  await expect(summary).toContainText('Heilbronn loop');
  await expect(page.locator('[data-trip-line]').first()).toContainText('Okt');
});

test('[TRIP-LIBRARY] rename and recover a stored plan after removing the active trip', async ({ page }) => {
  app = await loadApp(page);
  await page.locator('input[type=file]').setInputFiles(await gpx('alpine-pass'));
  const lib = page.locator('[data-library]');
  const toggle = lib.getByRole('button', { name: 'Saved trips', exact: true });
  await expect(page.locator('[data-summary]')).toContainText('Gotthard');
  await toggle.click();
  await lib.getByRole('button', { name: 'Save current trip' }).click();
  await lib.getByRole('button', { name: 'Save', exact: true }).click();
  await lib.getByRole('button', { name: /Gotthard/ }).click();
  await lib.getByRole('button', { name: 'Rename saved trip' }).click();
  await lib.getByLabel('Trip name').fill('Alpine weekend');
  await lib.getByRole('button', { name: 'Save', exact: true }).click();
  await expect(lib.getByRole('listitem')).toHaveCount(1);
  await expect(lib.getByRole('listitem')).toContainText('Alpine weekend');
  await toggle.click();
  await page.getByRole('button', { name: 'Remove this trip' }).click();
  await page.getByRole('button', { name: 'Remove trip', exact: true }).click();
  await expect(page.locator('[data-summary]')).toHaveCount(0);
  await toggle.click();
  await lib.getByRole('button', { name: /Alpine weekend/ }).click();
  await lib.getByRole('button', { name: 'Open trip' }).click();
  await expect(page.locator('[data-summary]')).toContainText('Gotthard');
  await expect(toggle).toHaveAttribute('aria-expanded', 'false');
});

test('[TRIP-SAVED-ROUTES] accepted GPX routes reopen after a reload and removing the active trip', async ({ page }) => {
  app = await loadApp(page);
  const file = page.locator('input[type=file]');
  const summary = page.locator('[data-summary]');
  const change = page.locator('[data-step="route"]').getByRole('button', { name: 'Change: Route' });
  const open = page.getByRole('button', { name: 'Imported GPX tracks', exact: true });
  const saved = page.getByRole('list', { name: 'Imported GPX tracks' });
  const ask = page.locator('[data-replace]');
  const first = saved.getByRole('button', { name: /Heilbronn loop/ });

  await file.setInputFiles(await gpx('loop'));
  await expect(summary).toContainText('Heilbronn loop');
  await change.click();
  await file.setInputFiles(await gpx('alpine-pass'));
  await ask.getByRole('button', { name: 'Cancel' }).click();
  await open.click();
  await expect(first).toHaveCount(1);
  await expect(saved.getByRole('listitem')).toHaveCount(1);
  await file.setInputFiles(await gpx('alpine-pass'));
  await ask.getByRole('button', { name: 'Replace route' }).click();
  await expect(summary).toContainText('Gotthard');

  await page.evaluate(() => navigator.serviceWorker.ready.then(() => undefined));
  await page.reload({ waitUntil: 'domcontentloaded' });
  await expect.poll(() => page.evaluate(() => navigator.serviceWorker.controller !== null)).toBe(true);
  await change.click();
  await goOffline(page);
  await expect(saved).toBeHidden();
  await open.click();
  await expect(saved.getByRole('listitem')).toHaveCount(2);
  await first.click();
  await expect(ask).toContainText('Replace your route?');
  await ask.getByRole('button', { name: 'Replace route' }).click();
  await expect(summary).toContainText('Heilbronn loop');
  await page.getByRole('button', { name: 'Remove this trip' }).click();
  await page.getByRole('button', { name: 'Remove trip', exact: true }).click();
  await expect(summary).toHaveCount(0);
  await open.click();
  await expect(saved.getByRole('listitem')).toHaveCount(2);
  await first.click();
  await expect(summary).toContainText('Heilbronn loop');
});

test('Trip has no automatic accessibility violations with a route, and every control is at least 44 px', async ({ page }) => {
  app = await loadApp(page);
  await page.locator('input[type=file]').setInputFiles(await gpx('loop'));
  await expect(page.locator('[data-summary]')).toBeVisible();
  const results = await new AxeBuilder({ page }).analyze();
  expect(results.violations.map((v) => `${v.id}: ${v.nodes.map((n) => n.target.join(' ')).join('; ')}`)).toEqual([]);
  const controls = page.locator('.trip').locator('button, .file-pick, input[type=number], input[type=time], input[type=date], .choice-option');
  for (const el of await controls.filter({ visible: true }).all()) {
    const box = (await el.boundingBox())!;
    expect(box.height, await el.innerText().catch(() => '')).toBeGreaterThanOrEqual(43.5);
  }
  const help = page.getByRole('button', { name: 'What gets saved for offline use?' });
  await help.click();
  const dialog = page.getByRole('dialog', { name: 'What gets saved for offline use?' });
  await expect(dialog).toBeVisible();
  const close = dialog.getByRole('button', { name: 'Close', exact: true });
  expect((await close.boundingBox())!.height).toBeGreaterThanOrEqual(43.5);
  await close.click();
  await expect(help).toBeFocused();
});

test('[TRIP-FIRST] a prepared trip with no date and no month does not count as running: the app opens on Trip, not on an empty Ahead', async ({ page }) => {
  app = await loadApp(page);
  await preparedTrip(page, 'heidelberg-strasbourg', { departureDate: null });
  await page.evaluate(async () => {
    const db = await __store.openDb();
    await db.put('meta', { at: new Date(), steps: [], build: null, forecastFetchedAt: null, baselineYears: null }, 'route:preparedSteps');
  });
  await page.goto(`${app.origin}/`, { waitUntil: 'domcontentloaded' });
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('Trip');
  await expect(page.locator('[data-summary]')).toBeVisible();
});

// The owner's screenshots of 8 Nov 2026 (finding L): the stops and their "+2" hung below the profile over "Day 1 · 38.7 km" and the
// first line of the opened list. Each project runs this in its own theme; the widths are walked here.
test('[TRIP-STOPS-ROOM] the stops on the height profile never cover the text below it, at every width from 320 px, with the list open', async ({ page }) => {
  test.setTimeout(180_000);
  app = await loadApp(page);
  const later = new Date(Date.now() + 10 * 86_400_000).toISOString().slice(0, 10);
  // Two routes with stops at low points of the line, where the icons hung below the profile on main.
  for (const [id, width] of [['loop', 320], ['loop', 360], ['loop', 600], ['loop', 840], ['sunday-holiday', 1024], ['sunday-holiday', 1280], ['sunday-holiday', 360]] as const) {
    await preparedTrip(page, id, { departureDate: later, places: true });
    await page.setViewportSize({ width, height: 900 });
    await page.goto(`${app.origin}/#/trip`, { waitUntil: 'domcontentloaded' });
    await page.reload({ waitUntil: 'domcontentloaded' });
    const icons = page.locator('[data-profile-stops] button');
    await expect(icons.first()).toBeVisible({ timeout: 20_000 });
    for (const open of [false, true]) {
      if (open) {
        await icons.first().click();
        await expect(page.locator('[data-stop-list]')).toBeVisible();
      }
      const found = await page.evaluate(() => {
        const box = document.querySelector('.trip-profile-box')!.getBoundingClientRect();
        const marks = [...document.querySelectorAll('[data-profile-stops] button, [data-profile-stops] .ah-icon-n, [data-profile-stops] svg')].map((e) => e.getBoundingClientRect());
        const lowest = Math.max(...marks.map((r) => r.bottom));
        const highest = Math.min(...marks.map((r) => r.top));
        // Every bit of text after the profile in the summary: the opened list, the notes, the days.
        const after: { text: string; top: number }[] = [];
        let el = document.querySelector('.trip-profile-box')!.nextElementSibling;
        while (el) {
          for (const t of [el, ...el.querySelectorAll('*')]) {
            if ((t.textContent ?? '').trim() === '' || t.closest('.visually-hidden')) continue;
            const r = t.getBoundingClientRect();
            if (r.height > 0) after.push({ text: (t.textContent ?? '').trim().slice(0, 30), top: r.top });
          }
          el = el.nextElementSibling;
        }
        return { boxTop: box.top, boxBottom: box.bottom, lowest, highest, after };
      });
      expect(found.after.length, `${id}, ${width} px`).toBeGreaterThan(0);
      expect(found.lowest, `${id}, ${width} px, list ${open}: icons inside the profile's box`).toBeLessThanOrEqual(found.boxBottom + 0.5);
      expect(found.highest, `${id}, ${width} px, list ${open}: icons inside the profile's box`).toBeGreaterThanOrEqual(found.boxTop - 0.5);
      for (const t of found.after) expect(t.top, `${id}, ${width} px, list ${open}: "${t.text}" under the icons`).toBeGreaterThanOrEqual(found.lowest - 0.5);
    }
  }
});

// Review of PR 177, m-1: a GPX route name with no spaces (a bike computer's file name, say) pushed Trip sideways at 320 px through the
// route's name in Your route. Every place Trip shows the name wraps it within the screen, and the whole name stays in the page.
test('[TRIP-ROUTE-NAME] a long route name with no spaces wraps wherever Trip shows it: no sideways scroll at 320 and 360 px, folded, while it asks to remove or replace, with Trip details or the Route step open', async ({ page }) => {
  const problems = watch(page);
  app = await loadApp(page);
  const NAME = 'Heidelberg_Koeln_Rheinradweg_Etappe1-3_komplett_Nov2026_v3';
  const OTHER = 'Heilbronn_Rundtour_Neckar_Kocher_Jagst_komplett_Nov2026_v12';
  const named = async (id: 'heidelberg-strasbourg' | 'loop', name: string) => ({
    name: `${id}.gpx`, mimeType: 'application/gpx+xml', buffer: Buffer.from(gpxText((await loadFixtureRoute(id)).points, name)),
  });
  const fits = async (what: string): Promise<void> => {
    for (const width of [320, 360]) {
      await page.setViewportSize({ width, height: 800 });
      expect(await page.evaluate(() => document.documentElement.scrollWidth <= document.documentElement.clientWidth), `${what} at ${width} px`).toBe(true);
    }
  };
  await page.setViewportSize({ width: 320, height: 800 });
  await page.locator('input[type=file]').setInputFiles(await named('heidelberg-strasbourg', NAME));
  const summary = page.locator('[data-summary]');
  await expect(summary.locator('strong').first()).toHaveText(NAME);
  await fits('just added');
  await page.reload({ waitUntil: 'domcontentloaded' });
  await expect(summary.locator('strong').first()).toHaveText(NAME);
  await expect(page.locator('[data-trip-line] strong')).toHaveText(NAME);
  await fits('folded');
  // Remove this trip's question names the route.
  await page.getByRole('button', { name: 'Remove this trip', exact: true }).click();
  const removing = page.getByRole('alertdialog', { name: 'Remove this trip?' });
  await expect(removing).toContainText(NAME);
  await fits('asking to remove');
  await removing.getByRole('button', { name: 'Keep it', exact: true }).click();
  await expect(removing).toHaveCount(0);
  // Trip details open.
  await page.locator('[data-trip-details]').getByRole('button', { name: 'Date, nights & settings', exact: true }).click();
  await expect(page.locator('#trip-nights')).toBeVisible();
  await fits('Trip details open');
  // The Route step open: the route that is kept, then the question before another replaces it.
  await page.locator('[data-step="route"]').getByRole('button', { name: 'Change: Route' }).click();
  await expect(page.locator('[data-route-kept]')).toContainText(NAME);
  await fits('the Route step open');
  await page.locator('input[type=file]').setInputFiles(await named('loop', OTHER));
  const ask = page.locator('[data-replace]');
  await expect(ask).toContainText(OTHER);
  await expect(ask).toContainText(NAME);
  await fits('asking to replace');
  await ask.getByRole('button', { name: 'Cancel' }).click();
  await expect(summary.locator('strong').first()).toHaveText(NAME);
  expect(problems).toEqual([]);
});
