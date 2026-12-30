// The bike line at the top of Tools in a real browser (sub-project 11, group 2): a long bike name never widens the page, and the select is
// a real touch target, at 320 and 360 px, in both themes (the projects give the theme).
import { readFileSync } from 'node:fs';
import { expect, test } from '@playwright/test';
import { goOffline, loadApp, removeBuilds } from './helpers.ts';
import type { LoadedApp } from './helpers.ts';

let app: LoadedApp | undefined;
test.afterEach(async () => { await app?.close(); app = undefined; });
test.afterAll(() => removeBuilds());

const LONG = 'My very long touring bicycle with the Rohloff hub and the dynamo lights and a name that goes on and on and on';
const mk = (id: string, name: string) => ({ id, name, look: { colour: null, bars: 'drop', ebike: null }, tyres: 'tubeless', frontTyre: '40-622', rearTyre: '40-622', pressure: { wheel: '700c', rim: 'hooked', rimMm: 23 } });
const BIKES = [mk('bike_a', LONG), mk('bike_b', 'Gravel'), mk('bike_c', 'Commuter')];

for (const width of [320, 360]) {
  test(`[TB-LINE-FIT] ${width} px: a 100-character bike name leaves no sideways scroll, and the Bike select is at least 44 px tall and inside the screen`, async ({ page }) => {
    await page.setViewportSize({ width, height: 640 });
    app = await loadApp(page, { launch: true, path: '/#/tools' });
    await page.evaluate((b) => { localStorage.setItem('loadcheck:bikeProfiles', JSON.stringify(b)); localStorage.setItem('loadcheck:bikeProfile', JSON.stringify(b[0])); }, BIKES);
    await page.reload({ waitUntil: 'domcontentloaded' });
    const select = page.locator('#tools-bike');
    await expect(select).toBeVisible();
    await expect(select).toHaveValue('bike_a');
    const box = (await select.boundingBox())!;
    expect(box.height).toBeGreaterThanOrEqual(44);
    expect(box.x).toBeGreaterThanOrEqual(0);
    expect(box.x + box.width).toBeLessThanOrEqual(width);
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
    // One saved bike with that name: still the select (with Without a bike), 44 px and inside the screen.
    await page.evaluate((b) => { localStorage.setItem('loadcheck:bikeProfiles', JSON.stringify([b])); }, BIKES[0]);
    await page.reload({ waitUntil: 'domcontentloaded' });
    await expect(select).toBeVisible();
    expect(await select.locator('option').count()).toBe(2);
    const one = (await select.boundingBox())!;
    expect(one.height).toBeGreaterThanOrEqual(44);
    expect(one.x + one.width).toBeLessThanOrEqual(width);
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
  });
}

test('[TB-TOOLS-LANGUAGE] German Tools labels and saved values survive a first offline visit on a narrow phone', async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 640 });
  const at = '2026-10-28T15:00:00Z';
  const full = JSON.parse(readFileSync(new URL('../../contracts/load-summary/full.json', import.meta.url), 'utf8')) as Record<string, unknown>;
  await page.addInitScript(({ bikes, summary, saved }) => {
    localStorage.setItem('copilot:language:v1', 'de');
    localStorage.setItem('loadcheck:bikeProfiles', JSON.stringify(bikes));
    localStorage.setItem('loadcheck:bikeProfile', JSON.stringify(bikes[0]));
    localStorage.setItem('loadcheck:summary:v1', JSON.stringify(summary));
    localStorage.setItem('copilot:tyre:v1', JSON.stringify(saved));
  }, {
    bikes: BIKES,
    summary: { ...full, at, planUpdatedAt: at, bikeId: BIKES[0]!.id },
    saved: { v: 1, updatedAt: at, entries: { bike_a: { details: {}, last: { at, frontBar: 2.15, rearBar: 2.4, bike: 'Mein Reiserad' } } } },
  });
  app = await loadApp(page, { launch: true });
  await page.evaluate(async () => {
    await navigator.serviceWorker.ready;
    if (!navigator.serviceWorker.controller) {
      await new Promise<void>((resolve) => navigator.serviceWorker.addEventListener('controllerchange', () => resolve(), { once: true }));
    }
  });
  await goOffline(page);
  await page.getByRole('link', { name: 'Werkzeuge' }).click();
  for (const [name, href] of [
    ['Gepäckplaner', '/tools/bags/#ride'], ['Taschenberatung', '/tools/bags/#gear-advisor&back=tools'],
    ['Reifendruck', '#/tools/tyre'], ['Fahrradpflege', '#/tools/care'],
    ['Fahrradtyp finden', '#/tools?finder'], ['Fahrradteile erklärt', '#/tools?learn'],
  ] as const) {
    const link = page.getByRole('link', { name: name + ' öffnen', exact: true });
    await expect(link).toHaveAttribute('href', href);
    await expect(link.locator('xpath=ancestor::section[1]')).toHaveAttribute('lang', 'de');
  }
  await expect(page.getByText('3 Taschen, 2 Flaschen · 10,2 kg')).toBeVisible();
  await expect(page.getByText(/Gespeichert am 28\./)).toBeVisible();
  await expect(page.getByText('vorn 2,15 · hinten 2,4 bar')).toBeVisible();
  await expect(page.getByText('Für Mein Reiserad')).toBeVisible();
  const select = page.getByRole('combobox', { name: 'Fahrrad' });
  await expect(select).toHaveValue('bike_a');
  await expect(select.locator('option[value="bike_a"]')).toHaveText(LONG.slice(0, 100) + ' (im Packplan)');
  await select.selectOption('default');
  await expect(page.getByText('Kein Fahrrad ausgewählt. Der Gepäckplaner verwendet ein Standardrad.')).toBeVisible();
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
  await page.getByRole('link', { name: 'Fahrradteile erklärt öffnen' }).click();
  await expect(page).toHaveURL(/#\/tools\?learn$/);
  await page.goBack();
  await expect(page.getByRole('link', { name: 'Fahrradteile erklärt öffnen' })).toBeFocused();
  // Tools starts on Ride even with a saved plan. The planner consumes the fragment once.
  await page.getByRole('link', { name: 'Gepäckplaner öffnen', exact: true }).click();
  await expect(page).toHaveURL(app.origin + '/tools/bags/');
  await expect(page.locator('#s1')).toBeVisible();
  await expect(page.locator('#s3')).toBeHidden();
});

test('[TB-TOOLS-ICONS] the five lazy Tools cards draw cached SVG icons on their first offline visit', async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 640 });
  app = await loadApp(page, { launch: true });
  await expect.poll(() => page.evaluate(() => navigator.serviceWorker.controller !== null)).toBe(true);
  await goOffline(page);
  await page.getByRole('link', { name: 'Tools' }).click();
  const cards = page.locator('.card.tool-entry');
  await expect(cards).toHaveCount(5);
  const masked = await cards.evaluateAll((elements) => elements.map((el) => getComputedStyle(el, '::after').maskImage));
  expect(masked).toHaveLength(5);
  for (const mask of masked) {
    expect(mask).toMatch(/^url\(".+\/assets\/[^"\/]+\.svg"\)$/);
  }
  expect(new Set(masked).size).toBe(5);
  const cached = await page.evaluate((masks) => Promise.all(masks.map(async (mask) => {
    const reply = await fetch(mask.slice(5, -2));
    return reply.ok && (await reply.text()).includes('<svg');
  })), masked);
  expect(cached).toEqual([true, true, true, true, true]);
});
