// Ahead in a real browser on a prepared trip (plan Task 16): showing it, its cards, chips, Call and Website, and the share step
// send nothing; Emergency stands offline; the page passes the automatic accessibility checks and every control is 44 px.
import AxeBuilder from '@axe-core/playwright';
import { expect, test } from '@playwright/test';
import type { Page, Request } from '@playwright/test';
import { readFileSync } from 'node:fs';
import { pointAtRouteKm } from '../../src/core/geo/project.ts';
import { atPosition, goOffline, loadApp, preparedTrip, removeBuilds, servePack, withStore } from './helpers.ts';
import type { LoadedApp } from './helpers.ts';
import type { StoreInPage } from './fixtures/store-page.ts';
import { sunOf } from '../gen/clocks.ts';
import { encodeCase } from '../sim/harness.ts';
import { ownersDay, RAINY_SPOTS, rainyStop, rainyTrip, SAT } from '../unit/ui/ahead-fixture.ts';
import { forecastOf, openAllYear, stamps } from '../unit/core/engines/weather-helpers.ts';

declare const __store: StoreInPage;

let app: LoadedApp | undefined;
test.afterEach(async () => { await app?.close(); app = undefined; });
test.afterAll(() => removeBuilds());

const today = (): string => new Date().toISOString().slice(0, 10);

/** Every request the page makes from now on, but the app's own files, which the worker and the reload fetch. */
function sent(page: Page): string[] {
  const out: string[] = [];
  page.on('request', (r: Request) => { out.push(`${r.method()} ${r.url()}`); });
  return out;
}

async function ahead(page: Page): Promise<void> {
  app = await loadApp(page);
  await preparedTrip(page, 'heidelberg-strasbourg', { departureDate: today(), places: true });
  await atPosition(page, 40, { accuracyM: 12 });
  await page.goto(`${app.origin}/#/ahead`, { waitUntil: 'domcontentloaded' });
  await expect(page.locator('[data-ahead="answers"]')).toBeVisible();
  await expect(page.locator('[data-card]')).toHaveCount(6);
  // The fixture's Prepare this route had no weather service, so the top card names that step (review of PR 73, I2); its button is a
  // chunk of its own, loaded here, before a test watches what the page sends.
  const preparation = page.locator('[data-need-ready]');
  if ((await preparation.count()) > 0) await expect(preparation.getByRole('button', { name: /^(Prepare this route|Try again)$/ })).toBeVisible();
}

async function openCards(page: Page): Promise<void> {
  const closed = page.locator('.ah-toggle[aria-expanded="false"], .ah-cards:not([open]) > summary');
  while ((await closed.count()) > 0) await closed.first().click();
}

async function openEverything(page: Page, checkChip?: (chip: string) => Promise<void>): Promise<void> {
  await openCards(page);
  for (const chip of ['Bike shop', 'Pharmacy', 'Bail out by train', 'Toilets', 'Shelter', 'Emergency']) {
    await page.locator('.ah-chips').getByRole('button', { name: chip, exact: true }).click();
    await expect(page.locator('.ah-chip-panel')).toBeVisible();
    await checkChip?.(chip);
  }
}

test('[AH-EMPTY] one Emergency action and a clear route invitation, even on a small phone', async ({ page }) => {
  app = await loadApp(page, { launch: true, path: '/#/ahead' });
  const entry = page.getByRole('button', { name: 'Emergency', exact: true });
  const add = page.getByRole('link', { name: 'Add a route in Trip', exact: true });
  await expect(page.getByRole('button', { name: 'What En route shows' })).toBeVisible();
  await expect(page.getByText('Emergency', { exact: true })).toHaveCount(1);
  await expect(page.getByText("Add a route to see what's ahead", { exact: true })).toHaveCount(1);
  const theme = (await page.locator('.theme-btn').boundingBox())!;
  expect((await entry.boundingBox())!.y).toBeGreaterThanOrEqual(theme.y + theme.height);
  await page.setViewportSize({ width: 320, height: 568 });
  await page.evaluate(() => document.fonts.ready);
  await page.locator('[data-empty]').evaluate(async (card) => {
    const art = new Image();
    art.src = getComputedStyle(card, '::before').backgroundImage.slice(5, -2);
    await art.decode();
  });
  const tabs = page.locator('nav.tabs');
  for (const action of [entry, add]) {
    const box = (await action.boundingBox())!;
    expect(box.height).toBeGreaterThanOrEqual(44);
    expect(box.y + box.height).toBeLessThanOrEqual((await tabs.boundingBox())!.y);
  }
  await entry.press('Enter');
  const panel = page.locator('#chip-emergency');
  await expect(panel.getByRole('button', { name: 'Call 112' })).toBeFocused();
  await expect(page.locator('a[href^="tel:"]')).toHaveCount(0);
  await panel.getByRole('button', { name: 'Close', exact: true }).click();
  await expect(entry).toBeFocused();
  await expect(panel).toHaveCount(0);
  await expect(page).toHaveURL(/#\/ahead$/);
  await page.evaluate(() => { document.documentElement.style.fontSize = '200%'; });
  const title = (await page.locator('h1').boundingBox())!;
  const feedback = (await page.locator('.app-feedback-link').boundingBox())!;
  expect(title.y + title.height <= feedback.y || title.x + title.width <= feedback.x).toBe(true);
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(320);
  await add.click();
  await expect(page.locator('main[data-screen="trip"]')).toBeVisible();
});

test('En route shows which headings expand, and the arrows change direction', async ({ page }) => {
  await ahead(page);
  const weather = page.locator('[data-card="weather"] .ah-toggle');
  const details = page.locator('.ah-cards > summary');
  for (const control of [weather, details]) {
    const arrow = () => control.evaluate((element) => {
      const style = getComputedStyle(element, '::after');
      return { content: style.content, width: style.width, transform: style.transform };
    });
    const closed = await arrow();
    expect(closed.content).toBe('""');
    expect(parseFloat(closed.width)).toBeGreaterThan(0);
    await control.click();
    expect((await arrow()).transform).not.toBe(closed.transform);
  }
});

test.describe('First visit before the offline cache takes control', () => {
  test.use({ serviceWorkers: 'block' });
  test('[FB-PAGE] the report form survives losing the connection before opening the stop cards', async ({ page }) => {
    await ahead(page);
    await page.context().setOffline(true);
    await openCards(page);
    await page.locator('.ah-items .place-report').first().click();
    const form = page.getByRole('dialog', { name: 'Report place' });
    await expect(form).toContainText(/OpenStreetMap · [nwr]\d+/);
    await form.getByLabel('Permanently closed').check();
    await form.getByRole('button', { name: 'Ask Finch' }).click();
    const finch = page.getByRole('dialog', { name: 'Finch', exact: true });
    await expect(finch).toBeVisible();
    await finch.getByRole('button', { name: 'Close', exact: true }).click();
    await expect(form.getByLabel('Permanently closed')).toBeChecked();
  });
});

test('[FB-PAGE] [AH-CALL] inspect a mapped stop offline, ask Finch and leave without sending anything', async ({ page }) => {
  await ahead(page);
  const outside: string[] = [];
  page.on('request', request => {
    if (new URL(request.url()).origin !== app!.origin) outside.push(request.url());
  });
  await page.context().setOffline(true);
  await openCards(page);
  const trigger = page.locator('.ah-items').getByRole('button', { name: /Report place/ }).first();
  await expect(trigger).toBeVisible({ timeout: 5000 });
  await trigger.click();
  const dialog = page.getByRole('dialog', { name: 'Report place' });
  await expect(dialog).toContainText(/OpenStreetMap · [nwr]\d+/);
  await dialog.getByLabel('Permanently closed').check();
  await dialog.getByRole('button', { name: 'Ask Finch' }).click();
  const finch = page.getByRole('dialog', { name: 'Finch', exact: true });
  await finch.getByRole('button', { name: 'Close', exact: true }).click();
  await expect(dialog.getByLabel('Permanently closed')).toBeChecked();
  await page.keyboard.press('Escape');
  await expect(trigger).toBeFocused();
  expect(outside).toEqual([]);
});

test('[AH-CALL] [AH-SHARE] showing the cards, the chips, Call and Website and the share step sends nothing; links are tel: and http(s): only', async ({ page }) => {
  await ahead(page);
  const log = sent(page);
  await openEverything(page);
  // every call open now (the cards, and Emergency) asks first (AH-CALL-CONFIRM): its question's one link is a tel:
  const calls = page.locator('.ahead [data-call]');
  expect(await calls.count()).toBeGreaterThan(0);
  for (let i = 0; i < (await calls.count()); i += 1) {
    await calls.nth(i).click();
    const box = page.locator('[data-call-ask]');
    await expect(box.getByRole('link')).toHaveAttribute('href', /^tel:(\+\d{7,15}|1\d{1,3})$/);
    await box.getByRole('button', { name: 'Cancel' }).click();
    await expect(box).toHaveCount(0);
  }
  // and in each chip's panel: every number there is a callable one
  for (const chip of ['Bike shop', 'Pharmacy', 'Bail out by train', 'Toilets', 'Shelter']) {
    await page.locator('.ah-chips').getByRole('button', { name: chip, exact: true }).click();
    const inPanel = page.locator('.ah-chip-panel [data-call]');
    for (let i = 0; i < (await inPanel.count()); i += 1) {
      await inPanel.nth(i).click();
      const box = page.locator('[data-call-ask]');
      await expect(box.getByRole('link'), chip).toHaveAttribute('href', /^tel:\+\d{7,15}$/);
      await box.getByRole('button', { name: 'Cancel' }).click();
    }
  }
  for (const chip of ['Bike shop', 'Shelter']) await page.locator('.ah-chips').getByRole('button', { name: chip, exact: true }).click();
  for (const href of await page.locator('a.ah-link').evaluateAll((as) => as.map((a) => a.getAttribute('href') ?? ''))) {
    expect(href).toMatch(/^https?:\/\//);   // a call is a button that asks first (AH-CALL-CONFIRM)
  }
  await page.getByRole('button', { name: 'Share progress' }).click();
  const sheet = page.locator('[data-share="progress"]');
  await expect(sheet.locator('textarea')).not.toHaveValue('');
  await sheet.getByRole('checkbox').check();
  await expect(sheet.locator('textarea')).toHaveValue(/openstreetmap\.org/);
  await expect(sheet.getByRole('link', { name: 'SMS' })).toHaveAttribute('href', /^sms:\?&body=/);
  await sheet.getByRole('button', { name: 'Copy' }).click();
  await expect(sheet.getByRole('status')).toBeVisible();
  await page.reload({ waitUntil: 'domcontentloaded' });
  await page.getByRole('button', { name: 'Share progress' }).click();
  await expect(page.locator('[data-share="progress"] input[type=checkbox]')).toBeChecked(); // the choice is kept
  expect(await page.evaluate(() => localStorage.getItem('copilot:share-progress'))).toBe('yes');
  const own = new URL(app!.origin).origin;
  expect(log.filter((l) => !l.includes(own))).toEqual([]);
  expect(log.filter((l) => l.startsWith('POST'))).toEqual([]);
});

test('[AH-EMERGENCY] offline after a reload: 112, the fallback line and the coordinates; opening it sends nothing', async ({ page }) => {
  await ahead(page);
  await page.evaluate(async () => { await navigator.serviceWorker.ready; });
  await expect.poll(() => page.evaluate(() => navigator.serviceWorker.controller !== null)).toBe(true);
  await goOffline(page);
  await page.reload({ waitUntil: 'domcontentloaded' });
  const asked: Request[] = [];
  page.on('request', (r) => { asked.push(r); });
  await page.goto(`${app!.origin}/#/ahead`, { waitUntil: 'domcontentloaded' });
  await page.locator('.ah-chips').getByRole('button', { name: 'Emergency', exact: true }).click();
  const card = page.locator('#chip-emergency');
  await card.getByRole('button', { name: 'Call 112' }).click();   // it asks first (AH-CALL-CONFIRM), offline too
  await expect(card.getByRole('link', { name: 'Call 112 now' })).toHaveAttribute('href', 'tel:112');
  await expect(card).toContainText('112 — works across Europe and on many mobile networks; check the local number');
  await expect(card).toContainText(/\d+\.\d{5}, \d+\.\d{5}/);
  // Nothing leaves the phone: every request, the app's own fonts included, is the app's own address answered by its worker.
  for (const r of asked) {
    expect(new URL(r.url()).origin, r.url()).toBe(new URL(app!.origin).origin);
    expect((await r.response())?.fromServiceWorker(), r.url()).toBe(true);
  }
});

test('[AH-EMERGENCY] the Source link is at least 44 px high at 320 and 1280 px, and named "Source of these emergency numbers" (review of #169, m2 and m3)', async ({ page }) => {
  await ahead(page);
  for (const width of [320, 1280]) {
    await page.setViewportSize({ width, height: 800 });
    const chip = page.locator('.ah-chips').getByRole('button', { name: 'Emergency', exact: true });
    if ((await page.locator('#chip-emergency').count()) === 0) await chip.click();
    const source = page.locator('#chip-emergency').getByRole('link', { name: 'Source of these emergency numbers', exact: true });
    await expect(source).toBeVisible();
    await expect(source).toHaveText('Source');
    const box = (await source.boundingBox())!;
    expect(box.height, `${width} px`).toBeGreaterThanOrEqual(43.5);
    expect(box.width, `${width} px`).toBeGreaterThanOrEqual(43.5);
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth), `${width} px`).toBe(true);
  }
});

/** The opener's box and, once it is tapped, the call link's, both in page coordinates; and what lies under the old box now. */
async function openAndMeasure(page: Page, opener: ReturnType<Page['locator']>) {
  await opener.scrollIntoViewIfNeeded();
  const before = await opener.evaluate((el) => { const r = el.getBoundingClientRect(); return { top: r.top + scrollY, bottom: r.bottom + scrollY, left: r.left + scrollX, right: r.right + scrollX }; });
  await opener.click();
  const box = page.locator('[data-call-ask]');
  await expect(box).toBeVisible();
  return page.evaluate((old) => {
    const link = document.querySelector('[data-call-ask] a[href^="tel:"]')!.getBoundingClientRect();
    const linkTop = link.top + scrollY, linkBottom = link.bottom + scrollY;
    let under = 0;
    for (let fy = 0; fy <= 1; fy += 0.05) for (let fx = 0.02; fx <= 0.98; fx += 0.12) {
      const x = old.left + fx * (old.right - old.left) - scrollX, y = old.top + fy * (old.bottom - old.top) - scrollY;
      const hit = document.elementFromPoint(x, y);
      if (hit?.closest('a[href^="tel:"]')) under += 1;
    }
    return { clear: linkTop >= old.bottom + 16 || linkBottom <= old.top, under, height: link.height };
  }, before);
}

const SIZES = [320, 360, 414, 768, 1280];

test('[AH-CALL-CONFIRM] the call link never lies under any part of the button that opened it: 320 to 1280 px, text at 100 % and 200 %; Call N now is at least 56 px', async ({ page }) => {
  await ahead(page);
  for (const width of SIZES) for (const text of ['100%', '200%']) {
    await page.setViewportSize({ width, height: 800 });
    await page.evaluate((t) => { document.documentElement.style.fontSize = t; }, text);
    await openEverything(page);
    const openers = page.locator('.ahead [data-call]');
    const n = await openers.count();
    expect(n).toBeGreaterThan(0);
    for (let i = 0; i < n; i += 1) {
      const m = await openAndMeasure(page, openers.nth(i));
      const where = `${width} px, text ${text}, call ${i}`;
      expect(m.clear, where).toBe(true);
      expect(m.under, where).toBe(0);
      expect(m.height, where).toBeGreaterThanOrEqual(55.5);
      await page.locator('[data-call-ask]').getByRole('button', { name: 'Cancel' }).click();
    }
  }
});

test('[AH-CALL-CONFIRM] at 360 px a double tap on a call button never dials, low on it or high (50, 80, 90, 95, 99 %); nor a double Enter, nor Enter, Tab, Enter in a hurry', async ({ page }) => {
  await page.setViewportSize({ width: 360, height: 640 });
  await ahead(page);
  await openCards(page);
  // Only one shortcut panel can be open; Emergency is the panel whose call buttons this test exercises.
  await page.locator('.ah-chips').getByRole('button', { name: 'Emergency', exact: true }).press('Enter');
  await expect(page.locator('#chip-emergency')).toBeVisible();
  // every activation of a tel: link that was not held back, and none leaves the page
  await page.evaluate(() => {
    (window as unknown as { __dials: number }).__dials = 0;
    window.addEventListener('click', (e) => {
      if (!(e.target as Element | null)?.closest?.('a[href^="tel:"]')) return;
      if (!e.defaultPrevented) (window as unknown as { __dials: number }).__dials += 1;
      e.preventDefault();
    });
  });
  const dials = () => page.evaluate(() => (window as unknown as { __dials: number }).__dials);
  const cancel = async () => {
    const c = page.locator('[data-call-ask]').getByRole('button', { name: 'Cancel' });
    if (await c.count()) await c.click();
    await page.waitForTimeout(450);
  };
  const openers = page.locator('.ahead [data-call]');
  const n = await openers.count();
  for (let i = 0; i < n; i += 1) {
    for (const f of [0.5, 0.8, 0.9, 0.95, 0.99]) {
      const opener = openers.nth(i);
      await opener.scrollIntoViewIfNeeded();
      const b = (await opener.boundingBox())!;
      const x = b.x + b.width / 2, y = b.y + b.height * f;
      await page.mouse.click(x, y);
      await page.waitForTimeout(150);
      await page.mouse.click(x, y);
      expect(await dials(), `call ${i} at ${f * 100} %`).toBe(0);
      await cancel();
    }
    await openers.nth(i).focus();
    await page.keyboard.press('Enter');
    await page.keyboard.press('Enter');
    expect(await dials(), `call ${i}, Enter Enter`).toBe(0);
    await cancel();
    await openers.nth(i).focus();
    await page.keyboard.press('Enter');
    await page.keyboard.press('Tab');
    await page.keyboard.press('Enter');
    expect(await dials(), `call ${i}, Enter Tab Enter`).toBe(0);
    await cancel();
  }
  // and a deliberate call still goes: after the question has stood a moment
  await openers.first().click();
  await page.waitForTimeout(450);
  await page.locator('[data-call-ask]').getByRole('link').click();
  expect(await dials()).toBe(1);
});

/** Every tel: link on the page, whether shown or not. */
const telLinks = (page: Page) => page.evaluate(() => [...document.querySelectorAll('a[href]')].filter((a) => /^\s*tel:/i.test(a.getAttribute('href') ?? '')).length);

test('[AH-CALL-CONFIRM] no tel: link is ever the first tap: on every screen, with everything open on Ahead, and Emergency with no route', async ({ page }) => {
  await ahead(page);
  await openEverything(page, async (chip) => {
    const more = page.locator('.ahead button', { hasText: /^Show \d+ more$/ });
    while ((await more.count()) > 0) await more.first().click();
    expect(await telLinks(page), chip).toBe(0);
  });
  for (const hash of ['#/trip', '#/tools', '#/you', '#/tools/tyre']) {
    await page.goto(`${app!.origin}/${hash}`, { waitUntil: 'domcontentloaded' });
    await page.waitForSelector('#app .shell');
    await page.waitForTimeout(300);
    expect(await telLinks(page), hash).toBe(0);
  }
  // a rider with no route: a fresh address, so nothing is stored
  await app!.close();
  app = await loadApp(page, { launch: true, path: '/#/ahead' });
  await expect(page.locator('[data-ahead="no-route"]')).toBeVisible();
  await page.locator('.ah-chips').getByRole('button', { name: 'Emergency', exact: true }).click();
  await expect(page.locator('#chip-emergency [data-call]').first()).toBeVisible();
  expect(await telLinks(page)).toBe(0);
});

test('[AH-CALL-CONFIRM] offline at 360 px: Call 112 asks with the number and who it is, Call 112 now is the exact tel:112, Cancel changes nothing; 44 px targets', async ({ page }) => {
  await page.setViewportSize({ width: 360, height: 640 });
  await ahead(page);
  await page.evaluate(async () => { await navigator.serviceWorker.ready; });
  await expect.poll(() => page.evaluate(() => navigator.serviceWorker.controller !== null)).toBe(true);
  await goOffline(page);
  await page.reload({ waitUntil: 'domcontentloaded' });
  // The screen as the stored trip draws it, not its first frame: a card opened before that is drawn again, and the question with it.
  await expect(page.locator('[data-ahead="answers"]')).toBeVisible();
  await expect(page.locator('[data-card]')).toHaveCount(6);
  const asked = sent(page);
  await page.locator('.ah-chips').getByRole('button', { name: 'Emergency', exact: true }).click();
  const card = page.locator('#chip-emergency');
  const before = await card.innerHTML();
  await card.getByRole('button', { name: 'Call 112' }).click();
  const box = card.getByRole('alertdialog');
  await expect(box).toContainText('Call 112?');
  await expect(box).toContainText('All emergencies');
  const now = box.getByRole('link', { name: 'Call 112 now' });
  await expect(now).toHaveAttribute('href', 'tel:112');
  expect(await telLinks(page)).toBe(1);
  const targets = await box.evaluate((dialog) => [...dialog.querySelectorAll('a, button')].map((control) => {
    const { width, height } = control.getBoundingClientRect();
    return { width, height };
  }));
  expect(targets).toHaveLength(2);
  for (const { width, height } of targets) {
    expect(height).toBeGreaterThanOrEqual(43.5);
    expect(width).toBeGreaterThanOrEqual(43.5);
  }
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
  // a scroll does not close it; Cancel does, and leaves the card as it was
  await page.mouse.wheel(0, 400);
  await expect(box).toBeVisible();
  await box.getByRole('button', { name: 'Cancel' }).click();
  await expect(box).toHaveCount(0);
  expect(await card.innerHTML()).toBe(before);
  expect(await telLinks(page)).toBe(0);
  expect(asked.filter((l) => !l.includes(new URL(app!.origin).host))).toEqual([]);
});

test('[AH-CALL-CONFIRM] a text message only opens the messaging app with the words to change: SMS stays a plain sms: link, and nothing is sent', async ({ page }) => {
  await ahead(page);
  const log = sent(page);
  await page.getByRole('button', { name: 'Share progress' }).click();
  const sms = page.locator('[data-share="progress"]').getByRole('link', { name: 'SMS' });
  await expect(sms).toHaveAttribute('href', /^sms:\?&body=[^&]+$/);   // no number: the rider picks one in the messaging app
  expect(await sms.getAttribute('target')).toBeNull();
  // Opening the editor fetches the shared forms script and makes no other request.
  expect(log).toHaveLength(1);
  expect(log[0]).toMatch(/^GET /);
  const loaded = new URL(log[0]!.slice(4));
  expect(loaded.origin).toBe(app!.origin);
  expect(loaded.pathname).toMatch(/^\/assets\/ride-forms-[\w-]+\.js$/);
});

test('[AH-EMERGENCY-POSITION] no route, offline, 360 px: Emergency’s own Update position shows the coordinates and their age; denied says what to do', async ({ page, context }) => {
  await page.setViewportSize({ width: 360, height: 640 });
  app = await loadApp(page, { launch: true, path: '/#/ahead' });
  await expect(page.locator('[data-ahead="no-route"]')).toBeVisible();
  const emergency = page.locator('#chip-emergency');
  const open = async () => {
    await page.locator('.ah-chips').getByRole('button', { name: 'Emergency', exact: true }).click();
    await expect(emergency).toBeVisible();
  };
  // no permission: the browser says no
  await open();
  await emergency.getByRole('button', { name: 'Update position' }).click();
  await expect(emergency.getByRole('status')).toContainText('Allow it in the phone settings');
  // allowed, and offline: the phone's own position, with no request
  await context.grantPermissions(['geolocation'], { origin: app.origin });
  await context.setGeolocation({ latitude: 48.85837, longitude: 2.29448, accuracy: 9 });
  await page.evaluate(async () => { await navigator.serviceWorker.ready; });
  await expect.poll(() => page.evaluate(() => navigator.serviceWorker.controller !== null)).toBe(true);
  await goOffline(page);
  await page.reload({ waitUntil: 'domcontentloaded' });
  const asked = sent(page);
  await open();
  await emergency.getByRole('button', { name: 'Update position' }).click();
  await expect(emergency).toContainText('48.85837, 2.29448');
  await expect(emergency).toContainText(/Last position at \d{2}:\d{2} \((just now|1 min ago)\)/);
  await expect(emergency).not.toContainText('No position yet');
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
  for (const el of await emergency.locator('button, a.btn').all()) {
    if (!(await el.isVisible())) continue;
    expect((await el.boundingBox())!.height).toBeGreaterThanOrEqual(43.5);
  }
  // 112 still asks first
  await emergency.getByRole('button', { name: 'Call 112' }).click();
  await expect(emergency.getByRole('link', { name: 'Call 112 now' })).toHaveAttribute('href', 'tel:112');
  expect(asked.filter((l) => !l.includes(new URL(app!.origin).host))).toEqual([]);
});

test('Ahead has no automatic accessibility violations with everything open, and every control is at least 44 px', async ({ page }) => {
  await ahead(page);
  await openEverything(page);
  const results = await new AxeBuilder({ page }).analyze();
  expect(results.violations.map((v) => `${v.id}: ${v.nodes.map((n) => n.target.join(' ')).join('; ')}`)).toEqual([]);
  for (const el of await page.locator('.ahead button, .ahead a.btn, .ahead select, .ahead input[type=number]').all()) {
    if (!(await el.isVisible())) continue;
    const box = (await el.boundingBox())!;
    expect(box.height, await el.innerText().catch(() => '')).toBeGreaterThanOrEqual(43.5);
  }
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
});

// ---- The strip's icons on the line (the owner's device check of 5 November) -------------------------------------------------------

/** Draws a moment on Ahead through the test-hooks build's door, with the fixtures' sun in a form the case file can carry. */
async function drawCase(page: Page, inputs: ReturnType<typeof ownersDay>, ready = '[data-strip] .ah-icon'): Promise<void> {
  const sun = sunOf({ kind: 'stub', tz: 'Europe/Berlin', sunset: '18:42', dusk: '19:17' });
  const json = encodeCase({ id: 'AH-STRIP-LINE', seed: 0, replayPath: '', message: '', inputs: { ...inputs, sun } });
  await page.waitForFunction(() => '__wf' in window);
  await page.evaluate((text) => (window as unknown as { __wf: { loadCase: (t: string) => void } }).__wf.loadCase(text), json);
  await expect(page.locator(ready).first()).toBeVisible();
}

test('[AH-DAYLIGHT-ARRIVAL-DE] German departure, arrival and sunset stay visible on the Daylight card offline', async ({ page }) => {
  test.skip(!['app-phone', 'app-phone-light'].includes(test.info().project.name), 'narrow phone in both themes');
  await page.setViewportSize({ width: 320, height: 640 });
  await page.addInitScript(() => localStorage.setItem('copilot:language:v1', 'de'));
  const inputs = ownersDay();
  await page.clock.install({ time: inputs.now });
  app = await loadApp(page, { launch: true, testHooks: true });
  await page.evaluate(async () => { await navigator.serviceWorker.ready; });
  await expect.poll(() => page.evaluate(() => navigator.serviceWorker.controller !== null)).toBe(true);
  await goOffline(page);
  await page.reload({ waitUntil: 'domcontentloaded' });
  await drawCase(page, inputs);
  await page.locator('.ah-cards > summary').click();
  const day = page.locator('[data-card="daylight"] .ah-toggle');
  await expect(day).toHaveAttribute('lang', 'de');
  await expect(day).toHaveText(/^Bei km 57,5 etwa \d{2}:\d{2} Uhr · vor Sonnenuntergang \(18:42 Uhr\)$/);
  await day.click();
  await expect(day).toHaveAttribute('aria-expanded', 'true');

  const before = rainyStop({
    now: '2026-10-16 07:00', positions: [], spots: [],
    trip: { ...rainyTrip(), departureDate: SAT },
  });
  await drawCase(page, before, '[data-card="daylight"] .ah-toggle');
  await expect(day).toHaveAttribute('lang', 'de');
  await expect(day).toHaveText(/^Tag 1, .* · spätestens gegen \d{2}:\d{2} Uhr losfahren · bis km 70 vor Sonnenuntergang \(18:42 Uhr\)\.$/);
});

test('[AH-FOOD-AVAILABILITY-DE] German Food explains a missing departure date offline', async ({ page }) => {
  test.skip(!['app-phone', 'app-phone-light'].includes(test.info().project.name), 'narrow phone in both themes');
  await page.setViewportSize({ width: 320, height: 640 });
  await page.addInitScript(() => localStorage.setItem('copilot:language:v1', 'de'));
  const inputs = rainyStop();
  await page.clock.install({ time: inputs.now });
  app = await loadApp(page, { launch: true, testHooks: true });
  await page.evaluate(async () => { await navigator.serviceWorker.ready; });
  await expect.poll(() => page.evaluate(() => navigator.serviceWorker.controller !== null)).toBe(true);
  await goOffline(page);
  await page.reload({ waitUntil: 'domcontentloaded' });
  await drawCase(page, inputs);
  await page.locator('.ah-cards > summary').click();
  const food = page.locator('[data-card="food"] .ah-toggle');
  await expect(food).toHaveAttribute('lang', 'en');
  await drawCase(page, { ...inputs, trip: { ...inputs.trip, departureDate: null } }, '[data-card="food"] .ah-toggle');
  await expect(food).toHaveText('Gib ein Abfahrtsdatum an, um zu sehen, was bei deiner Ankunft geöffnet ist.');
  await expect(food).toHaveAttribute('lang', 'de');
});

test('[AH-SLEEP-AVAILABILITY-DE] German Sleep explains the availability of named campsites and when map data is missing offline', async ({ page }) => {
  test.skip(!['app-phone', 'app-phone-light'].includes(test.info().project.name), 'narrow phone in both themes');
  await page.setViewportSize({ width: 320, height: 640 });
  await page.addInitScript(() => localStorage.setItem('copilot:language:v1', 'de'));
  const inputs = rainyStop({ spots: RAINY_SPOTS.map((spot) => spot.km === 163 ? { ...spot, km: 163.5 } : spot) });
  await page.clock.install({ time: inputs.now });
  app = await loadApp(page, { launch: true, testHooks: true });
  await page.evaluate(async () => { await navigator.serviceWorker.ready; });
  await expect.poll(() => page.evaluate(() => navigator.serviceWorker.controller !== null)).toBe(true);
  await goOffline(page);
  await page.reload({ waitUntil: 'domcontentloaded' });
  await drawCase(page, inputs);
  await page.locator('.ah-cards > summary').click();
  const selector = '[data-card="sleep"] .ah-toggle';
  const sleep = page.locator(selector);
  await expect(sleep).toHaveText('Öffnungszeiten unbekannt: Camping Rheinaue, km 163,5');
  await expect(sleep).toHaveAttribute('lang', 'de');
  const camp = inputs.places.find((place) => place.name === 'Camping Rheinaue')!;
  const hours = inputs.hours.map((entry) => entry.placeId === camp.id ? openAllYear(camp.id) : entry);
  await drawCase(page, { ...inputs, hours }, selector);
  await expect(sleep).toHaveText('Laut Karte über Nacht geöffnet: Camping Rheinaue, km 163,5');
  await expect(sleep).toHaveAttribute('lang', 'de');
  await drawCase(page, rainyStop({ spots: [] }), selector);
  await expect(sleep).toHaveText('Hier ist kein geöffneter Schlafplatz verzeichnet');
  await expect(sleep).toHaveAttribute('lang', 'de');
  await drawCase(page, rainyStop({ spots: [], savedKm: [] }), selector);
  await expect(sleep).toHaveText('Hier sind keine Ortsdaten gespeichert');
  await expect(sleep).toHaveAttribute('lang', 'de');
});

/** Where the strip's line, track, marker, icons and bands are on the page. */
const stripGeometry = (page: Page) => page.evaluate(() => {
  const box = (el: Element) => { const r = el.getBoundingClientRect(); return { x: r.left, y: r.top, w: r.width, h: r.height, cx: r.left + r.width / 2, cy: r.top + r.height / 2 }; };
  const strip = document.querySelector('[data-strip]')!;
  return {
    line: box(strip.querySelector('.ah-strip-line')!),
    marker: box(strip.querySelector('.bike-marker')!),
    icons: [...strip.querySelectorAll<HTMLElement>('.ah-icon')].map((b) => ({ ...box(b), km: Number(b.dataset.km), kind: b.className, disc: box(b.querySelector('svg')!) })),
    bands: [...strip.querySelectorAll<HTMLElement>('.ah-band')].map((b) => {
      const bar = box(b.querySelector('.ah-band-bar')!);
      // Is there a point of the band a finger can reach, and does the bar show above or below whatever covers it?
      const hits: boolean[] = [];
      const r = b.getBoundingClientRect();
      for (let fx = 0.05; fx < 1; fx += 0.1) for (let fy = 0.05; fy < 1; fy += 0.1) hits.push(document.elementFromPoint(r.left + fx * r.width, r.top + fy * r.height)?.closest('.ah-band') === b);
      return { bar, tappable: hits.some(Boolean) };
    }),
    scroll: document.documentElement.scrollWidth - window.innerWidth,
  };
});

test('[AH-STRIP-LINE] the owner\'s day at 360 and 1280 px: the icons on the line at their kilometre, spread along it, the stop\'s sleep place at the end', async ({ page }) => {
  test.skip(!['app-phone', 'app-laptop'].includes(test.info().project.name), 'both widths in the phone and laptop projects');
  const inputs = ownersDay();
  await page.clock.install({ time: inputs.now }); // the moment of the case, so the page draws that day
  app = await loadApp(page, { launch: true, testHooks: true });
  await drawCase(page, inputs);
  const g = await stripGeometry(page);
  const start = 14.6;
  const end = 57.5;
  expect(g.scroll).toBeLessThanOrEqual(0);
  expect(g.icons.length).toBeGreaterThanOrEqual(3);
  for (const icon of g.icons) {
    expect(Math.abs(icon.cy - g.line.cy), `${icon.kind} on the line`).toBeLessThanOrEqual(1);
    expect(Math.abs(icon.cx - (g.line.x + ((icon.km - start) / (end - start)) * g.line.w)), `${icon.kind} at km ${icon.km}`).toBeLessThanOrEqual(3);
    expect(icon.w).toBeGreaterThanOrEqual(44);
    expect(icon.h).toBeGreaterThanOrEqual(44);
    expect(icon.x, 'clear of the bike marker').toBeGreaterThanOrEqual(g.marker.x + g.marker.w);
  }
  const last = g.icons[g.icons.length - 1]!;
  expect(last.km).toBe(end);
  expect(last.kind).toContain('ah-icon-sleep');
  expect(Math.abs(last.cx - (g.line.x + g.line.w))).toBeLessThanOrEqual(3);
  // none covers another
  for (let n = 1; n < g.icons.length; n += 1) expect(g.icons[n]!.x).toBeGreaterThanOrEqual(g.icons[n - 1]!.x + g.icons[n - 1]!.w);
  // spread: the first place near the start, the last at the stop
  expect(last.cx - g.icons[0]!.cx).toBeGreaterThan(0.85 * g.line.w);
  const y = async (selector: string) => (await page.locator(selector).boundingBox())!.y;
  expect(await y('[data-card="weather"]')).toBeLessThan(await y('[data-update-position]'));
  expect(await y('[data-update-position]')).toBeLessThan(await y('[data-strip]'));
  expect(await y('[data-strip]')).toBeLessThan(await y('.ah-chips'));
  if (test.info().project.name === 'app-phone') {
    expect(await y('.ah-chips')).toBeLessThan(await y('[aria-controls="ah-ride-details"]'));
    const tabs = await y('nav.tabs');
    for (const name of ['Bike shop', 'Pharmacy']) {
      const box = (await page.getByRole('button', { name, exact: true }).boundingBox())!;
      expect(box.y + box.height, name).toBeLessThanOrEqual(tabs);
    }
  }
  await expect(page.locator('#ah-ride-details')).toBeHidden();
  await page.locator(`.ah-icon-sleep[data-km="${end}"]`).click();
  const sleep = page.locator('[data-card="sleep"] .ah-toggle');
  await expect(sleep).toBeFocused();
  await expect(sleep).toHaveAttribute('aria-expanded', 'true');
});

test('[AH-STRIP] a tap on a strip icon, and Back to today at the top, leave the focus on the title button of a card, never the body of the page (review of #142, I4 and M1)', async ({ page }) => {
  test.skip(!['app-phone', 'app-laptop'].includes(test.info().project.name), 'both widths in the phone and laptop projects');
  const inputs = rainyStop({ plan: { date: SAT, backToTodayAt: null } });
  await page.clock.install({ time: inputs.now });
  app = await loadApp(page, { launch: true, testHooks: true });
  await drawCase(page, inputs);
  const focused = () => page.evaluate(() => {
    const el = document.activeElement;
    return { tag: el?.tagName ?? '', card: el?.closest('[data-card]')?.getAttribute('data-card') ?? '', toggle: el?.classList.contains('ah-toggle') ?? false };
  });
  const icon = page.locator('[data-strip] .ah-icon').first();
  await icon.focus();
  await page.keyboard.press('Enter');
  if (await icon.getAttribute('aria-expanded') === 'true') {
    await expect(icon).toBeFocused();
    await expect(page.locator('#ah-strip-stops')).toBeVisible();
    await page.locator('#ah-strip-stops button').first().press('Enter');
  }
  // The focus moves once the card has opened (a tick later): wait for it there, then check it is no longer the icon nor the body.
  await expect.poll(async () => (await focused()).toggle).toBe(true);
  expect((await focused()).tag).toBe('BUTTON');
  await page.locator('[data-back-today] button').click();
  await expect.poll(async () => (await focused()).card).toBe('daylight');
  expect(await focused()).toEqual({ tag: 'BUTTON', card: 'daylight', toggle: true });
});

test('[AH-STRIP-GROUP] the +N badge reveals tappable stops beside the timeline before any card opens', async ({ page }) => {
  test.skip(!['app-phone', 'app-phone-light'].includes(test.info().project.name), 'narrow phone in both themes');
  const inputs = ownersDay();
  await page.clock.install({ time: inputs.now });
  app = await loadApp(page, { launch: true, testHooks: true });
  await drawCase(page, inputs);
  const strip = page.locator('[data-strip]');
  const group = strip.locator('.ah-icon-more').first();
  const badge = group.locator('.ah-icon-n');
  const stops = strip.getByRole('group', { name: 'Stops in this group' });
  const details = page.locator('#ah-ride-details');

  // Put the badge just above the tab bar, as it was in the phone recording.
  await group.evaluate((el) => {
    const bottom = document.querySelector('nav.tabs')!.getBoundingClientRect().top;
    window.scrollBy(0, el.getBoundingClientRect().bottom - bottom + 8);
  });
  const target = (await group.boundingBox())!;
  const count = (await badge.boundingBox())!;
  expect(count.x + count.width).toBeLessThanOrEqual(target.x + target.width);
  expect(count.y + count.height).toBeLessThanOrEqual(target.y + target.height);
  await page.mouse.click(count.x + count.width - 2, count.y + count.height - 2);
  await expect(group).toHaveAttribute('aria-expanded', 'true');
  await expect(details).toBeHidden();
  const choices = stops.getByRole('button');
  expect(await choices.count()).toBe(Number(await badge.textContent()) + 1);
  await expect(strip.locator('.ah-strip-line')).toBeInViewport({ ratio: 1 });
  for (const choice of await choices.all()) {
    const rect = (await choice.boundingBox())!;
    expect(rect.height).toBeGreaterThanOrEqual(44);
    expect(rect.y + rect.height).toBeLessThanOrEqual((await page.locator('nav.tabs').boundingBox())!.y);
  }

  await group.press('Enter');
  await expect(group).toHaveAttribute('aria-expanded', 'false');
  await expect(stops).toBeHidden();
  await group.press('Enter');
  await expect(stops).toBeVisible();
  await expect(group).toBeFocused();
  // Reach the water stop with Tab from the group button, then open its detail with Enter.
  const waterStop = stops.getByRole('button', { name: /^Water at km / }).first();
  const canTabThrough = await strip.getByRole('button').count();
  for (let i = 0; i < canTabThrough; i++) {
    await page.keyboard.press('Tab');
    if (await waterStop.evaluate((el) => el === document.activeElement)) break;
  }
  await expect(waterStop).toBeFocused();
  await page.keyboard.press('Enter');
  const water = page.locator('[data-card="water"] .ah-toggle');
  await expect(water).toHaveAttribute('aria-expanded', 'true');
  await expect(water).toBeFocused();
});


test('[AH-STRIP] rain explains itself on the route and leaves the stops clear', async ({ page }) => {
  await page.setViewportSize({ width: 360, height: 640 });
  await page.addInitScript(() => localStorage.setItem('copilot:language:v1', 'de'));
  const inputs = rainyStop();
  await page.clock.install({ time: inputs.now });
  app = await loadApp(page, { launch: true, testHooks: true });
  await drawCase(page, inputs);
  const key = page.locator('[data-strip] .ah-weather-key');
  await expect(key).toBeVisible();
  await expect(key.locator('span')).toHaveText(['Regen wahrscheinlich', 'Regen möglich']);
  await page.evaluate(() => document.fonts.ready);
  const [likely, possible] = await key.locator('span').evaluateAll(words => words.map(el => el.getBoundingClientRect().top));
  expect(possible, 'both labels fit on one line at 360 px').toBe(likely);
  await expect(page.locator('[data-card="weather"] .ah-card-detail')).toContainText('8 von 10 Prognosen zeigen hier gegen 14:30 Uhr Regen.');
  const rails = await page.locator('[data-strip] .ah-band-bar').evaluateAll(bars => bars.map(bar => {
    const top = getComputedStyle(bar, '::before'), bottom = getComputedStyle(bar, '::after');
    return { centre: getComputedStyle(bar).backgroundColor, height: parseFloat(top.height) + parseFloat(bottom.height), opacity: +top.opacity };
  }));
  expect(rails.length).toBeGreaterThan(1);
  for (const rail of rails) {
    expect(rail.centre).toBe('rgba(0, 0, 0, 0)');
    expect(rail.height).toBeGreaterThan(0);
    expect(rail.height).toBeLessThanOrEqual(10);
    expect(rail.opacity).toBeGreaterThan(0);
    expect(rail.opacity).toBeLessThan(0.8);
  }
  await page.setViewportSize({ width: 320, height: 640 });
  const last = page.locator('[data-strip] .ah-icon').last();
  await expect(last).toBeInViewport();
  await expect(page.locator('.tabs .wf-bird')).toBeVisible();
  await expect.poll(() => last.evaluate(button => {
    const bird = document.querySelector('.tabs .wf-bird')!.getBoundingClientRect();
    const disc = button.querySelector('svg')!.getBoundingClientRect();
    return disc.right <= bird.left || disc.bottom <= bird.top || disc.top >= bird.bottom;
  })).toBe(true);
  await page.evaluate(() => { document.documentElement.style.fontSize = '200%'; });
  await expect(key).toBeVisible();
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(320);
  await drawCase(page, rainyStop({ spells: [] }));
  await expect(key).toHaveCount(0);
  await expect(page.locator('.ah-band')).toHaveCount(0);
});

test('[AH-STRIP-LINE] an icon over a rain band: the band shows above and below it and can still be tapped', async ({ page }) => {
  test.skip(!['app-phone', 'app-laptop'].includes(test.info().project.name), 'both widths in the phone and laptop projects');
  const inputs = rainyStop();
  await page.clock.install({ time: inputs.now }); // the moment of the case, so its rain is the forecast's present
  app = await loadApp(page, { launch: true, testHooks: true });
  await drawCase(page, inputs);
  // The weather overview can put the strip below the fixed tab bar on a phone.
  await page.locator('[data-strip]').evaluate((strip) => strip.scrollIntoView({ block: 'center', behavior: 'instant' }));
  const g = await stripGeometry(page);
  expect(g.bands.length).toBeGreaterThan(0);
  for (const band of g.bands) {
    expect(band.tappable).toBe(true);
    for (const icon of g.icons.filter((i) => i.cx > band.bar.x && i.cx < band.bar.x + band.bar.w)) {
      expect(band.bar.y, 'the bar shows above the icon').toBeLessThan(icon.disc.y);
      expect(band.bar.y + band.bar.h, 'and below it').toBeGreaterThan(icon.disc.y + icon.disc.h);
    }
  }
  expect(g.scroll).toBeLessThanOrEqual(0);
});

// Review I1 of PR 45: a shelter icon over a thunder band hid the band's bolt, leaving the warning to colour alone (AH-STRIP).
// Wider: thunder from before the rider to km 137, its shelter (Café Lindenhof, km 131, open, seats inside) at the middle. Narrower: a
// band of 0.8 km around the water and food icons at km 131.
for (const [name, range, what] of [['wider than the icon', [100, 137], 'Cover'], ['narrower than the icon', [130.6, 131.4], 'Water']] as const) {
  test(`[AH-STRIP] a thunder band ${name} keeps its bolt in sight with an icon (${what}) at its middle`, async ({ page }) => {
    test.skip(!['app-phone', 'app-laptop'].includes(test.info().project.name), 'both widths in the phone and laptop projects');
    const inputs = rainyStop({
      spells: [{ range: [...range], stamps: stamps(SAT, 13, 15), pp: 80, code: 95, mm: 2 }],
      opts: { from: '2026-10-16 01:00', extraKms: [125, range[0], 131, range[1], 137] },
    });
    await page.clock.install({ time: inputs.now });
    app = await loadApp(page, { launch: true, testHooks: true });
    await drawCase(page, inputs);
    await page.locator('[data-strip]').evaluate((strip) => strip.scrollIntoView({ block: 'center', behavior: 'instant' }));
    const seen = await page.evaluate((kind) => {
      const strip = document.querySelector('[data-strip]')!;
      const band = strip.querySelector<HTMLElement>('.ah-band-thunder')!;
      const bolt = band.querySelector('.ah-bolt')!.getBoundingClientRect();
      const bar = band.querySelector('.ah-band-bar')!.getBoundingClientRect();
      const marks = [...strip.querySelectorAll('.ah-icon > svg, .ah-icon-n')].map((d) => d.getBoundingClientRect());
      const overlaps = (a: DOMRect, b: DOMRect) => a.left < b.right && b.left < a.right && a.top < b.bottom && b.top < a.bottom;
      const over = [...strip.querySelectorAll<HTMLElement>('.ah-icon')].filter((i) => {
        const r = i.getBoundingClientRect();
        return r.left + r.width / 2 >= bar.left - 1 && r.left + r.width / 2 <= bar.right + 1 && (i.getAttribute('aria-label') ?? '').includes(kind);
      });
      const top = document.elementFromPoint(bolt.left + bolt.width / 2, bolt.top + bolt.height / 2);
      return { iconOver: over.length, covered: marks.some((d) => overlaps(d, bolt)), boltOnTop: !!top?.closest('.ah-bolt'), barW: bar.width };
    }, what);
    expect(seen.iconOver, `the ${what} icon lies over the thunder band`).toBeGreaterThan(0);
    expect(seen.covered, 'no icon covers the bolt').toBe(false);
    expect(seen.boltOnTop, 'the bolt is what shows at its place').toBe(true);
    if (name === 'narrower than the icon') expect(seen.barW).toBeLessThan(44);
    if (name === 'wider than the icon') expect(seen.barW).toBeGreaterThan(44);
  });
}

// Review of PR 73, M3: Ahead's own Prepare this route button is wired to Trip's very prepare, not a stand-in: on the fixture route
// with nothing saved it saves the places, and the cards that waited for them answer.
test('[AH-EMPTY] [AH-BEFORE-READY] German route invitation, offline help and retry work on a small phone', async ({ page }) => {
  test.skip(!['app-phone', 'app-phone-light'].includes(test.info().project.name), 'narrow phone in both themes');
  await page.setViewportSize({ width: 320, height: 568 });
  await page.addInitScript(() => localStorage.setItem('copilot:language:v1', 'de'));
  app = await loadApp(page, { launch: true, path: '/#/ahead' });
  const empty = page.locator('[data-empty]');
  const add = empty.getByRole('link', { name: 'Strecke in „Tour“ hinzufügen', exact: true });
  await expect(empty).toHaveAttribute('lang', 'de');
  await expect(add).toBeInViewport();
  await empty.getByRole('button', { name: 'Was zeigt „Unterwegs“?' }).click();
  const help = empty.getByRole('dialog');
  await expect(help).toContainText('Finde Wasser, Verpflegung und Schlafplätze.');
  await help.getByRole('button', { name: 'Schließen' }).click();
  await add.click();
  await expect(page.getByRole('heading', { name: 'Tour', level: 1 })).toBeVisible();

  await preparedTrip(page, 'heidelberg-strasbourg');
  await servePack(page, 'heidelberg-strasbourg');
  await page.route('https://api.open-meteo.com/**', (route) => route.abort());
  await page.goto(`${app.origin}/#/ahead`);
  const ready = page.locator('[data-need-ready]');
  await expect(ready).toHaveAttribute('lang', 'de');
  await expect(ready.getByRole('heading', { name: '„Unterwegs“ ohne Netz nutzen' })).toBeVisible();
  await ready.getByRole('button', { name: 'Was wird für die Offline-Nutzung gespeichert?' }).click();
  await expect(ready.getByRole('dialog')).toContainText('Bis dahin verwendet „Unterwegs“ nur deine Streckendaten.');
  await ready.getByRole('button', { name: 'Schließen' }).click();
  await ready.getByRole('button', { name: 'Strecke für offline vorbereiten', exact: true }).click();
  await expect(ready.getByRole('progressbar')).toBeVisible();
  await expect(ready.getByText(/^Schritt \d+ von 6:/)).toBeVisible();
  await expect(ready.getByRole('heading', { name: 'Nicht gespeichert' })).toBeVisible({ timeout: 120_000 });
  await goOffline(page);
  await page.reload({ waitUntil: 'domcontentloaded' });
  await expect(ready.getByRole('button', { name: 'Erneut versuchen', exact: true })).toBeVisible();
});

test('[AH-MANUAL] denied location explains the German picker, which opens for the first time offline', async ({ page }) => {
  test.skip(!['app-phone', 'app-phone-light'].includes(test.info().project.name), 'narrow phone in both themes');
  await page.setViewportSize({ width: 320, height: 640 });
  await page.addInitScript(() => {
    localStorage.setItem('copilot:language:v1', 'de');
    Object.defineProperty(navigator, 'geolocation', { configurable: true, value: {
      watchPosition(_ok: PositionCallback, denied: PositionErrorCallback) {
        queueMicrotask(() => denied({ code: 1 } as GeolocationPositionError));
        return 1;
      },
      clearWatch() {},
    } });
  });
  app = await loadApp(page);
  await preparedTrip(page, 'heidelberg-strasbourg');
  await page.goto(`${app.origin}/#/ahead`);
  const update = page.getByRole('button', { name: 'Position aktualisieren', exact: true });
  const manual = page.getByRole('button', { name: 'Position von Hand setzen', exact: true });
  await expect(page.getByText('Wo bist du gerade auf der Strecke?')).toBeVisible();
  const basis = page.locator('[data-strip] [data-time-basis]');
  await expect(basis).toHaveText('Ab Etappenstart geschätzt');
  for (const button of [manual, update]) {
    const box = (await button.boundingBox())!;
    expect(box.y + box.height).toBeLessThanOrEqual((await page.locator('nav.tabs').boundingBox())!.y);
  }
  await update.click();
  await expect(page.locator('.ah-position-controls [role=status]')).toContainText('Der Standortzugriff ist ausgeschaltet oder für Wayfinch gesperrt.');
  await expect(basis).toBeVisible();
  await expect.poll(() => page.evaluate(() => navigator.serviceWorker.controller !== null)).toBe(true);
  await goOffline(page);
  await page.reload({ waitUntil: 'domcontentloaded' });
  await expect(manual).toHaveAttribute('aria-expanded', 'false');
  await manual.click();
  const picker = page.getByRole('group', { name: 'Position von Hand setzen', exact: true });
  await expect(picker).toHaveAttribute('lang', 'de');
  const km = picker.getByLabel('Streckenkilometer');
  const use = picker.getByRole('button', { name: 'Position übernehmen' });
  await expect(km).toHaveAttribute('inputmode', 'decimal');
  await km.fill('12,,5');
  await expect(use).toBeDisabled();
  await km.fill('12,5');
  await expect(picker.getByRole('slider')).toHaveAttribute('aria-valuetext', /^km 12,5 von /);
  await use.click();
  await expect(page.locator('[data-position-line]')).toContainText(/km 12,5 von .*manuell gesetzt/);
  await expect(basis).toHaveCount(0);
  await expect(manual).toHaveAttribute('aria-expanded', 'false');
});

test('[WXR-UPDATE-LANGUAGE] prevents an offline weather request and explains the outcome in German', async ({ page }) => {
  test.skip(!['app-phone', 'app-phone-light'].includes(test.info().project.name), 'narrow phone in both themes');
  await page.setViewportSize({ width: 320, height: 640 });
  await page.addInitScript(() => localStorage.setItem('copilot:language:v1', 'de'));
  app = await loadApp(page);
  await preparedTrip(page, 'heidelberg-strasbourg', { places: true });
  await page.goto(`${app.origin}/#/ahead`);
  await expect.poll(() => page.evaluate(() => navigator.serviceWorker.controller !== null)).toBe(true);
  await goOffline(page);
  await page.reload({ waitUntil: 'domcontentloaded' });
  const weather = page.locator('#card-weather');
  await weather.getByRole('heading', { level: 2 }).getByRole('button').click();
  const update = weather.getByRole('button', { name: 'Wetter aktualisieren' });
  const network = sent(page);
  await update.click();
  const status = weather.locator('.ah-weather-update [role="status"]');
  await expect(status).toHaveAttribute('lang', 'de');
  await expect(status).toHaveText('Keine Internetverbindung. Keine Wettervorhersage gespeichert.');
  expect(network.filter((request) => !request.includes(app!.origin))).toEqual([]);
});

test('[AH-RIDE-DETAILS] German shortcuts and ride topics stay usable offline in a narrow view', async ({ page }) => {
  test.skip(!['app-phone', 'app-phone-light'].includes(test.info().project.name), 'narrow phone in both themes');
  await page.setViewportSize({ width: 360, height: 640 });
  await page.addInitScript(() => localStorage.setItem('copilot:language:v1', 'de'));
  app = await loadApp(page);
  await preparedTrip(page, 'heidelberg-strasbourg', { places: true });
  await page.goto(`${app.origin}/#/ahead`);
  await expect.poll(() => page.evaluate(() => navigator.serviceWorker.controller !== null)).toBe(true);
  await goOffline(page);
  await page.reload({ waitUntil: 'domcontentloaded' });

  const row = page.getByRole('group', { name: 'Weitere Funktionen' });
  await expect(row).toHaveAttribute('lang', 'de');
  for (const label of ['Fahrradladen', 'Apotheke', 'Bahn als Alternative', 'Toiletten', 'Unterstand']) {
    await expect(row.getByRole('button', { name: label, exact: true })).toBeVisible();
  }
  for (const label of ['Fahrradladen', 'Apotheke']) {
    const opener = row.getByRole('button', { name: label, exact: true });
    await opener.click();
    const card = page.getByRole('region', { name: label, exact: true });
    await expect(card).toBeVisible();
    await expect(card.locator('.ah-topic')).toHaveAttribute('lang', 'de');
    await card.getByRole('button', { name: 'Schließen', exact: true }).click();
    await expect(opener).toBeFocused();
  }
  const details = page.locator('.ah-cards');
  await expect(details).not.toHaveAttribute('open', '');
  await details.getByText('Fahrtdetails', { exact: true }).click();
  for (const label of ['Wasser', 'Verpflegung', 'Tageslicht', 'Anstiege', 'Übernachten']) {
    await expect(details.getByText(label, { exact: true }).first()).toBeVisible();
  }
  const climb = details.locator('[data-card="climbing"]');
  const ascent = climb.getByRole('heading').getByRole('button');
  await expect(ascent).toHaveAttribute('lang', 'de');
  await expect(ascent).toHaveText(/Hm bis|Höhenmeter/);
  await ascent.click();
  await expect(ascent).toHaveAttribute('aria-expanded', 'true');
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(360);
});

test('[AH-DEPARTURE-CHECKLIST] the prepared first departure opens the existing checklist offline', async ({ page }) => {
  test.skip(!['app-phone', 'app-phone-light'].includes(test.info().project.name), 'narrow phone in both themes');
  await page.setViewportSize({ width: 360, height: 640 });
  await page.addInitScript(() => localStorage.setItem('copilot:language:v1', 'de'));
  // This route starts in Central European summer time. Its departure date starts before UTC midnight.
  await page.clock.setFixedTime(new Date('2026-07-14T21:30:00Z'));
  app = await loadApp(page);
  await preparedTrip(page, 'heidelberg-strasbourg', { departureDate: '2026-07-15', places: true });
  await page.goto(`${app.origin}/#/ahead`);
  const link = page.getByRole('link', { name: 'Checkliste vor der Abfahrt', exact: true });
  await expect(page.getByRole('button', { name: 'Fahrradladen', exact: true })).toBeVisible();
  await expect(link).toHaveCount(0);

  await page.clock.setFixedTime(new Date('2026-07-14T22:30:00Z'));
  await expect.poll(() => page.evaluate(() => navigator.serviceWorker.controller !== null)).toBe(true);
  await goOffline(page);
  await page.reload({ waitUntil: 'domcontentloaded' });
  await expect(link).toBeVisible();
  await expect(page.getByRole('button', { name: 'Position aktualisieren' })).toBeVisible();
  await link.click();
  await expect(page).toHaveURL(/#\/trip$/);
  const checklist = page.getByRole('heading', { name: 'Vor der Abfahrt', exact: true });
  await expect(checklist).toBeFocused();
  await expect(page.locator('[data-prep]').getByRole('checkbox', { name: 'Beide Bremsen testen' })).toBeVisible();

  await page.goBack({ waitUntil: 'domcontentloaded' });
  await expect(link).toBeVisible();
  await page.getByRole('button', { name: 'Position von Hand setzen' }).click();
  await page.getByLabel('Streckenkilometer').fill('5');
  await page.getByRole('button', { name: 'Position übernehmen' }).click();
  await expect(link).toHaveCount(0);
  await page.reload({ waitUntil: 'domcontentloaded' });
  await expect(page.locator('[data-position-line]')).toBeVisible();
  await expect(link).toHaveCount(0);
});

test('[AH-BEFORE-READY] on the real site, Ahead’s Prepare this route saves the places and the waiting cards answer', async ({ page }) => {
  app = await loadApp(page);
  const later = new Date(Date.now() + 5 * 86_400_000).toISOString().slice(0, 10);
  await preparedTrip(page, 'heidelberg-strasbourg', { departureDate: later });
  await servePack(page, 'heidelberg-strasbourg');
  await page.goto(`${app.origin}/#/ahead`);
  const card = page.locator('[data-need-ready]');
  await expect(card.getByRole('heading', { name: 'Use En route offline' })).toBeVisible();
  await expect(card).toContainText('Save water, food, sleep stops and weather.');
  await expect(page.locator('[data-card="water"]')).toContainText('After Prepare this route');
  await card.getByRole('button', { name: 'Prepare this route' }).click();
  await page.locator('.ah-cards > summary').click();
  await expect(page.locator('[data-card="water"] .ah-toggle')).toBeVisible({ timeout: 120_000 });
  await expect(page.locator('[data-card="food"] .ah-toggle')).toBeVisible();
  // No forecast here (the weather service is unreachable in the test): the card names that step, with Try again.
  await expect(page.locator('[data-need-ready]')).toContainText('Not saved');
  await expect(page.locator('[data-need-ready]').getByRole('button', { name: 'Try again' })).toBeVisible();
});

test('[AH-POSITION-LANGUAGE] German position shows the same route kilometre, nearest town, accuracy and fix age offline', async ({ page }) => {
  test.skip(!['app-phone', 'app-phone-light'].includes(test.info().project.name), 'narrow phone in both themes');
  await page.setViewportSize({ width: 320, height: 640 });
  await page.addInitScript(() => localStorage.setItem('copilot:language:v1', 'de'));
  await page.clock.setFixedTime(new Date('2026-07-14T13:00:00Z'));
  app = await loadApp(page);
  await preparedTrip(page, 'heidelberg-strasbourg', { departureDate: '2026-07-14', places: true });
  await atPosition(page, 40.5, { accuracyM: 1200, ageMin: 40 });
  await page.goto(`${app.origin}/#/ahead`);
  await expect.poll(() => page.evaluate(() => navigator.serviceWorker.controller !== null)).toBe(true);
  await goOffline(page);
  await page.reload({ waitUntil: 'domcontentloaded' });
  const position = page.locator('[data-position-line] > span');
  await expect(position).toHaveAttribute('lang', 'de');
  await expect(position).toHaveText('km 40,5 von 164,8 · bei Test Village 1254 · ±1,2 km, ungefähr · Stand 14:20 Uhr (vor 40 Min.)');
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(320);
});

test('[AH-SHARE-LANGUAGE] German controls preserve edits and restore focus offline', async ({ page }) => {
  test.skip(!['app-phone', 'app-phone-light'].includes(test.info().project.name), 'narrow phone in both themes');
  await page.setViewportSize({ width: 320, height: 640 });
  await page.addInitScript(() => {
    localStorage.setItem('copilot:language:v1', 'de');
    Object.defineProperty(navigator, 'clipboard', {
      value: { writeText: async (text: string) => { sessionStorage.setItem('copied-only-in-test', text); } },
    });
  });
  app = await loadApp(page, { launch: true });
  await preparedTrip(page, 'heidelberg-strasbourg', { departureDate: today(), places: true });
  await atPosition(page, 40, { accuracyM: 12, ageMin: 40 });
  await page.goto(`${app.origin}/#/ahead`);
  await expect.poll(() => page.evaluate(() => navigator.serviceWorker.controller !== null)).toBe(true);
  await goOffline(page);
  await page.reload({ waitUntil: 'domcontentloaded' });
  const log = sent(page);
  const open = page.getByRole('button', { name: 'Fortschritt teilen' });
  await open.press('Enter');
  const dialog = page.getByRole('dialog', { name: 'Fortschritt teilen' });
  await expect(dialog.getByRole('heading', { name: 'Fortschritt teilen' })).toBeFocused();
  await expect(dialog.getByText(/^Deine Position ist von \d+:\d+ Uhr \(vor 40 Min\.?\)/)).toBeVisible();
  const message = dialog.getByRole('textbox', { name: 'Deine Nachricht' });
  await expect(message).toHaveValue(/^.+ Uhr: .*\bkm \d+ von \d+/);
  await expect(message).toHaveAttribute('lang', 'de');
  const map = dialog.getByRole('checkbox', { name: /Kartenlink hinzufügen/ });
  await message.fill('Ich mache hier kurz Pause.');
  await map.check();
  await expect(message).toHaveValue(/^Ich mache hier kurz Pause\.\nKarte: https:\/\/www\.openstreetmap\.org/);
  await map.uncheck();
  await expect(message).toHaveValue('Ich mache hier kurz Pause.');
  await dialog.getByRole('button', { name: 'Kopieren' }).click();
  await expect(dialog.getByRole('status')).toHaveText('Kopiert.');
  expect(await page.evaluate(() => sessionStorage.getItem('copied-only-in-test'))).toBe('Ich mache hier kurz Pause.');
  await expect(dialog.getByRole('link', { name: 'SMS' })).toHaveAttribute('href', /^sms:\?&body=Ich/);
  await message.press('Escape');
  await expect(dialog).toHaveCount(0);
  await expect(open).toBeFocused();
  await open.click();
  await dialog.getByRole('button', { name: 'Schließen' }).click();
  await expect(open).toBeFocused();
  expect(log.filter((request) => !request.includes(app!.origin) || request.startsWith('POST'))).toEqual([]);
});

test('[W-BAG-REACH] confirming bottles in En route does not answer the independent water question', async ({ page }) => {
  const bagPlan = readFileSync(new URL('../../contracts/load-summary/full.json', import.meta.url), 'utf8');
  app = await loadApp(page, { launch: true });
  await preparedTrip(page, 'heidelberg-strasbourg', { departureDate: today(), places: true });
  await page.evaluate((plan) => localStorage.setItem('loadcheck:summary:v1', plan), bagPlan);
  await atPosition(page, 40);
  await expect.poll(() => page.evaluate(() => navigator.serviceWorker.controller !== null)).toBe(true);
  await goOffline(page);
  await page.reload({ waitUntil: 'domcontentloaded' });
  await page.getByText('Ride details', { exact: true }).click();
  const water = page.locator('[data-card="water"]');
  await water.getByLabel(/Seat tube/).check();
  await water.getByRole('button', { name: 'Confirm 0.5 L' }).click();
  await expect(water.locator('[data-carry-check]')).toContainText('0.5 L reachable');
  await withStore(page);
  const amounts = () => page.evaluate(async () => {
    const inputs = (await __store.readInputs(new Date()))!;
    return [inputs.reachableL, inputs.waterLeft?.litres ?? null];
  });
  expect(await amounts()).toEqual([0.5, null]);
  await water.getByRole('button', { name: '0.25 L', exact: true }).click();
  await expect.poll(amounts).toEqual([0.5, 0.25]);
});

test('[AH-WATER-LANGUAGE] first offline German water entry saves a decimal comma and keeps the amount after reload', async ({ page }) => {
  test.skip(!['app-phone', 'app-phone-light'].includes(test.info().project.name), 'narrow phone in both themes');
  await page.setViewportSize({ width: 320, height: 640 });
  await page.addInitScript(() => { localStorage.setItem('copilot:language:v1', 'de'); });
  app = await loadApp(page, { launch: true });
  await preparedTrip(page, 'heidelberg-strasbourg', { departureDate: today(), places: true });
  await atPosition(page, 40);
  await expect.poll(() => page.evaluate(() => navigator.serviceWorker.controller !== null)).toBe(true);
  await goOffline(page);
  await page.reload({ waitUntil: 'domcontentloaded' });
  const water = page.locator('[data-card="water"]');
  const heading = water.locator('.ah-card-title button');
  await expect(water.locator('[data-water-question]')).toHaveCount(0);
  await page.getByText('Fahrtdetails', { exact: true }).click();
  await expect(heading).toHaveText('Bestätige deinen Wasservorrat für den nächsten Abschnitt');
  await expect(heading).toHaveAttribute('lang', 'de');
  await expect(water.getByRole('button', { name: '0,25 l', exact: true })).toBeVisible();
  await water.getByRole('heading', { level: 2 }).getByRole('button').click();
  const amount = water.getByRole('textbox', { name: 'Andere Menge (Liter)' });
  const save = water.getByRole('button', { name: 'Speichern', exact: true });
  await amount.fill('-1');
  await save.click();
  await expect(water.getByRole('alert')).toHaveText('Gib eine Wassermenge zwischen 0 und 20 Litern ein.');
  await amount.fill('0,65');
  await save.click();
  await expect(water.getByRole('alert')).toHaveCount(0);
  await withStore(page);
  const waterLeft = () => page.evaluate(async () => (await __store.readInputs(new Date()))?.waterLeft?.litres);
  await expect.poll(waterLeft).toBe(0.65);

  await page.reload({ waitUntil: 'domcontentloaded' });
  await page.getByText('Fahrtdetails', { exact: true }).click();
  await expect(water.getByRole('button', { name: '0,25 l', exact: true })).toBeVisible();
  await withStore(page);
  await expect.poll(waterLeft).toBe(0.65);
  await heading.click();
  await amount.fill('0');
  await save.click();
  await expect(heading).toHaveText(/^Zu wenig Wasser .* Du brauchst etwa [\d,]+ l\.$/);
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(320);
});

test('[WX-HEADLINE-DE] the offline weather heading uses the German forecast and no-forecast wording', async ({ page }) => {
  test.skip(!['app-phone', 'app-phone-light'].includes(test.info().project.name), 'narrow phone in both themes');
  await page.setViewportSize({ width: 320, height: 640 });
  await page.addInitScript(() => { localStorage.setItem('copilot:language:v1', 'de'); });
  const now = new Date('2026-10-17T11:00:00Z');
  await page.clock.setFixedTime(now);
  app = await loadApp(page, { launch: true });
  await expect.poll(() => page.evaluate(() => navigator.serviceWorker.controller !== null)).toBe(true);
  const trip = await preparedTrip(page, 'heidelberg-strasbourg', { departureDate: '2026-10-17', places: true, atMs: now.getTime() });
  await atPosition(page, 40, { accuracyM: 12 });
  await page.reload({ waitUntil: 'domcontentloaded' });
  const weather = page.locator('[data-card="weather"]').getByRole('heading', { level: 2 }).getByRole('button');
  await expect(weather).toHaveText('Wetter unbekannt. Es sind weder Vorhersage noch saisonale Daten gespeichert.');
  await expect(weather).toHaveAttribute('lang', 'de');

  await withStore(page);
  const forecast = forecastOf(trip.route, [], { fetchedAt: '2026-10-17 12:00' });
  forecast.grid = forecast.grid.map((point) => ({ ...point, ...pointAtRouteKm(trip.route, point.km) }));
  await page.evaluate(async (data) => {
    const db = await __store.openDb();
    await db.put('forecast', data, 'current');
  }, forecast);
  await goOffline(page);
  await page.reload({ waitUntil: 'domcontentloaded' });
  await expect(weather).toHaveText('Regen unwahrscheinlich für die heutige Etappe · 12 °C');
  await expect(weather).toHaveAttribute('lang', 'de');
  await weather.press('Enter');
  await expect(weather).toHaveAttribute('aria-expanded', 'true');
  await expect(page.getByRole('button', { name: 'Wetter aktualisieren' })).toBeVisible();
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(320);
});
