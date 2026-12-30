// The whole app in flight mode (plan Task 23): a fresh phone adds a GPX on Trip, taps Prepare this route on a stub network, and
// opens the app again with no network. Then every screen, offline and as an installed app, both themes (the projects), with the
// automatic accessibility checks, 44 px targets and a name on every control; and opening_hours stays off the first screen.
import AxeBuilder from '@axe-core/playwright';
import { expect, test } from '@playwright/test';
import type { Page } from '@playwright/test';
import { stagesEndingAt } from '../../src/core/route/day-stops.ts';
import { fixtureGpx } from '../fixtures/gpx.ts';
import { loadFixtureRoute } from '../fixtures/packs/index.ts';
import { goOffline, loadApp, preparedTrip, removeBuilds, serveRainyWeather, servePack } from './helpers.ts';
import type { LoadedApp } from './helpers.ts';
import type { StoreInPage } from './fixtures/store-page.ts';
import { registerAndControl } from './fixtures/sw-helpers.ts';

declare const __store: StoreInPage;

let app: LoadedApp | undefined;
test.afterEach(async () => { await app?.close(); app = undefined; });
test.afterAll(() => removeBuilds());
// Get ready on a slowed phone, then every screen twice over.
test.setTimeout(240_000);

/** Every error the page says or throws. */
function watch(page: Page): string[] {
  const problems: string[] = [];
  page.on('pageerror', (e) => problems.push(`pageerror: ${e.message}`));
  page.on('console', (m) => { if (m.type() === 'error') problems.push(`console: ${m.text()}`); });
  return problems;
}

/** The phone's location answers a tap with one good reading at a point of the route, some way along it. */
async function locationOnRoute(page: Page): Promise<void> {
  const at = (await loadFixtureRoute('heidelberg-strasbourg')).points[300]!;
  await page.addInitScript(([lat, lon]) => {
    const geo = {
      watchPosition(ok: PositionCallback) {
        setTimeout(() => ok({ coords: { latitude: lat, longitude: lon, accuracy: 15 }, timestamp: Date.now() } as unknown as GeolocationPosition), 0);
        return 1;
      },
      getCurrentPosition() { /* not used */ },
      clearWatch() { /* nothing to clear */ },
    };
    Object.defineProperty(navigator, 'geolocation', { configurable: true, get: () => geo });
  }, [at.lat, at.lon] as const);
}

/** Ahead, and the rider's tap for a position: the six cards with their answers. */
async function aheadWithFix(page: Page): Promise<void> {
  await page.goto(`${app!.origin}/#/ahead`, { waitUntil: 'domcontentloaded' });
  await page.locator('[data-update-position]').click();
  await expect(page.locator('[data-position-line]')).toContainText('±15 m');
  await expect(page.locator('[data-card]')).toHaveCount(6);
}

/** A fresh phone: the GPX through Trip's own file input, then the Prepare this route button, on the stub network. */
async function riderPrepares(page: Page, afterPrepare?: () => Promise<void>): Promise<void> {
  await locationOnRoute(page);
  app = await loadApp(page);
  await servePack(page, 'heidelberg-strasbourg');
  await serveRainyWeather(page);
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('Trip');
  await page.locator('[data-add-route] input[type=file]').setInputFiles({
    name: 'heidelberg-strasbourg.gpx', mimeType: 'application/gpx+xml', buffer: Buffer.from(await fixtureGpx('heidelberg-strasbourg')),
  });
  await expect(page.locator('[data-summary]')).toBeVisible();
  await page.locator('[data-getready]').getByRole('button', { name: 'Prepare this route' }).click();
  await expect(page.locator('[data-getready]')).toContainText(/places/, { timeout: 180_000 });
  await expect(page.locator('[data-getready] [aria-busy="true"]')).toHaveCount(0, { timeout: 180_000 });
  // The worker holds the whole site before the network goes.
  await page.evaluate(async () => { await navigator.serviceWorker.ready; });
  await afterPrepare?.();
  await page.reload({ waitUntil: 'domcontentloaded' });
  await expect.poll(() => page.evaluate(() => navigator.serviceWorker.controller !== null)).toBe(true);
}


test('[LC-LANGUAGE] German kit, bike details and advisor on a narrow phone with no language setting', async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 700 });
  await page.addInitScript(() => Object.defineProperty(navigator, 'language', { value: 'de-CH' }));
  app = await loadApp(page, { launch: true, path: '/tools/bags/' });
  await expect(page.getByLabel(/^Übernachtungen/)).toBeVisible();
  await page.evaluate(() => { document.documentElement.style.fontSize = '200%'; });
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(320);
  await page.evaluate(() => { document.documentElement.style.fontSize = ''; });
  await page.locator('#nights').fill('2');
  await page.locator('#crumbs').getByRole('button', { name: 'Ausrüstung' }).click();
  const food = page.locator('[data-k="food"]');
  const toggle = food.getByRole('checkbox');
  if (await toggle.getAttribute('aria-checked') === 'false') await toggle.click();
  await expect(food.locator('.foodsel button')).toHaveText(['1 Tag', '2 Tage', 'Ganze Tour']);
  await food.getByRole('button', { name: 'Ganze Tour' }).click();
  await expect(food.locator('.kv')).toHaveText('3,6 L · 2,1 kg');
  await expect(toggle).toContainText('3 Tage');
  await page.goto('about:blank');
  await page.goto(app.origin + '/tools/bags/#bike-details=new&back=you');
  const dialog = page.getByRole('dialog', { name: 'Fahrraddetails' });
  await expect(dialog.getByText('Dein Rahmen', { exact: true })).toBeVisible();
  await expect(dialog.getByRole('link', { name: 'Zurück zu „Du“' })).toBeVisible();
  await page.goto('about:blank');
  await page.goto(app.origin + '/tools/bags/#gear-advisor&back=tools');
  await expect(page.getByRole('main').getByRole('heading', { level: 1, name: 'Taschenberatung' })).toBeVisible();
  await expect(page.locator('#backToWayfinch')).toHaveText('← Werkzeuge');
});

test('[LC-LANGUAGE] German Bag planner controls and guide remain available offline', async ({ page }) => {
  test.setTimeout(60_000);
  await page.addInitScript(() => localStorage.setItem('copilot:language:v1', 'de'));
  app = await loadApp(page);
  await page.goto(app.origin + '/tools/bags/', { waitUntil: 'domcontentloaded' });
  await expect(page.getByRole('heading', { name: 'Wohin und wann?' })).toBeVisible();
  await expect(page.getByLabel('Wohin fährst du?')).toBeVisible();
  await expect(page.getByLabel('Monat')).toContainText('März');
  await registerAndControl(page);
  await goOffline(page);
  await page.reload({ waitUntil: 'domcontentloaded' });

  const steps = page.locator('#crumbs');
  await expect(steps.getByRole('button')).toHaveText(['Tour', 'Taschen', 'Ausrüstung', 'Packcheck']);
  await page.getByRole('button', { name: /^(Kurzanleitung|Anleitung)$/ }).click();
  await expect(page.getByRole('heading', { name: 'Beschreibe deine Tour' })).toBeFocused();
  await page.locator('#walkthroughNext').click();
  await expect(page.getByRole('heading', { name: 'Füge deine Taschen hinzu' })).toBeFocused();
  await page.locator('#walkthroughClose').click();
  await steps.getByRole('button', { name: 'Ausrüstung' }).click();
  await expect(page.getByRole('heading', { name: 'Was nimmst du mit?' })).toBeVisible();
  await expect(page.getByRole('button', { name: 'Eigene Maße angeben' })).toBeVisible();
  await page.getByLabel('Gegenstand suchen oder hinzufügen').fill('Regenjacke');
  await expect(page.locator('[data-find="rain"]')).toBeVisible();
  await steps.getByRole('button', { name: 'Packcheck' }).click();
  await expect(page.getByRole('heading', { name: 'Dein Packcheck' })).toBeVisible();
  await expect(page.locator('#packingChecklistTitle')).toHaveText('Packliste');
});

test('[TRIP-DAY-STOPS] German elevation profile and stop choices work on a saved route', async ({ page }) => {
  test.skip(!['app-phone', 'app-phone-light'].includes(test.info().project.name), 'narrow phone in both themes');
  await riderPrepares(page);
  await page.evaluate(() => localStorage.setItem('copilot:language:v1', 'de'));
  await page.goto(`${app!.origin}/#/trip`, { waitUntil: 'domcontentloaded' });
  await page.reload({ waitUntil: 'domcontentloaded' });
  await expect(page.getByRole('heading', { name: 'Deine Strecke', exact: true })).toBeVisible();
  const summary = page.locator('[data-summary]');
  await expect(summary.locator('..')).toHaveAttribute('lang', 'de');
  await expect(summary.getByRole('img', { name: /^Höhenprofil:/ })).toBeVisible();
  await expect(summary.locator('.trip-days li').first()).toContainText(/^Etappe 1/);
  const change = summary.getByRole('button', { name: /^Stopp für Etappe 1 ändern/ });
  await change.click();
  const choices = summary.locator('[data-stop-choices="1"]');
  await choices.getByRole('button', { name: 'Kein Stopp: nach Aufwand aufteilen' }).click();
  await expect(summary.locator('[data-stop-said]')).toHaveText('Etappe 1 endet an dem von dir gewählten Stopp.');
  await summary.getByRole('button', { name: 'Rückgängig' }).click();
  await expect(summary.getByRole('button', { name: 'Rückgängig' })).toHaveCount(0);
});

test('[TRIP-RESUPPLY] food and water suggestions are grouped by stage and available offline', async ({ page }) => {
  test.skip(!['app-phone', 'app-phone-light'].includes(test.info().project.name), 'narrow phone in both themes');
  await riderPrepares(page);
  await page.goto(`${app!.origin}/#/trip`, { waitUntil: 'domcontentloaded' });
  await goOffline(page);
  await page.reload({ waitUntil: 'domcontentloaded' });
  await expect(page.locator('[data-summary]')).toBeVisible();
  await expect.poll(() => page.evaluate(() => navigator.serviceWorker.controller !== null)).toBe(true);

  const panel = page.locator('[data-resupply]');
  await panel.getByText('Food and water stops', { exact: true }).click();
  const dayOne = panel.locator('[data-resupply-day="1"]');
  await expect(dayOne.getByRole('heading', { name: 'Day 1' })).toBeVisible();
  await expect(dayOne.getByText(/^Water at km/).first()).toBeVisible();
  await expect(dayOne.getByText(/^Food at km/).first()).toBeVisible();
  await expect(panel.locator('[data-resupply-day="2"]').getByRole('heading', { name: 'Day 2' })).toBeVisible();
});

const SCREENS = [
  { hash: '#/trip', h1: 'Trip' }, { hash: '#/ahead', h1: 'En route' }, { hash: '#/tools', h1: 'Tools' },
  { hash: '#/tools/tyre', h1: 'Tools' }, { hash: '#/you', h1: 'You' },
] as const;

/** A text only the opening_hours library holds (its parser's message for an unknown token): how its chunk is recognised. */
const HOURS_MARK = 'Unexpected token in month range';

async function open(page: Page, hash: string, h1: string): Promise<void> {
  await page.goto(`${app!.origin}/${hash}`, { waitUntil: 'domcontentloaded' });
  await expect(page.getByRole('heading', { level: 1 })).toHaveText(h1);
  await expect(page.locator('[aria-busy="true"]')).toHaveCount(0);
  if (hash === '#/ahead') await expect(page.locator('.ahead[data-ahead]')).toBeVisible();
  if (hash === '#/trip') await expect(page.locator('[data-trip-loaded]')).toBeVisible();
  if (hash === '#/you') await expect(page.locator('main[data-screen="you"] input[type=file]')).toBeAttached();
}

/** Every closed card and fold open, so the checks see the whole screen. */
async function openAll(page: Page): Promise<void> {
  const closed = page.locator('.ah-toggle[aria-expanded="false"], .ah-cards:not([open]) > summary');
  while ((await closed.count()) > 0) await closed.first().click();
}

test('[FLOW-FLIGHT] [TRIP-PREP-RESULT] prepare a GPX route, follow the result notice to En route and reload offline', async ({ page }) => {
  const problems = watch(page);
  await riderPrepares(page, async () => {
    const result = page.locator('[data-prepare-result]');
    await expect(result).toBeInViewport();
    await expect(result).toContainText('Your route');
    await result.getByRole('link', { name: 'Open En route' }).click();
    await expect(page.getByRole('heading', { level: 1 })).toHaveText('En route');
  });
  await goOffline(page);
  await page.reload({ waitUntil: 'domcontentloaded' });
  await aheadWithFix(page);
  await openAll(page);
  const bases = await page.locator('[data-card]').evaluateAll((cards) => cards.map((c) => ({
    card: c.getAttribute('data-card'), lines: [...c.querySelectorAll('.ah-basis li')].map((li) => li.textContent ?? ''),
  })));
  expect(bases).toHaveLength(6);
  // Each answer its basis and the age of what it rests on: the map data's date, the forecast's fetch time. Climbing rests on the
  // route file alone, which has no age to give; it names that file.
  const MAP = /[Mm]ap data (of|from) \d{1,2} [A-Z][a-z]{2}/;
  const FETCHED = /forecast fetched \d\d:\d\d/;
  const ages: Record<string, RegExp[]> = { water: [MAP, FETCHED], food: [MAP], daylight: [MAP], weather: [FETCHED], climbing: [/route file/], sleep: [MAP] };
  for (const b of bases) {
    const text = b.lines.join(' | ');
    expect(b.lines.filter((l) => l.trim() !== '').length, `${b.card} has a basis`).toBeGreaterThan(0);
    for (const age of ages[b.card!]!) expect(text, `${b.card}: ${age}`).toMatch(age);
  }
  // The bag planner, offline: its own page from the worker's copy, not an error page.
  await page.goto(`${app!.origin}/tools/bags/`, { waitUntil: 'domcontentloaded' });
  expect(await page.title()).toBe('Load Check — Bikepacking Load Planner');
  expect(problems.filter((p) => !/Failed to load resource/.test(p))).toEqual([]);
});

test('[TRIP-PREP-RESULT] starting preparation brings its progress into view on a phone, with details available on demand', async ({ page, colorScheme }) => {
  await page.setViewportSize({ width: 360, height: 640 });
  if (colorScheme === 'light') await page.emulateMedia({ reducedMotion: 'reduce' });
  app = await loadApp(page);
  let releasePack!: () => void;
  const packGate = new Promise<void>((resolve) => { releasePack = resolve; });
  await servePack(page, 'heidelberg-strasbourg', () => packGate);
  await serveRainyWeather(page);
  await page.locator('[data-add-route] input[type=file]').setInputFiles({
    name: 'heidelberg-strasbourg.gpx', mimeType: 'application/gpx+xml', buffer: Buffer.from(await fixtureGpx('heidelberg-strasbourg')),
  });
  const tripDetails = page.locator('[data-trip-details]');
  const summary = page.getByRole('dialog', { name: 'Trip details', exact: true });
  await expect(summary).toBeHidden();
  await tripDetails.getByRole('button', { name: 'Trip details', exact: true }).click();
  await expect(summary).toBeVisible();
  await expect(summary).toContainText(/25 km\/h.*start 08:30/);
  await summary.getByRole('button', { name: 'Close', exact: true }).click();
  await tripDetails.getByRole('button', { name: 'Date, nights & settings', exact: true }).click();
  await expect(page.locator('#trip-start')).toBeVisible();
  await tripDetails.getByRole('button', { name: 'Date, nights & settings', exact: true }).click();

  const step = page.locator('[data-step="getready"]');
  const details = step.getByRole('button', { name: 'What gets saved for offline use?' });
  const help = page.getByRole('dialog', { name: 'What gets saved for offline use?' });
  const nothingSaved = page.getByText('Nothing is saved on this device for this route yet.');
  const flightHint = step.getByText('Try it in flight mode before you leave.');
  await expect(nothingSaved).toBeHidden();
  await expect(flightHint).toBeHidden();
  await details.click();
  await expect(nothingSaved).toBeVisible();
  await expect(help.getByText('Try it in flight mode before you leave.')).toBeVisible();
  await help.getByRole('button', { name: 'Close', exact: true }).click();

  try {
    await step.getByRole('button', { name: 'Prepare this route', exact: true }).click();
    const progress = step.getByRole('progressbar');
    await expect(progress).toBeInViewport({ ratio: 1 });
    await expect.poll(() => progress.evaluate((bar) => (
      bar.getBoundingClientRect().bottom <= document.querySelector('nav')!.getBoundingClientRect().top
    ))).toBe(true);
    await expect.poll(() => step.evaluate((el) => {
      const top = el.getBoundingClientRect().top;
      return top >= 0 && top <= 32;
    })).toBe(true);
  } finally {
    releasePack();
  }
  const result = page.locator('[data-prepare-result]');
  await expect(result).toBeInViewport({ timeout: 60_000 });
  await result.getByRole('button', { name: 'Close', exact: true }).click();
  const completed = page.getByText(/^Steps that went through:/);
  await expect(completed).toBeHidden();
  await details.click();
  await expect(completed).toBeVisible();
  await help.getByRole('button', { name: 'Close', exact: true }).click();
  await expect(flightHint).toBeVisible();
  const checklist = step.getByText('Your own list for this route. Ticks stay on this device.');
  await expect(checklist).toBeHidden();
  await step.getByRole('button', { name: 'About the checklist' }).click();
  await expect(checklist).toBeVisible();
});

test('[TRIP-PREP-RESULT] German preparation explains downloads and saved results', async ({ page }) => {
  test.skip(!['app-phone', 'app-phone-light'].includes(test.info().project.name), 'narrow phone in both themes');
  await page.addInitScript(() => localStorage.setItem('copilot:language:v1', 'de'));
  app = await loadApp(page);
  await servePack(page, 'heidelberg-strasbourg');
  await serveRainyWeather(page);
  await page.route('https://archive-api.open-meteo.com/**', async (route) => {
    const query = new URL(route.request().url()).searchParams;
    const points = query.get('latitude')!.split(',').length;
    const day = Date.parse(query.get('start_date')!);
    const count = (Date.parse(query.get('end_date')!) - day) / 86_400_000 + 1;
    const days = Array.from({ length: count }, (_value, i) => new Date(day + i * 86_400_000).toISOString().slice(0, 10));
    const reply = { daily: { time: days, temperature_2m_min: days.map(() => 4), temperature_2m_max: days.map(() => 12), precipitation_sum: days.map(() => 0) } };
    await route.fulfill({ json: points === 1 ? reply : Array(points).fill(reply), headers: { 'access-control-allow-origin': '*' } });
  });
  await page.locator('[data-add-route] input[type=file]').setInputFiles({
    name: 'heidelberg-strasbourg.gpx', mimeType: 'application/gpx+xml', buffer: Buffer.from(await fixtureGpx('heidelberg-strasbourg')),
  });
  const form = page.locator('[data-getready]');
  await expect(form).toHaveAttribute('lang', 'de');
  const helpButton = form.getByRole('button', { name: 'Was wird für die Offline-Nutzung gespeichert?' });
  await helpButton.click();
  const help = form.getByRole('dialog', { name: 'Was wird für die Offline-Nutzung gespeichert?' });
  await expect(help).toContainText('Auf diesem Gerät ist noch nichts für diese Strecke gespeichert.');
  await help.getByRole('button', { name: 'Schließen' }).click();
  await form.getByRole('button', { name: 'Strecke für offline vorbereiten', exact: true }).click();
  await expect(form.getByRole('progressbar')).toBeVisible();
  await expect(form.getByText(/^Schritt \d+ von 6:/)).toBeVisible();
  const outcome = form.locator('[data-prepare-result]');
  await expect(outcome).toBeInViewport({ timeout: 60_000 });
  await expect(outcome).toContainText(/Gespeichert:.*Kartendaten und Orte/);
  await expect(form.locator('.tool-line').filter({ hasText: /Wetter bis/ })).toHaveText(/\d+ Orte.*Wetter bis \p{L}+/u);
  await expect(outcome.getByRole('link', { name: '„Unterwegs“ öffnen' })).toHaveAttribute('href', '#/ahead');
  await outcome.getByRole('button', { name: 'Schließen' }).click();
  await expect(form.getByRole('button', { name: /Aktualisieren|Erneut versuchen/ })).toBeFocused();
  const checklist = form.locator('[data-prep]');
  await expect(checklist.getByRole('heading', { name: 'Vor der Abfahrt' })).toBeVisible();
  const brakes = checklist.getByRole('checkbox', { name: 'Beide Bremsen testen' });
  await brakes.check();
  await expect(brakes).toBeChecked();
  const summary = page.locator('[data-step="getready"] .trip-step-line');
  await page.locator('[data-step="route"] .trip-step-head .trip-step-change').click();
  await expect(summary).toHaveText(/\d+ Orte.*Wetter bis \p{L}+/u);
});

test('[TRIP-STAGE-PACKING] independent stage notes save before preparation and reload offline', async ({ page }) => {
  test.skip(!['app-phone', 'app-phone-light'].includes(test.info().project.name), 'narrow phone in both themes');
  await page.setViewportSize({ width: 320, height: 640 });
  await page.addInitScript(() => localStorage.setItem('copilot:language:v1', 'de'));
  app = await loadApp(page, { launch: true, path: '/#/trip' });
  await preparedTrip(page, 'heidelberg-strasbourg', { nights: 2 });
  await page.reload({ waitUntil: 'domcontentloaded' });
  const packing = page.locator('[data-stage-packing]');
  const open = packing.locator('summary');
  const stage = packing.getByLabel('Etappe auswählen');
  const food = packing.getByLabel('Verpflegung zum Mitnehmen');
  const water = packing.getByLabel('Wasser zum Mitnehmen');
  const gear = packing.getByLabel('Weitere Ausrüstung');
  const saved = packing.getByRole('status').filter({ hasText: 'Packnotizen auf diesem Gerät gespeichert.' });
  await expect(food).toHaveCount(0);
  await expect(open).toHaveText('Packnotizen je Etappe');
  await open.click();
  await expect(stage.getByRole('option')).toHaveCount(3);
  await food.fill('2 belegte Brote');
  await food.press('Tab');
  await expect(saved).toBeVisible();
  await water.fill('2 Flaschen');
  await water.press('Tab');
  await expect(saved).toBeVisible();
  await stage.selectOption({ index: 1 });
  await expect(food).toHaveValue('');
  await expect(water).toHaveValue('');
  await gear.fill('Regensachen');
  await gear.press('Tab');
  await expect(saved).toBeVisible();
  await goOffline(page);
  await page.reload({ waitUntil: 'domcontentloaded' });
  await open.click();
  await expect(food).toHaveValue('2 belegte Brote');
  await expect(water).toHaveValue('2 Flaschen');
  await expect(gear).toHaveValue('');
  await stage.selectOption({ index: 1 });
  await expect(gear).toHaveValue('Regensachen');
  await gear.clear();
  await gear.press('Tab');
  await expect(saved).toBeVisible();
  await page.reload({ waitUntil: 'domcontentloaded' });
  await open.click();
  await stage.selectOption({ index: 1 });
  await expect(gear).toHaveValue('');
});

test('[TRIP-PACKING-SAVE-NOTICE] refused writes leave the packing note and amount ready for retry', async ({ page }) => {
  test.skip(!['app-phone', 'app-phone-light'].includes(test.info().project.name), 'narrow phone in both themes');
  await page.setViewportSize({ width: 320, height: 640 });
  await page.addInitScript(() => localStorage.setItem('copilot:language:v1', 'de'));
  app = await loadApp(page, { launch: true, path: '/#/trip' });
  await preparedTrip(page, 'heidelberg-strasbourg', { nights: 2 });
  await page.reload({ waitUntil: 'domcontentloaded' });
  const packing = page.locator('[data-stage-packing]');
  await packing.locator('summary').click();
  const note = packing.getByLabel('Verpflegung zum Mitnehmen');
  const estimate = packing.getByText('Verpflegung und Wasser berechnen', { exact: true });
  await estimate.click();
  const amount = packing.getByLabel('Portionen pro Stunde');
  await expect(note).toBeVisible();
  await expect(amount).toBeVisible();
  await page.evaluate(() => {
    const put = IDBObjectStore.prototype.put;
    const refused = new Set<IDBValidKey>();
    IDBObjectStore.prototype.put = function (value, key) {
      if (this.name === 'meta' && typeof key === 'string' && key.startsWith('route:packing:') && !refused.has(key)) {
        refused.add(key);
        throw new DOMException('The quota has been exceeded.', 'QuotaExceededError');
      }
      return put.call(this, value, key);
    };
  });

  for (const [field, text, failure] of [
    [note, '2 belegte Brote', 'Die Packnotizen konnten nicht gespeichert werden. Öffne und verlasse das Feld erneut.'],
    [amount, '1,50', 'Deine Mengen konnten nicht gespeichert werden. Öffne und verlasse das Feld erneut.'],
  ] as const) {
    await field.fill(text);
    await field.press('Tab');
    const inline = packing.getByRole('status').filter({ hasText: failure });
    const overlay = inline.locator('.action-notice[data-error]');
    await expect(inline).toBeVisible();
    await expect(overlay).toHaveAttribute('data-notice', failure);
    await expect(overlay).toHaveAttribute('aria-hidden', 'true');
    await expect(overlay).toBeInViewport();
    await expect(field).toHaveValue(text);
    await field.focus();
    await field.press('Tab');
    await expect(inline).toHaveCount(0);
  }

  await expect(packing.getByRole('status').filter({ hasText: 'Packnotizen auf diesem Gerät gespeichert.' })).toBeVisible();
  await expect(amount).toHaveValue('1,5');
  await goOffline(page);
  await page.reload({ waitUntil: 'domcontentloaded' });
  await packing.locator('summary').click();
  await estimate.click();
  await expect(note).toHaveValue('2 belegte Brote');
  await expect(amount).toHaveValue('1,5');
});

test('[TRIP-LINE] a saved tour follows the route calendar in German, including offline', async ({ page }) => {
  test.skip(!['app-phone', 'app-phone-light'].includes(test.info().project.name), 'narrow phone in both themes');
  await page.addInitScript(() => localStorage.setItem('copilot:language:v1', 'de'));
  const day = (date: string) => new Date(`${date}T12:00:00Z`);
  await page.clock.setFixedTime(day('2026-12-16'));
  app = await loadApp(page, { launch: true, path: '/#/trip' });
  await expect(page.locator('[data-trip-line]')).toHaveText('Noch keine Tour');
  const label = page.locator('.trip-line span');
  await preparedTrip(page, 'heidelberg-strasbourg', { nights: 2 });
  await page.reload({ waitUntil: 'domcontentloaded' });
  await expect(label).toHaveText('Noch kein Datum');
  await preparedTrip(page, 'heidelberg-strasbourg', { departureDate: '2026-12-19', nights: 2 });
  await page.reload({ waitUntil: 'domcontentloaded' });
  await expect(label).toHaveText(/Startet .*19\..*, in 3 Tagen/);
  await goOffline(page);
  for (const [date, text] of [
    ['2026-12-18', /Startet morgen, .*19\./],
    ['2026-12-19', 'Startet heute'],
    ['2026-12-20', 'Tag 2 von 3'],
    ['2026-12-23', /Beendet am .*21\./],
  ] as const) {
    await page.clock.setFixedTime(day(date));
    await page.reload({ waitUntil: 'domcontentloaded' });
    await expect(label).toHaveText(text);
    await expect(page.locator('.trip-main')).toHaveAttribute('lang', 'de');
  }
});

test('[FLOW-INSTALL-OFFLINE] as an installed app (standalone), offline: every tab works, Back stays in the app, and links stay in it or open outside', async ({ page }) => {
  // Chromium can't be put in an installed window here: the page is told it is one, as an installed app's page is, before any script.
  await page.addInitScript(() => {
    const real = window.matchMedia.bind(window);
    window.matchMedia = (q: string) => (/display-mode:\s*standalone/.test(q)
      ? ({ matches: true, media: q, onchange: null, addEventListener() {}, removeEventListener() {}, addListener() {}, removeListener() {}, dispatchEvent: () => false } as MediaQueryList)
      : real(q));
  });
  await riderPrepares(page);
  expect(await page.evaluate(() => matchMedia('(display-mode: standalone)').matches)).toBe(true);
  await goOffline(page);
  await page.reload({ waitUntil: 'domcontentloaded' });
  const origin = new URL(app!.origin).origin;
  for (const tab of ['En route', 'Trip', 'Tools', 'You']) {
    await page.locator('nav.tabs').getByRole('link', { name: tab }).click();
    await expect(page.getByRole('heading', { level: 1 })).toHaveText(tab);
    // A link of the site stays in this window; one to anywhere else opens outside the app, never in its place.
    for (const link of await page.locator('main a[href]').evaluateAll((as) => as.map((a) => ({ href: (a as HTMLAnchorElement).href, target: a.getAttribute('target') })))) {
      if (!/^https?:/.test(link.href)) continue;
      if (new URL(link.href).origin === origin) expect(link.target, link.href).not.toBe('_blank');
      else expect(link.target, link.href).toBe('_blank');
    }
  }
  await page.goBack();
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('Tools');
  expect(new URL(page.url()).origin).toBe(origin);
  await page.goBack();
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('Trip');
  // The bag planner and back again, offline.
  await page.goto(`${app!.origin}/#/tools`, { waitUntil: 'domcontentloaded' });
  await page.locator('main a[href^="/tools/bags/"]').first().click();
  await expect(page).toHaveURL(/\/tools\/bags\//);
  await page.goBack();
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('Tools');
});

/** Every screen with no trip, then with a prepared trip offline and a position, everything open; `check` on each. */
async function everyScreen(page: Page, check: (where: string) => Promise<void>): Promise<void> {
  app = await loadApp(page);
  for (const s of SCREENS) {
    await open(page, s.hash, s.h1);
    await check(`no trip ${s.hash}`);
  }
  await app.close();
  await riderPrepares(page);
  await goOffline(page);
  await aheadWithFix(page);
  for (const s of SCREENS) {
    await open(page, s.hash, s.h1);
    if (s.hash === '#/ahead') await openAll(page);
    await check(`trip ${s.hash}`);
  }
}

test('[FLOW-AXE] every screen, with a trip and with none, in this project\'s theme: no automatic accessibility violation', async ({ page }) => {
  await everyScreen(page, async (where) => {
    const results = await new AxeBuilder({ page }).analyze();
    expect(results.violations.map((v) => `${where} ${v.id}: ${v.nodes.map((n) => n.target.join(' ')).join(' | ')}`)).toEqual([]);
  });
});

test('[FLOW-CONTRAST] every screen, with a trip and with none: every control at least 44 px and named', async ({ page }) => {
  await everyScreen(page, async (where) => {
    const small = await page.evaluate(() => {
      const out: string[] = [];
      const name = (el: Element): string => {
        const own = el.getAttribute('aria-label') ?? el.getAttribute('title') ?? '';
        const by = (el.getAttribute('aria-labelledby') ?? '').split(' ').map((id) => document.getElementById(id)?.textContent ?? '').join(' ');
        const labels = 'labels' in el ? [...((el as HTMLInputElement).labels ?? [])].map((l) => l.textContent ?? '').join(' ') : '';
        const img = [...el.querySelectorAll('svg[aria-label], img[alt]')].map((i) => i.getAttribute('aria-label') ?? i.getAttribute('alt') ?? '').join(' ');
        return `${own} ${by} ${labels} ${el.textContent ?? ''} ${img} ${(el as HTMLInputElement).type === 'submit' ? (el as HTMLInputElement).value : ''}`.trim();
      };
      for (const el of document.querySelectorAll('main button, main a[href], main input:not([type=hidden]), main select, main textarea, nav a')) {
        const box = el.getBoundingClientRect();
        const style = getComputedStyle(el);
        if (box.width === 0 || style.visibility === 'hidden') continue;
        const what = `${el.tagName.toLowerCase()} "${name(el).slice(0, 40)}"`;
        if (name(el) === '') out.push(`${what}: no name`);
        // A link inside a sentence is exempt (WCAG 2.5.8); a checkbox counts with its label.
        if (el.tagName === 'A' && style.display === 'inline' && !el.classList.contains('btn')) continue;
        // A checkbox counts with its label; a file input hidden behind its label (the button a rider taps) is that label.
        const input = el as HTMLInputElement;
        const label = el.tagName === 'INPUT' ? (el.closest('label') ?? input.labels?.[0] ?? null) : null;
        const target = label && (input.type === 'checkbox' || input.type === 'radio' || (input.type === 'file' && box.width < 2)) ? label : el;
        const t = target.getBoundingClientRect();
        if (t.height < 43.5 || t.width < 43.5) out.push(`${what}: ${t.width.toFixed(0)} x ${t.height.toFixed(0)} px`);
      }
      return out;
    });
    expect(small.map((s) => `${where} ${s}`)).toEqual([]);
  });
});

test('[FLOW-CHUNKS] opening_hours is not loaded on the first screen, with no trip or with one; it is precached', async ({ page }) => {
  const resources = () => page.evaluate(() => performance.getEntriesByType('resource').map((e) => e.name));
  // The parser loads its messages from the hashed dictionary. Check both the script and the dictionary.
  const libraryOf = async (): Promise<string[]> => {
    const built = JSON.parse(await page.evaluate(async () => (await fetch('/build.json')).text())) as { files: Record<string, string> };
    const chunks = Object.keys(built.files).filter((f) => /^\/assets\/.+\.js$/.test(f));
    const dictionaries = Object.keys(built.files).filter(f => /^\/assets\/hours-spellings-[a-f0-9]{12}\.txt$/.test(f));
    expect(dictionaries).toHaveLength(1);
    const dictionary = dictionaries[0]!;
    const content = (url: string) => page.evaluate(async u => (await fetch(u)).text(), url);
    expect(await content(dictionary)).toContain(HOURS_MARK);
    const out: string[] = [];
    let linked = false;
    for (const c of chunks) {
      const code = await content(c);
      linked ||= code.includes(dictionary);
      if (code.includes(dictionary) || code.includes(HOURS_MARK) || code.includes('getOpenIntervals')) out.push(c);
    }
    expect(out.length).toBeGreaterThan(0);
    expect(linked).toBe(true);
    return [...out, dictionary];
  };
  // No trip: the first screen of a new rider.
  app = await loadApp(page);
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('Trip');
  await page.waitForTimeout(500);
  const first = await resources();
  const atFirst = await libraryOf();
  expect(atFirst.length).toBeGreaterThan(0);
  for (const l of atFirst) expect(first.some((u) => u.endsWith(l)), `the first screen loads ${l}`).toBe(false);
  await app.close();
  await riderPrepares(page);
  const library = await libraryOf();
  expect(library.length).toBeGreaterThan(0);
  // Get ready itself loaded it: each screen is now opened as a fresh page, as when the app is opened again.
  for (const hash of ['#/ahead', '#/trip']) {
    await page.goto(`${app!.origin}/${hash}`, { waitUntil: 'load' });
    await page.reload({ waitUntil: 'load' });
    await expect(page.locator('main')).toBeVisible();
    await page.waitForTimeout(500);
    const loaded = await resources();
    for (const l of library) expect(loaded.some((u) => u.endsWith(l)), `${hash} loads ${l}`).toBe(false);
  }
  // Precached: in the worker's list, and served from its cache with no network.
  const worker = await page.evaluate(async () => (await fetch('/offline-worker.js')).text());
  for (const l of library) expect(worker).toContain(`"${l}"`);
  await goOffline(page);
  for (const l of library) expect(await page.evaluate(async (u) => (await fetch(u)).ok, l)).toBe(true);

});

test('[TRIP-STOPS] the full profile group badge opens its own list on narrow phones', async ({ page }) => {
  test.skip(!['app-phone', 'app-phone-light'].includes(test.info().project.name), 'narrow phone in both themes');
  await page.setViewportSize({ width: 320, height: 640 });
  await riderPrepares(page, async () => {
    await page.locator('[data-prepare-result]').getByRole('button', { name: 'Close', exact: true }).click();
    const group = page.locator('[data-profile-stops] .ah-icon-more').first();
    const badge = group.locator('.ah-icon-n');
    await expect(badge).toBeVisible();
    const withinButton = await badge.evaluate((n) => {
      const badge = n.getBoundingClientRect();
      const button = n.closest('button')!.getBoundingClientRect();
      return badge.right <= button.right && badge.bottom <= button.bottom;
    });
    expect(withinButton).toBe(true);
    await badge.click();
    await expect(group).toHaveAttribute('aria-expanded', 'true');
    const choices = page.locator('[data-stop-list] li');
    expect(await choices.count()).toBeGreaterThan(1);
    await badge.click();
    await expect(group).toHaveAttribute('aria-expanded', 'false');
    await expect(choices).toHaveCount(0);
  });
});

test('[TRIP-STAGE-AMOUNTS] German stage totals use the rider’s rates and survive an offline reload', async ({ page }) => {
  test.skip(!['app-phone', 'app-phone-light'].includes(test.info().project.name), 'narrow phone in both themes');
  await page.setViewportSize({ width: 320, height: 640 });
  await page.addInitScript(() => localStorage.setItem('copilot:language:v1', 'de'));
  app = await loadApp(page, { launch: true, path: '/#/trip' });
  const trip = await preparedTrip(page, 'heidelberg-strasbourg', { nights: 2 });
  const km = trip.route.stages.at(-1)!.endKm;
  trip.route.stages = stagesEndingAt(trip.route, [km * 0.2, km * 0.7], trip.flatKph);
  await page.evaluate((withDifferentRidingTimes) => __store.saveTrip(withDifferentRidingTimes), trip);
  await page.reload({ waitUntil: 'domcontentloaded' });
  const packing = page.locator('[data-stage-packing]');
  const open = packing.locator(':scope > summary');
  const stage = packing.getByLabel('Etappe auswählen');
  const rates = packing.locator('[data-stage-supply]');
  const estimate = rates.locator('summary');
  const food = rates.getByLabel('Portionen pro Stunde');
  const water = rates.getByLabel('Wasser pro Stunde (Liter)');
  const foodTotal = rates.locator('output[data-supply-total="food"]');
  const waterTotal = rates.locator('output[data-supply-total="water"]');
  const number = new Intl.NumberFormat('de-DE', { maximumFractionDigits: 2 });
  const h0 = trip.route.stages[0]!.ridingHours;
  const h1 = trip.route.stages[1]!.ridingHours;
  expect(h0).not.toBe(h1);

  await open.click();
  await expect(estimate).toHaveText('Verpflegung und Wasser berechnen');
  await estimate.click();
  await expect(food).toHaveValue('');
  await expect(water).toHaveValue('');
  await expect(foodTotal).toHaveCount(0);
  await expect(waterTotal).toHaveCount(0);
  await food.fill('1,5');
  await food.press('Tab');
  await water.fill('0,6');
  await water.press('Tab');
  await expect(foodTotal).toHaveText(number.format(1.5 * h0));
  await expect(waterTotal).toHaveText(number.format(0.6 * h0) + ' l');

  await stage.selectOption({ index: 1 });
  await expect(food).toHaveValue('1,5');
  await expect(waterTotal).toHaveText(number.format(0.6 * h1) + ' l');
  await water.fill('-1');
  await water.press('Tab');
  await expect(water).toHaveAttribute('aria-invalid', 'true');
  await expect(waterTotal).toHaveCount(0);
  await expect.poll(() => page.evaluate(() => navigator.serviceWorker.controller !== null)).toBe(true);
  await goOffline(page);
  await page.reload({ waitUntil: 'domcontentloaded' });
  await open.click();
  await estimate.click();
  await expect(food).toHaveValue('1,5');
  await expect(water).toHaveValue('0,6');
  await expect(foodTotal).toHaveText(number.format(1.5 * h0));
  await expect(waterTotal).toHaveText(number.format(0.6 * h0) + ' l');
});
