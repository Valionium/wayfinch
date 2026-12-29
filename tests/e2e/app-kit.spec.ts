import { test, expect, type Page } from '@playwright/test';
import { loadApp, goOffline, preparedTrip, removeBuilds, withStore, type LoadedApp } from './helpers.ts';

import type { StoreInPage } from './fixtures/store-page.ts';
declare const __store: StoreInPage;

let app: LoadedApp | undefined;
test.afterEach(async () => { await app?.close(); app = undefined; });
test.afterAll(() => removeBuilds());
test.setTimeout(90_000);

const original = (page: Page) => page.evaluate(() => localStorage.getItem('loadcheck:draft'));
const copies = (page: Page) => page.evaluate(() => Object.keys(localStorage).filter(k => /^loadcheck:kit-copy:[a-f0-9]{64}$/.test(k)));

async function preview(page: Page, nights: number, de = false, calendar = false) {
  app = await loadApp(page, { launch: true, path: '/#/trip' });
  await preparedTrip(page, 'heidelberg-strasbourg', { nights, departureDate: '2026-07-12' });
  if (calendar) await page.evaluate(async () => {
    const trip = (await __store.readTrip())!;
    await __store.saveTrip({ ...trip, journey: { id: 'rail', days: [
      { id: 'a', ride: false, night: { kind: 'private', name: 'Friend', note: 'Reservation XYZ' } },
      { id: 'b', ride: true, night: { kind: 'camping' } }, { id: 'c', ride: true },
    ] } });
    const db = await __store.openDb();
    await db.put('meta', {
      meet: 'Private meeting point',
      riders: ['Kim', 'Chris'].map(name => ({ name, bike: '', speed: 20, ml: 0, grams: 0, paid: 0 })),
      items: [{ name: 'Tent', by: 1, ml: 4400, grams: 2100, packed: false }],
    }, 'route:group');
  });
  await page.evaluate(async german => {
    await navigator.serviceWorker.ready;
    if (german) localStorage.setItem('copilot:language:v1', 'de');
    localStorage.setItem('loadcheck:draft', JSON.stringify({
      trip: { nights: 5, sleep: 'camp' }, bags: [{ uid: 3, pos: 'seat', L: 10 }], kit: {},
      custom: { phone: { L: 0.1, kg: 0.17 } }, packed: { phone: true }, pendingSaveNote: 'Private note',
      updatedAt: '2026-01-01T04:00:00Z',
    }));
  }, de);
  await page.reload();
  await expect.poll(() => page.evaluate(() => !!navigator.serviceWorker.controller)).toBe(true);
  await goOffline(page);
  const bags = page.locator('[data-step=bags]');
  const before = await original(page);
  const requests: string[] = [];
  page.on('request', r => { if (/weather|forecast|open-meteo/.test(r.url())) requests.push(r.url()); });
  await bags.locator('h2 button').click();
  await expect(bags.locator('[data-kit-start]')).toHaveCount(0);
  const card = bags.locator('[data-kit-preview]');
  await expect(card).toBeVisible();
  await expect(bags.locator('[data-planner-options] > summary')).toBeVisible();
  await expect(bags.locator('[data-handoff] button').first()).toBeHidden();
  await expect(bags.locator('a[href="/tools/bags/#ride"]')).toBeHidden();
  await expect(card.locator('svg').first()).toBeVisible();
  await expect(card.locator('strong')).toContainText(de ? '1 Tasche' : '1 bag');
  await expect(card).toContainText(de ? 'Satteltasche' : 'Seat pack');
  expect(await original(page)).toBe(before);
  expect(await copies(page)).toEqual([]);
  expect(await page.evaluate(() => localStorage.getItem('copilot:handoff:v2'))).toBeNull();
  expect(await card.evaluate(node => node.scrollWidth <= node.clientWidth + 1)).toBe(true);
  expect(requests).toEqual([]);
  return { before, card, requests };
}

for (const nights of [0, 2]) test(`[TRIP-KIT] ${nights} nights, offline preview opens the same Kit in one tap and keeps the original`, async ({ page }) => {
  const errors: string[] = [];
  page.on('pageerror', e => errors.push(e.message));
  const { before, card, requests } = await preview(page, nights, nights === 2);
  const edit = card.getByRole('button', { name: nights ? 'Taschen & Ausrüstung' : 'Bag details & kit' });
  const volume = await card.locator('.kit-meter + div').textContent();
  await edit.click();
  await expect(page.locator('#s3')).toBeVisible();
  await expect(page.locator('#handoffUndo')).toBeVisible();
  expect(await original(page)).toBe(before);
  const [key] = await copies(page);
  expect(key).toBeTruthy();
  const data = await page.evaluate(`({step:S.step,nights:S.nights,phone:S.custom.phone.kg,litres:kitL(),cap:currentPlan().summary.mountedL})`) as Record<string, number>;
  expect(data).toMatchObject({ step: 3, nights, phone: 0.17, cap: 8.8 });
  expect(volume?.replaceAll(',', '.')).toContain(data.litres + ' l');
  expect(requests).toEqual([]);
  await page.evaluate('S.packed.phone=true;flushDraft()');
  await page.locator('#backToWayfinch').click();
  await expect(card).toBeVisible();
  await expect(edit).toBeFocused();
  await expect(edit).toBeInViewport();
  await expect(page.locator('[data-step=bags]')).toHaveAttribute('data-state', 'done');
  await edit.click();
  await expect(page.locator('#s3')).toBeVisible();
  expect(await page.evaluate('S.packed.phone')).toBe(true);
  expect(await copies(page)).toEqual([key]);
  expect(await original(page)).toBe(before);
  expect(errors).toEqual([]);
});

test('[TRIP-KIT] slow handoff skips the empty Ride screen and draws the route only on visiting Ride', async ({ page }) => {
  const { card, before, requests } = await preview(page, 2);
  await page.addInitScript(() => {
    if (!location.hash.includes('&kit=2')) return;
    const databases = indexedDB.databases.bind(indexedDB);
    const release = new Promise<void>(ready => window.addEventListener('continue-kit', () => ready(), { once: true }));
    indexedDB.databases = async () => {
      await release;
      return databases();
    };
  });
  await card.getByRole('button', { name: 'Bag details & kit' }).click();
  await expect(page.locator('#kitOpening')).toBeVisible();
  await expect(page.locator('#s1')).toBeHidden();
  await expect(page.locator('#s3')).toBeHidden();
  await page.evaluate(() => window.dispatchEvent(new Event('continue-kit')));
  await expect(page.locator('#s3')).toBeVisible();
  await expect(page.locator('#kitOpening')).toBeHidden();
  await expect(page.locator('#routePlan')).toBeEmpty();
  await page.locator('#crumbs [data-to="1"]').click();
  await expect(page.locator('#s1')).toBeVisible();
  await expect(page.locator('#routePlan')).toContainText('km');
  await expect(page.locator('#nights')).toHaveValue('2');
  expect(await original(page)).toBe(before);
  expect(requests).toEqual([]);
});

test('[TRIP-KIT] Undo removes only the untouched new copy', async ({ page }) => {
  const { before, card } = await preview(page, 0);
  await card.getByRole('button', { name: 'Bag details & kit' }).click();
  await page.locator('#handoffUndo').click();
  await expect(card).toBeVisible();
  expect(await original(page)).toBe(before);
  expect(await copies(page)).toEqual([]);
});

test('[TRIP-LEAVE] inherit an explicit Kit check from this trip and let the rider clear it offline', async ({ page }) => {
  const { card } = await preview(page, 2);
  await card.getByRole('button', { name: 'Bag details & kit' }).click();
  await expect(page.locator('#s3')).toBeVisible();
  await page.evaluate('S.packed.phone=true;flushDraft()');
  await page.locator('#backToWayfinch').click();
  await expect(card).toBeVisible();
  await page.locator('[data-step=go] h2 button').click();
  const row = page.locator('[data-load-item=phone]');
  const group = page.locator('[data-load-group]').filter({ has: row });
  await group.locator('summary').click();
  await expect(row.locator('input')).toBeChecked();
  await row.locator('input').uncheck();
  await expect(row.locator('input')).toBeEnabled();
  await page.reload();
  await expect(page.locator('[data-step=go]')).toHaveAttribute('data-open', 'true');
  await group.locator('summary').click();
  await expect(row.locator('input')).not.toBeChecked();
});

test('[TRIP-KIT] a failed summary write leaves the original intact and no orphan copy', async ({ page }) => {
  const { before, card } = await preview(page, 2);
  await page.addInitScript(() => {
    const set = Storage.prototype.setItem;
    Storage.prototype.setItem = function (k, v) {
      if (k.startsWith('loadcheck:trip-kit:')) throw new DOMException('Full', 'QuotaExceededError');
      set.call(this, k, v);
    };
  });
  await card.getByRole('button', { name: 'Bag details & kit' }).click();
  await expect(page.locator('#handoffText')).toContainText('Could not open');
  expect(await original(page)).toBe(before);
  expect(await copies(page)).toEqual([]);
});

test('[TRIP-KIT] a change in another tab during the handoff cannot be overwritten', async ({ page }) => {
  const { card } = await preview(page, 0);
  await page.addInitScript(() => {
    if (location.hash.includes('&kit=2')) localStorage.setItem('loadcheck:draft', '{"newer":true}');
  });
  await card.getByRole('button', { name: 'Bag details & kit' }).click();
  await expect(page.locator('#handoffText')).toContainText('Could not open');
  expect(await original(page)).toBe('{"newer":true}');
  expect(await copies(page)).toEqual([]);
});

test('[TRIP-KIT] a rest day, a shared tent and two riding stages transfer offline without booking notes', async ({ page }) => {
  const { before, card } = await preview(page, 1, false, true);
  const who = card.getByRole('combobox');
  await who.selectOption('0');
  await expect(card).toHaveAttribute('aria-busy', 'false');
  const volume = () => card.locator('.kit-meter + div').evaluate(el => Number(el.textContent!.split(' · ')[1]!.split(' ')[0]));
  const without = await volume();
  await who.selectOption('1');
  await expect(card).toHaveAttribute('aria-busy', 'false');
  expect(await volume() - without).toBeCloseTo(4.4);
  await card.getByRole('button', { name: 'Bag details & kit' }).click();
  await expect(page.locator('#s3')).toBeVisible();
  expect(await page.evaluate('({nights:S.nights,calendar:S.kitLink.calendar.days.map(d=>d.ride),stops:S.gpx.copilotStops.length,kg:S.custom.tent.kg})'))
    .toEqual({ nights: 2, calendar: [false, true, true], stops: 1, kg: 2.1 });
  const [key] = await copies(page);
  expect(await page.evaluate(k => localStorage.getItem(k), key!)).not.toMatch(/Reservation XYZ|Private note|Private meeting point/);
  await page.evaluate('S.packed.phone=true;flushDraft()');
  await page.locator('#handoffUndo').click();
  await expect(page.locator('#handoffText')).toContainText('kept');
  expect(await copies(page)).toEqual([key]);
  expect(await original(page)).toBe(before);
});

test('[TRIP-KIT] no prior plan or bike required, browser Back restores the card on a narrow phone', async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 640 });
  app = await loadApp(page, { launch: true, path: '/#/trip' });
  await preparedTrip(page, 'heidelberg-strasbourg', { nights: 0 });
  await page.reload();
  const bags = page.locator('[data-step=bags]');
  await bags.locator('h2 button').click();
  await expect(bags.locator('[data-kit-start]')).toHaveCount(0);
  const card = bags.locator('[data-kit-preview]');
  await expect(card).toContainText('Example bike');
  await expect(card).toContainText('Suggested for this trip');
  await expect(card.locator('li').first()).toBeVisible();
  await expect(bags.locator('[data-planner-options]')).not.toHaveAttribute('open', '');
  expect(await original(page)).toBeNull();
  expect(await copies(page)).toEqual([]);
  const count = await card.locator(':scope > ul > li').count();
  expect(count).toBeGreaterThan(0);
  await expect(card.locator('strong')).toHaveText('Suggested for this trip · ' + count + (count === 1 ? ' bag' : ' bags'));
  expect(await card.evaluate(node => node.scrollWidth <= node.clientWidth + 1)).toBe(true);
  await card.getByRole('button', { name: 'Bag details & kit' }).click();
  await expect(page.locator('#s3')).toBeVisible();
  await page.goBack();
  await expect(card).toBeVisible();
  expect(await original(page)).toBeNull();
});

test('[TRIP-KIT] a German overflow names individual items and a saved bike stays private', async ({ page }) => {
  const { card } = await preview(page, 2, true);
  await expect(card.locator('.kit-gap')).toContainText('Isolationsjacke');
  await expect(card.locator('.kit-gap')).toContainText('Feuchttücher und Handgel');
  await expect(card).not.toContainText('Insulated jacket');
  await page.evaluate(() => {
    localStorage.setItem('loadcheck:bikeProfile', JSON.stringify({ id: 'my-bike', name: 'Tourenrad', notes: 'Private bike note' }));
    window.dispatchEvent(new StorageEvent('storage', { key: 'loadcheck:bikeProfile' }));
  });
  await expect(card.locator('figcaption')).toHaveText('Tourenrad');
  const volume = (await card.locator('.kit-meter + div').innerText()).split(' · ').map(s => parseFloat(s.replace(',', '.')));
  const spare = parseFloat((await card.locator(':scope > b').innerText()).replace(',', '.'));
  expect(spare).toBeCloseTo(volume[0]! - volume[1]!, 2);
  await card.getByRole('button', { name: 'Taschen & Ausrüstung' }).click();
  await expect(page.locator('#s3')).toBeVisible();
  expect(await page.evaluate('S.bikeProfile.name')).toEqual('Tourenrad');
  const [key] = await copies(page);
  expect(await page.evaluate(k => localStorage.getItem(k), key!)).not.toContain('Private bike note');
});

test('[TRIP-KIT] two journeys of equal length on the very same route have independent copies', async ({ page }) => {
  const { card } = await preview(page, 2);
  const edit = card.getByRole('button', { name: 'Bag details & kit' });
  await edit.click();
  await expect(page.locator('#s3')).toBeVisible();
  const [first] = await copies(page);
  const prior = await page.evaluate(key => localStorage.getItem(key), first!);
  await page.locator('#backToWayfinch').click();
  await expect(card).toBeVisible();
  await withStore(page);
  await page.evaluate(async () => {
    const trip = (await __store.readTrip())!;
    await __store.saveTrip({ ...trip, journey: { id: 'second' } });
  });
  await page.reload();
  await expect(card).toBeVisible();
  await expect(page.locator('[data-step=bags]')).not.toHaveAttribute('data-state', 'done');
  await edit.click();
  await expect(page.locator('#s3')).toBeVisible();
  expect(await copies(page)).toHaveLength(2);
  expect(await page.evaluate(key => localStorage.getItem(key), first!)).toBe(prior);
});

test('[TRIP-KIT] a future handoff version never falls back to the older route import', async ({ page }) => {
  const { before, card } = await preview(page, 0);
  await page.addInitScript(() => {
    if (location.hash.includes('&kit=2')) history.replaceState(null, '', location.hash.replace('&kit=2', '&kit=3'));
  });
  await card.getByRole('button', { name: 'Bag details & kit' }).click();
  await expect(page.locator('#handoffText')).toContainText('Could not open');
  expect(await original(page)).toBe(before);
  expect(await copies(page)).toEqual([]);
});
