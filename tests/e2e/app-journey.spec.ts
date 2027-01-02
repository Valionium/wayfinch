import { readFileSync } from 'node:fs';
import { expect, test, type Page } from '@playwright/test';
import { lodging } from '../fixtures/build.ts';
import type { StoreInPage } from './fixtures/store-page.ts';
import { goOffline, loadApp, preparedTrip, removeBuilds, withStore, type LoadedApp } from './helpers.ts';

declare const __store: StoreInPage;
test.setTimeout(120_000);
let app: LoadedApp | undefined;
test.afterEach(async () => { await app?.close(); app = undefined; });
test.afterAll(() => removeBuilds());

async function open(page: Page, de = false) {
  await page.clock.setFixedTime(new Date('2026-06-11T08:00:00Z'));
  app = await loadApp(page);
  await preparedTrip(page, 'heidelberg-strasbourg', { departureDate: '2026-06-11', nights: 3 });
  await page.evaluate(async german => {
    await __store.readSettings();
    await __store.writeSettings({ nights: 3 });
    if (german) localStorage.setItem('copilot:language:v1', 'de');
    await navigator.serviceWorker.ready;
  }, de);
  await page.goto(app.origin + '/#/trip');
  await page.reload({ waitUntil: 'domcontentloaded' });
  await expect.poll(() => page.evaluate(() => !!navigator.serviceWorker.controller)).toBe(true);
  await goOffline(page);
  await withStore(page);
  const panel = page.locator('[data-calendar]');
  await panel.locator(':scope > summary').click();
  return panel;
}

test('[TRIP-CALENDAR-USE] the same offline plan in the shop, budget, navigation, comparison, battery and old planner', async ({ page }) => {
  const panel = await open(page);
  await panel.getByRole('button', { name: 'Arrive the evening before' }).click();
  const day = panel.locator('[data-travel-day="2"]');
  await day.locator('summary').click();
  await day.getByRole('button', { name: 'Stay one more night' }).click();
  await panel.getByRole('button', { name: 'Apply plan' }).click();
  await expect(panel.getByRole('button', { name: 'Undo' })).toBeVisible();
  const show = async (name: string) => {
    const section = page.locator('[data-' + name + ']');
    await section.locator(':scope > summary').click();
    return section;
  };
  const nav = await show('nav-export');
  await expect(nav.getByLabel('Export range').locator('option')).toHaveText(['Whole trip', 'Day 2', 'Day 4', 'Day 5', 'Day 6']);
  await nav.getByLabel('Export range').selectOption({ label: 'Day 4' });
  const downloaded = page.waitForEvent('download');
  await nav.getByRole('button', { name: 'Save GPX' }).click();
  expect((await downloaded).suggestedFilename()).toBe('Wayfinch-4.gpx');
  expect(readFileSync(await (await downloaded).path(), 'utf8')).toContain('<name>Day 4 · ');
  const budget = await show('trip-budget');
  await expect(budget.locator('.cost-length')).toHaveText('6 travel days · 5 nights');
  const menu = await show('meals');
  await menu.locator('[data-menu] summary').click();
  await expect(menu.locator('[data-menu] .food-stop')).toHaveCount(6);
  await expect(menu.locator('[data-menu] .food-stop').nth(2)).toContainText('No ride planned');
  const compare = await show('variants');
  await expect(compare.locator('table')).toContainText('Travel days');
  await compare.getByRole('button', { name: 'Compare all stages' }).click();
  await expect(compare.locator('table')).toContainText('No ride planned');
  const battery = await show('battery');
  await battery.locator('[name=wh]').fill('500');
  await battery.locator('[data-battery-profile] summary').click();
  const rows = battery.locator('.eb-row').filter({ hasText: /Day \d/ });
  await expect(rows).toHaveCount(4);
  await expect(rows.nth(1)).toContainText('Day 4');
  await page.locator('[data-step=bags] .trip-step-open, [data-step=bags] .trip-step-change').first().click();
  await page.locator('[data-planner-options] > summary').click();
  await page.locator('[data-handoff] button').first().click();
  await expect(page.locator('[data-handoff] [role=alert]').first()).toContainText('packing list');
  expect(await page.evaluate(() => localStorage.getItem('copilot:handoff:v1'))).toBeNull();
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(page.viewportSize()!.width);
});

test('[FB-PAGE] report a mapped night offline, retry explicitly and send only its reference and relevant host', async ({ page }) => {
  const panel = await open(page);
  const sent: unknown[] = [];
  await page.context().route('https://formspree.io/**', async route => {
    if (route.request().method() === 'POST') sent.push(route.request().postDataJSON());
    await route.fulfill({ status: sent.length === 1 ? 503 : 200, json: { ok: true } });
  });
  await page.evaluate(async () => {
    const trip = (await __store.readTrip())!;
    const night = { placeId: 'w123456', name: 'Private booking', note: 'Private note',
      contact: { website: 'https://guest.example/reserve?secret=42' }, status: 'booked' as const, by: 'rider' as const };
    await __store.saveTrip({ ...trip, journey: { id: 'travel', days: trip.route.stages.map((s, i) => ({
      id: 'stage-' + s.day, ride: true, ...(i ? {} : { night }),
    })) } });
  });
  await page.reload();
  await panel.locator(':scope > summary').click();
  const first = panel.locator('[data-travel-day="1"]');
  await first.locator('summary').click();
  await first.locator('[data-night]').click();
  const report = first.getByRole('button', { name: /Report place/ });
  await expect(report).toBeVisible({ timeout: 5000 });
  await report.click();
  const dialog = page.getByRole('dialog', { name: 'Report place' });
  await expect(dialog).toContainText('w123456');
  await dialog.getByLabel(/Wrong or unsafe website/).check();
  await expect(dialog).toContainText('guest.example');
  const send = dialog.getByRole('button', { name: 'Send report' });
  // Chromium CDP can expose onLine=true after a reload even in a disconnected
  // context. Mock the signal independently of the intercepted POSTs.
  await page.evaluate(() => Object.defineProperty(navigator, 'onLine', { configurable: true, value: false }));
  await send.click();
  await expect(dialog.getByRole('status')).toContainText('offline');
  expect(sent).toEqual([]);
  await page.context().setOffline(false);
  await page.evaluate(() => Object.defineProperty(navigator, 'onLine', { configurable: true, value: true }));
  await send.click();
  await expect(dialog.getByRole('status')).toContainText('try again');
  await send.click();
  await expect(dialog.getByRole('status')).toContainText('Thank you');
  await dialog.getByRole('button', { name: 'Close' }).click();
  await expect(report).toBeFocused();
  await report.click();
  await expect(send).toBeDisabled();
  await dialog.getByLabel('Permanently closed').check();
  await send.click();
  await expect(dialog.getByRole('status')).toContainText('Thank you');
  const body = { _subject: 'Wayfinch — place report', kind: 'place', place: 'w123456' };
  expect(sent).toEqual([{ ...body, issue: 'website', host: 'guest.example' },
    { ...body, issue: 'website', host: 'guest.example' }, { ...body, issue: 'closed' }]);
});

test('[TRIP-NIGHT] an old booking for a closed place stays readable offline, with a warning and no link', async ({ page }) => {
  const panel = await open(page);
  await page.evaluate(async () => {
    const trip = (await __store.readTrip())!;
    const night = { placeId: 'w111600409', name: 'Abbey Guest House', note: 'Keep my note',
      contact: { website: 'http://www.abbeyguest.uk/' }, status: 'booked' as const, by: 'rider' as const };
    await __store.saveTrip({ ...trip, journey: { id: 'travel', days: trip.route.stages.map((s, i) => ({
      id: 'stage-' + s.day, ride: true, ...(i ? {} : { night }),
    })) } });
  });
  await page.reload();
  await expect(page.getByText(/Reported closed/)).toHaveCount(1);
  await panel.locator(':scope > summary').click();
  const first = panel.locator('[data-travel-day="1"]');
  await first.locator('summary').click();
  await first.locator('[data-night]').click();
  await expect(first.getByLabel('Note (optional)')).toHaveValue('Keep my note');
  await expect(page.locator('a[href*="abbeyguest"]')).toHaveCount(0);
});

test('[TRIP-NIGHT] choose a saved place offline, preview both stages and keep the booking without the map data', async ({ page }) => {
  const panel = await open(page);
  const km = await page.evaluate(async place => {
    // Start from fixed calendar boundaries. Without a saved calendar Trip would
    // automatically choose the only available bed as its stage end on load.
    const trip = (await __store.readTrip())!;
    await __store.saveTrip({ ...trip, journey: { id: 'travel', days: trip.route.stages.map(s => ({ id: 'stage-' + s.day, ride: true })) } });
    const end = trip.route.stages[0]!.endKm + 1;
    const db = await __store.openDb();
    const tx = db.transaction(['matches', 'places'], 'readwrite');
    tx.objectStore('places').put({ ...place, name: 'River Inn', country: 'DE',
      contact: { phones: ['030 12345678'], website: 'https://inn.example/' } });
    tx.objectStore('matches').add({ km: end, placeId: place.id, offRouteM: 80 });
    await tx.done;
    return end;
  }, lodging().atKm(40));
  const reload = async () => {
    await page.reload();
    await withStore(page);
    await panel.locator(':scope > summary').click();
    await first.locator('summary').click();
    await first.locator('[data-night]').click();
  };
  const first = panel.locator('[data-travel-day="1"]');
  const second = panel.locator('[data-travel-day="2"]');
  await reload();
  const choice = first.locator('[data-bed]').filter({ hasText: 'River Inn' }).first();
  await expect(choice).toContainText('+1 km');
  await choice.getByRole('button', { name: 'Stay here' }).click();
  await expect(first.getByLabel('Place name')).toHaveValue('River Inn');
  await expect(first.locator('summary')).not.toContainText('→');
  await expect(choice.getByRole('button', { name: 'End stage here' })).toBeVisible();
  await choice.getByRole('button', { name: 'End stage here' }).click();
  for (const day of [first, second]) await expect(day.locator('summary')).toContainText('→');
  await first.getByLabel('Note (optional)').fill('Side door');
  await first.getByLabel('Booked').check();
  await first.getByRole('button', { name: 'Stay one more night' }).click();
  await expect(second.locator('summary')).toContainText('River Inn · Suggested');
  await panel.getByRole('button', { name: 'Apply plan' }).click();
  await expect(panel.getByRole('button', { name: 'Undo' })).toBeVisible();
  const saved = await page.evaluate(async () => {
    const db = await __store.openDb();
    const tx = db.transaction(['matches', 'places'], 'readwrite');
    tx.objectStore('places').clear();
    tx.objectStore('matches').clear();
    await tx.done;
    return (await __store.readTrip())!;
  });
  expect(saved.route.stages[0]!.endKm).toBeCloseTo(km, 5);
  expect(saved.journey?.days?.[1]!.night).not.toHaveProperty('note');
  expect(saved.journey?.days?.[1]!.night?.status).toBe('suggested');
  await reload();
  await expect(first.locator('summary')).toContainText('River Inn · Booked');
  await expect(first.getByLabel('Note (optional)')).toHaveValue('Side door');
  await expect(first.getByRole('link', { name: /Website/ })).toHaveAttribute('href', 'https://inn.example/');
  const prompt = page.waitForEvent('dialog');
  const visit = first.getByRole('link', { name: /Website/ }).click();
  const check = await prompt;
  const message = check.message();
  await check.dismiss();
  await visit;
  expect(message).toContain('inn.example');
  expect(message).toMatch(/unverified/i);
  expect(page.context().pages()).toHaveLength(1);
  const dial = first.locator('a[href^="tel:"]');
  await expect(dial).toHaveCount(0);
  await first.locator('[data-call]').click();
  await expect(first.getByRole('alertdialog')).toContainText('River Inn');
  await expect(dial).toHaveAttribute('href', 'tel:+493012345678');
  await first.getByRole('button', { name: 'Cancel' }).click();
  await expect(dial).toHaveCount(0);
  await panel.getByLabel('Trip start').fill('2026-06-13');
  await expect(panel.getByRole('button', { name: 'Apply plan' })).toBeDisabled();
  await panel.getByLabel('I will check the affected nights').check();
  await panel.getByRole('button', { name: 'Apply plan' }).click();
  await expect(panel.getByRole('button', { name: 'Undo' })).toBeVisible();
  await reload();
  await expect(first).toContainText('Original booking · 11 Jun 2026');
  await expect(first.getByLabel('Booked')).not.toBeChecked();
  await expect(first.locator('[data-call]')).toBeVisible();
  const share = page.locator('[data-day-plan]');
  await share.locator(':scope > summary').click();
  const preview = share.locator('[data-day-preview]');
  await expect(preview).toBeVisible();
  await expect(preview).not.toContainText('River Inn');
  await share.getByLabel('Include my chosen accommodation').check();
  await expect(preview).toContainText('River Inn');
  for (const privateText of ['Side door', '+493012345678', 'inn.example']) await expect(preview).not.toContainText(privateText);
});

test('[TRIP-NIGHT] German mobile manual stays change packing and survive a reload', async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 740 });
  const panel = await open(page, true);
  await expect(panel.locator('[data-preview]')).toContainText('Zelt');
  for (const day of (await panel.locator('[data-travel-day]').all()).slice(0, 3)) {
    await day.locator('summary').click();
    const stay = day.getByRole('combobox', { name: 'Übernachtung', exact: true });
    await expect(stay).toBeVisible();
    await stay.selectOption('private');
  }
  await expect(panel.locator('[data-preview]')).toContainText('Keine Campingausrüstung nötig');
  const day = panel.locator('[data-travel-day="1"]');
  await day.getByRole('button', { name: 'Übernachtungsort' }).click();
  await day.getByLabel('Name des Ortes').fill('Bei Freunden');
  await day.getByLabel('Notiz (optional)').fill('Hauseingang im Hof');
  await panel.getByRole('button', { name: 'Plan übernehmen' }).click();
  await expect(panel.getByRole('button', { name: 'Rückgängig' })).toBeVisible();
  await page.reload();
  await panel.locator(':scope > summary').click();
  await expect(day.locator('summary')).toContainText('Bei Freunden');
  await day.locator('summary').click();
  await day.locator('[data-night]').click();
  await expect(day.getByLabel('Notiz (optional)')).toHaveValue('Hauseingang im Hof');
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(320);
});
