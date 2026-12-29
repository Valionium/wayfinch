import { expect, test, type Page } from '@playwright/test';
import type { StoreInPage } from './fixtures/store-page.ts';
import { goOffline, loadApp, preparedTrip, removeBuilds, withStore, type LoadedApp } from './helpers.ts';

declare const __store: StoreInPage;
let app: LoadedApp | undefined;
test.afterEach(async () => { await app?.close(); app = undefined; });
test.afterAll(() => removeBuilds());
test.setTimeout(120000);

async function start(page: Page, de = false) {
  app = await loadApp(page, { launch: true, path: '/#/trip' });
  await preparedTrip(page, 'heidelberg-strasbourg', { nights: 3, departureDate: '2027-07-14' });
  await page.evaluate(async german => {
    await navigator.serviceWorker.ready;
    if (german) localStorage.setItem('copilot:language:v1', 'de');
  }, de);
  await page.reload();
  await expect.poll(() => page.evaluate(() => !!navigator.serviceWorker.controller)).toBe(true);
  await goOffline(page);
  await expect(page.locator('.trip-steps-list > li')).toHaveCount(5);
}

test('[TRIP-GUIDE] voluntary steps resume offline with the last deliberate choice, a separate bike check and direct tools', async ({ page }) => {
  await start(page);
  const step = (id: string) => page.locator('[data-step=' + id + ']');
  await step('getready').getByRole('button', { name: 'Later', exact: true }).click();
  await expect(step('bags')).toHaveAttribute('data-open', 'true');
  await step('bike').locator('h2 button').click();
  await expect(step('bike').locator('a[href="#/tools/care"]')).toBeVisible();
  await page.reload();
  await expect(step('bike')).toHaveAttribute('data-open', 'true');
  await expect(step('getready').locator('[data-mark=later]')).toBeVisible();
  await expect(step('bike').locator('a[href="#/tools/tyre"]')).toBeVisible();
  await step('bike').getByRole('button', { name: 'Continue to departure', exact: true }).click();
  await expect(step('go').locator('[data-inspection] input')).toHaveCount(5);
  await expect(step('go').locator('[data-inspection] input:checked')).toHaveCount(0);
  await expect(step('go').locator('[data-actual-pack]')).toBeVisible();
  await page.evaluate(() => localStorage.setItem('loadcheck:bikeProfile', JSON.stringify({ id: 'other', name: 'Other bike' })));
  await page.reload();
  await expect(step('bike').locator('[data-mark=review]')).toBeVisible();
  await expect(step('go').locator('a[href="#/ahead"]')).toBeVisible();
});

test('[TRIP-LEAVE] partial counts survive a restart and agree in both views without checking the bike automatically', async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 680 });
  await start(page, true);
  await page.locator('[data-step=go] h2 button').click();
  const pack = page.locator('[data-actual-pack]');
  await expect(pack).toBeVisible();
  const socks = page.locator('[data-load-item=socks]');
  const reveal = async () => {
    const group = pack.locator('details').filter({ has: socks });
    if (await group.getAttribute('open') === null) await group.locator('summary').click();
  };
  await reveal();
  await expect(socks.locator('input')).not.toBeChecked();
  await socks.getByRole('button', { name: /^\+/ }).click();
  await expect(socks).toContainText('1 /');
  await socks.getByRole('button', { name: 'Als fehlend markieren' }).click();
  await expect(pack).toContainText('Fehlt · Ersatzsocken');
  await pack.getByRole('button', { name: 'Nach Kategorie' }).click();
  await reveal();
  await expect(socks).toContainText('1 /');
  await page.reload();
  await expect(pack).toBeVisible();
  await reveal();
  await expect(socks).toContainText('1 /');
  await expect(pack).toContainText('Fehlt · Ersatzsocken');
  await socks.locator('input').check();
  await expect(pack).not.toContainText('Fehlt · Ersatzsocken');
  await expect(page.locator('[data-inspection] input:checked')).toHaveCount(0);
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1)).toBe(true);
});

test('[TRIP-COPY] two isolated browsers copy one trip offline, cancel, deduplicate and return an edited version', async ({ browser, page }) => {
  await start(page);
  const target = await browser.newContext({ viewport: { width: 360, height: 740 } });
  const panel = (p: Page) => p.locator('[data-private-trip]');
  const reveal = async (p: Page) => {
    if (await panel(p).getAttribute('open') === null) await panel(p).locator(':scope > summary').click();
    await expect(p.locator('[data-transfer]')).toBeVisible();
  };
  const send = async (p: Page) => {
    await reveal(p);
    await panel(p).getByRole('button', { name: 'Preview file' }).click();
    const download = p.waitForEvent('download');
    await panel(p).getByRole('button', { name: 'Save file' }).click();
    return (await download).path();
  };
  const receive = async (p: Page, path: string) => {
    await reveal(p);
    await panel(p).locator('input[type=file]').setInputFiles(path);
    await expect(panel(p).locator('[data-copy-preview]')).toBeVisible();
  };
  try {
    const phone = await target.newPage();
    await phone.goto(app!.origin + '/#/trip');
    await preparedTrip(phone, 'heidelberg-strasbourg', { nights: 0, departureDate: '2027-08-03' });
    await phone.evaluate(async () => { await navigator.serviceWorker.ready; localStorage.setItem('loadcheck:draft', '{"local":1}'); });
    await phone.reload();
    await goOffline(phone);
    const date = phone.locator('[data-trip-line]');
    const before = await date.innerText();
    const path = await send(page);
    await receive(phone, path);
    await panel(phone).getByRole('button', { name: 'Cancel' }).click();
    expect(await date.innerText()).toBe(before);
    await receive(phone, path);
    await panel(phone).getByRole('button', { name: 'Add as a copy' }).click();
    await expect(panel(phone)).toContainText('Copy saved');
    expect(await date.innerText()).toBe(before);
    await receive(phone, path);
    await expect(panel(phone)).toContainText('Already saved');
    await panel(phone).getByRole('button', { name: 'Cancel' }).click();
    await phone.getByRole('button', { name: 'Saved trips', exact: true }).click();
    await expect(phone.locator('.tour-entry')).toHaveCount(1);
    await phone.locator('.tour-entry').click();
    await phone.getByRole('button', { name: 'Open trip' }).click();
    await expect(phone.locator('[data-library]')).toContainText('Trip opened.');
    expect(await phone.evaluate(() => localStorage.getItem('loadcheck:draft'))).toBe('{"local":1}');
    await phone.locator('[data-step=go] h2 button').click();
    await expect(phone.locator('.departure')).toContainText('Places · Check');
    const group = phone.locator('[data-load-group]').filter({ has: phone.locator('[data-load-item=socks]') });
    await group.locator('summary').click();
    await group.getByRole('button', { name: /^\+ Spare socks/ }).click();
    await expect(group.locator('[data-load-item=socks]')).toContainText('1 /');
    const reply = await send(phone);
    await panel(page).getByRole('button', { name: 'Cancel' }).click();
    await receive(page, reply);
    await expect(panel(page)).toContainText('Keep both versions');
    await panel(page).getByRole('button', { name: 'Add as a copy' }).click();
    await expect(panel(page)).toContainText('Copy saved');
    await page.getByRole('button', { name: 'Saved trips', exact: true }).click();
    await expect(page.locator('.tour-entry')).toHaveCount(1);
  } finally { await target.close(); }
});

test('[TRIP-LEAVE] expected service before arrival, actual inspection and luggage survive offline use independently', async ({ page }) => {
  await start(page);
  await withStore(page);
  await page.evaluate(async () => {
    localStorage.setItem('loadcheck:bikeProfile', JSON.stringify({ id: 'test-bike', name: 'Touring', drive: 'belt' }));
    const db = await __store.openDb();
    await db.put('meta', [{ bike: 'test-bike', km: 100, tasks: [
      { name: 'Wheel tuning', km: 100, everyKm: 50, date: '2026-03-05', everyDays: null },
      { name: 'Later task', km: 100, everyKm: 10000, date: '2026-03-05', everyDays: null },
    ] }], 'service:v1');
  });
  await page.reload();
  await page.locator('[data-step=bike] h2 button').click();
  const panel = page.locator('[data-inspection]');
  await expect(panel).toContainText('Wheel tuning');
  await expect(panel).not.toContainText('Later task');
  await expect(panel).toContainText('Belt');
  await page.locator('[data-step=go] h2 button').click();
  await panel.getByLabel('Brakes').check();
  await page.reload();
  await expect(panel.getByLabel('Brakes')).toBeChecked();
  await page.evaluate(() => localStorage.setItem('loadcheck:bikeProfile', JSON.stringify({ id: 'second', name: 'Road' })));
  await page.reload();
  await expect(panel.getByLabel('Brakes')).not.toBeChecked();
  await expect(panel).not.toContainText('Wheel tuning');
});

test('[TRIP-LEAVE] a failed packing write is visible and the item stays unchecked on disk', async ({ page }) => {
  await start(page);
  await page.locator('[data-step=go] h2 button').click();
  const row = page.locator('[data-load-item=socks]');
  const group = page.locator('[data-load-group]').filter({ has: row });
  await group.locator('summary').click();
  await page.evaluate(() => {
    const put = IDBObjectStore.prototype.put;
    IDBObjectStore.prototype.put = function (value, key) {
      if (key === 'route:pack-list') throw new DOMException('Full', 'QuotaExceededError');
      return key === undefined ? put.call(this, value) : put.call(this, value, key);
    };
  });
  await row.locator('input').click();
  await expect(page.locator('.departure [role=alert]')).toBeVisible();
  await page.reload();
  await group.locator('summary').click();
  await expect(row.locator('input')).not.toBeChecked();
});
