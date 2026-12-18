// The tyre tool in a real browser, built with the launch switch on. Plan Task 13 (and the walkthrough of Task 14).
import AxeBuilder from '@axe-core/playwright';
import { expect, test } from '@playwright/test';
import type { Page } from '@playwright/test';
import { T } from '../../src/core/wording/en-tyre.ts';
import { TS } from '../../src/core/wording/en-tyre-screen.ts';
import { goOffline, loadApp, removeBuilds } from './helpers.ts';
import type { LoadedApp } from './helpers.ts';

let app: LoadedApp | undefined;
test.afterEach(async () => { await app?.close(); app = undefined; });
test.afterAll(() => removeBuilds());

const bike = {
  id: 'bike_m2k9x1_4f7a2c9d', name: 'Trail Bike', look: { colour: null, bars: 'flat', ebike: null }, tyres: 'tubeless', frontTyre: '40-584', rearTyre: '',
  pressure: { wheel: '650b', rim: 'hooked', rimMm: 23, frontMm: 42, rearMm: 42, bikeKg: 13 },
};
const summary = {
  app: 'load-check', kind: 'load-summary', v: 1, at: '2026-10-28T18:02:00Z', planUpdatedAt: '2026-10-28T18:02:00Z', nights: 2, month: 6, departureDate: null,
  mode: 'comfort', foodDays: 2, bikeId: bike.id, bags: { count: 3, positions: ['frame', 'rack', 'rack'], items: [] }, decks: { bar: null, rack: null },
  water: { bottles: [], cageL: 1.25, extraL: 0, totalL: 1.25 },
  weight: { kitKg: 8.95, cageWaterKg: 1.25, carriedKg: 10.2, bikeKg: 14, emptyLuggageKg: 2.4, byPositionKg: { fork: 0, bar: 0, top: 0, frame: 1.6, bottle: 1.25, seat: 0, rack: 7.35, pack: 0 }, unplacedKg: 0 },
  kit: { waterFilter: false },
};
const SEED: Record<string, string> = {
  'loadcheck:summary:v1': JSON.stringify(summary),
  'loadcheck:bikeProfiles': JSON.stringify([bike]),
  'loadcheck:bikeProfile': JSON.stringify(bike),
  'loadcheck:draft': '{"keep":"exactly this"}',
};

/** Load Check's records, written before the tool is opened (the page is on the app's origin). */
async function seed(page: Page, origin: string): Promise<void> {
  await page.goto(`${origin}/#/tools`, { waitUntil: 'domcontentloaded' });
  await page.evaluate((entries) => { for (const [k, v] of Object.entries(entries)) localStorage.setItem(k, v); }, SEED);
}
const loadcheckKeys = (page: Page) => page.evaluate(() => Object.entries(localStorage).filter(([k]) => k.startsWith('loadcheck:')).sort());

test('[TY-UI-STORE] #/tools/tyre opens inside Tools, and what was typed is still there after a reload', async ({ page }) => {
  app = await loadApp(page, { launch: true, path: '/#/tools/tyre' });
  await expect(page.getByRole('heading', { name: 'Tyre pressure', level: 2 })).toBeVisible();
  await expect(page.getByRole('navigation', { name: 'Main' }).getByRole('link', { name: 'Tools' })).toHaveAttribute('aria-current', 'page');
  await expect(page.getByText('Enter the maximum pressure printed on your tyre')).toBeVisible();
  await page.getByRole('textbox', { name: /Tyre maximum/ }).fill('5');
  await expect(page.locator('.tyre-big')).toHaveCount(0); // rim type and width unknown: the lowest limits, which a tube cannot meet
  await page.getByLabel('Hooked').check();
  await expect(page.locator('.tyre-big')).toHaveCount(2);
  await page.reload({ waitUntil: 'domcontentloaded' });
  await expect(page.getByRole('textbox', { name: /Tyre maximum/ })).toHaveValue('5');
  await expect(page.locator('.tyre-big')).toHaveCount(2);
});

test('[TY-UI-NOWRITE] Load Check keys are the same, byte for byte, after using the tool', async ({ page }) => {
  app = await loadApp(page, { launch: true });
  await seed(page, app.origin);
  const before = await loadcheckKeys(page);
  expect(before.length).toBe(4);
  await page.goto(`${app.origin}/#/tools/tyre`);
  await page.reload({ waitUntil: 'domcontentloaded' });
  await page.getByRole('textbox', { name: /Tyre maximum/ }).fill('4.5');
  await page.getByRole('textbox', { name: /Tyre minimum/ }).fill('2.5');
  await page.getByRole('button', { name: 'Tyres', exact: true }).click();
  await page.getByText('Tubeless', { exact: true }).click();
  await page.getByRole('button', { name: 'Surface', exact: true }).click();
  await page.getByText('Unpaved', { exact: true }).click();
  await expect(page.locator('.tyre-big')).toHaveCount(2);
  await page.goto(`${app.origin}/#/tools`);
  expect(await loadcheckKeys(page)).toEqual(before);
  expect(await page.evaluate(() => localStorage.getItem('copilot:tyre:v1'))).toContain('"tyreMax"');
});

test('[TY-UI-LAST] the Tools tab shows the last tyre figures and the bag plan line, from a first visit to the tool', async ({ page }) => {
  app = await loadApp(page, { launch: true });
  await seed(page, app.origin);
  await page.goto(`${app.origin}/#/tools`);
  await page.reload({ waitUntil: 'domcontentloaded' });
  await expect(page.getByText('3 bags · 10.2 kg')).toBeVisible();
  await expect(page.getByText('Calculate front and rear pressure')).toBeVisible();
  await page.getByRole('link', { name: /Open Tyre pressure/ }).click();
  await expect(page.locator('#tyre-bike')).toHaveValue(bike.id);
  await page.getByRole('textbox', { name: /Tyre maximum/ }).fill('6');
  await expect(page.locator('.tyre-big')).toHaveCount(2);
  const [front, rear] = (await page.locator('.tyre-big').allTextContents()).map((t) => String(Number(t.replace(' bar', ''))));
  await page.getByRole('navigation', { name: 'Main' }).getByRole('link', { name: 'Tools' }).click();
  await expect(page.getByText(`front ${front} · rear ${rear} bar`)).toBeVisible();
});

test('[TY-UI-OFFLINE] the tool works in flight mode and sends nothing', async ({ page }) => {
  const requests: string[] = [];
  const sent: { url: string; method: string; type: string }[] = [];
  page.on('request', (r) => { requests.push(r.url()); sent.push({ url: r.url(), method: r.method(), type: r.resourceType() }); });
  app = await loadApp(page, { launch: true, path: '/#/tools/tyre' });
  await expect.poll(() => page.evaluate(async () => (await navigator.serviceWorker.getRegistrations()).length)).toBe(1);
  await page.evaluate(() => navigator.serviceWorker.ready);
  await page.reload({ waitUntil: 'domcontentloaded' });
  await expect.poll(() => page.evaluate(() => navigator.serviceWorker.controller !== null)).toBe(true);
  await goOffline(page);
  await page.reload({ waitUntil: 'domcontentloaded' });
  await expect(page.getByRole('heading', { name: 'Tyre pressure', level: 2 })).toBeVisible();
  const settled = requests.length;
  await page.getByLabel('Hooked').check();
  await page.getByRole('textbox', { name: /Tyre maximum/ }).fill('65');
  await page.getByRole('button', { name: 'Yes, 65 psi' }).click();
  await expect(page.locator('.tyre-big')).toHaveCount(2);
  // Using the tool sends no data: after it settled, at most the app's own precached files (a font) were read, and nothing was posted or fetched.
  const after = sent.slice(settled);
  expect(after.filter((r) => r.method !== 'GET' || ['fetch', 'xhr', 'websocket', 'ping', 'eventsource'].includes(r.type))).toEqual([]);
  expect(after.filter((r) => !r.url.startsWith(app!.origin))).toEqual([]);
  expect(requests.filter((u) => !u.startsWith(app!.origin) && !u.startsWith('data:') && !u.startsWith('blob:'))).toEqual([]);
});

// Review of PR 50, M4: two notes moved from en.ts to the tyre screen's own words (en-tyre.ts), so the first screen does not carry them.
test('[TY-UI-OFFLINE] tyre help opens on demand, online and in flight mode', async ({ page }) => {
  const checkHelp = async (): Promise<void> => {
    for (const [title, text] of [[TS.tyreSectionHeat, T.tyreHeatIntro], [TS.tyreSectionMeasured, T.tyreCaliperHelp]] as const) {
      const help = page.getByRole('button', { name: title, exact: true });
      await expect(help).toBeVisible();
      await expect(page.getByText(text, { exact: true })).toBeHidden();
      await help.click();
      const dialog = page.getByRole('dialog', { name: title, exact: true });
      await expect(dialog).toBeVisible();
      await expect(dialog).toContainText(text);
      await dialog.getByRole('button', { name: 'Close', exact: true }).click();
      await expect(help).toBeFocused();
    }
  };
  app = await loadApp(page, { launch: true, path: '/#/tools/tyre' });
  await checkHelp();
  await expect.poll(() => page.evaluate(async () => (await navigator.serviceWorker.getRegistrations()).length)).toBe(1);
  await page.evaluate(() => navigator.serviceWorker.ready);
  await page.reload({ waitUntil: 'domcontentloaded' });
  await expect.poll(() => page.evaluate(() => navigator.serviceWorker.controller !== null)).toBe(true);
  await goOffline(page);
  await page.reload({ waitUntil: 'domcontentloaded' });
  await checkHelp();
});

// The owner's device check of 5 November: the three things a figure needs were spread along the screen.
test('[TY-UI-NEEDED-FIRST] one marked card with four clear labels and a single required maximum, no stars', async ({ page }) => {
  app = await loadApp(page, { launch: true, path: '/#/tools/tyre' });
  const needed = page.locator('section.tyre-needed');
  await expect(needed.getByRole('heading', { name: 'Tyre and rim', level: 2 })).toBeVisible();
  await expect(needed.locator('[data-needed] .tyre-label')).toHaveCount(4);
  for (const label of await needed.locator('[data-needed] .tyre-label').all()) await expect(label).toBeVisible();
  await expect(needed.getByText('Required', { exact: true })).toHaveCount(1);
  await expect(needed.getByText('Required', { exact: true })).toBeVisible();
  await expect(needed).not.toContainText('*');
  await expect(needed.locator('#tyre-max')).toHaveAttribute('required', '');
  await expect(needed.getByRole('textbox', { name: /Tyre maximum/ })).toBeVisible();
  await expect(needed.getByRole('textbox', { name: /Front tyre width/ })).toBeVisible();
  await expect(needed.getByRole('textbox', { name: /Rear tyre width/ })).toBeVisible();
  await expect(needed.getByLabel('Hooked')).toBeVisible();
  // Drawn apart: a heavier edge than any other card.
  const edge = (sel: string) => page.locator(sel).first().evaluate((e) => parseFloat(getComputedStyle(e).borderLeftWidth));
  expect(await edge('section.tyre-needed')).toBeGreaterThan(await edge('section.tyre-result'));
  // Every card below the needed one, the answer first.
  const tops = await page.locator('.tyre > section.card').evaluateAll((cards) => cards.map((c) => [c.className, c.getBoundingClientRect().top] as const));
  expect(tops[0]![0]).toContain('tyre-needed');
  expect(tops[1]![0]).toContain('tyre-result');
  for (const [, top] of tops.slice(1)) expect(top).toBeGreaterThan(tops[0]![1]);
});

test('[TY-UI-NEEDED-FIRST] a first visit fits the rim choices above the phone tabs and typing keeps the field in view', async ({ page }) => {
  await page.setViewportSize({ width: 360, height: 640 });
  app = await loadApp(page, { launch: true, path: '/#/tools/tyre' });
  const max = page.locator('#tyre-max');
  await expect(max).toBeVisible();
  await page.evaluate(() => document.fonts.ready);
  expect(await page.evaluate(() => document.querySelector('.tyre-choice .tyre-options')!.getBoundingClientRect().bottom
    <= document.querySelector('nav.tabs')!.getBoundingClientRect().top)).toBe(true);
  await max.pressSequentially('4.5', { delay: 120 });
  await expect(max).toBeFocused();
  await expect(max).toBeInViewport({ ratio: 1 });
  await expect(page.locator('.tyre-big')).toHaveCount(0);
  await expect(page.locator('.tyre-result')).toContainText('Enter your tyre width');
  const front = page.locator('#tyre-front');
  await expect(front).toHaveAttribute('required', '');
  await front.fill('40');
  await expect(page.locator('#tyre-rear')).toHaveAttribute('placeholder', '40');
  await expect(page.locator('.tyre-needed')).toContainText('same as the front');
  await page.getByLabel('Hooked', { exact: true }).check();
  await expect(front).not.toHaveAttribute('required', '');
  await page.getByRole('button', { name: 'View pressures' }).click();
  await expect(page.locator('#tyre-result-title')).toBeFocused();
  await expect(page.locator('.tyre-big')).toHaveText(['2.55 bar', '3.15 bar']);
  await expect(page.locator('.tyre-psi')).toHaveText(['37 psi', '45 psi']);
  await expect(page.locator('.tyre-warnings')).toBeVisible();
  await expect(page.locator('.tyre-assumed summary')).toBeVisible();
  await page.locator('.tyre-assumed summary').click();
  await expect(page.locator('.tyre-assumed li').filter({ hasText: 'rider weight' })).toBeVisible();
});

test('[TY-UI-WARNINGS] limits stay open, warnings precede assumptions and folded settings retain their values', async ({ page }) => {
  app = await loadApp(page, { launch: true, path: '/#/tools/tyre' });
  await page.locator('#tyre-max').fill('65');
  await expect(page.getByText('Did you mean 65 psi?')).toBeVisible();
  await page.getByRole('button', { name: 'Yes, 65 psi' }).click();
  await page.locator('#tyre-front').fill('40');
  await page.getByLabel('Hookless', { exact: true }).check();
  await expect(page.locator('#tyre-min')).toBeVisible();
  await page.locator('#tyre-rimmax').fill('3');
  await expect(page.locator('.tyre-big')).toHaveText(['2.55 bar', '3.00 bar']);
  await expect(page.locator('.tyre-warnings')).toContainText('Hookless rims');
  await expect(page.locator('.tyre-warnings')).toContainText('carry less');
  await expect(page.locator('.tyre-warnings ~ .tyre-assumed')).toHaveCount(1);
  await expect(page.locator('.tyre-result')).toContainText('Weight split');
  const surface = page.getByRole('button', { name: 'Surface', exact: true });
  await expect(surface).toHaveAttribute('aria-expanded', 'false');
  await surface.click();
  await page.getByLabel('Unpaved').check();
  await surface.click();
  await expect(page.getByLabel('Unpaved')).toBeHidden();
  await surface.click();
  await expect(page.getByLabel('Unpaved')).toBeChecked();
  await page.locator('#tyre-rimmax').fill('65');
  await expect(page.locator('.tyre-big')).toHaveCount(0);
  await expect(page.locator('#tyre-rimmax-note')).toBeVisible();
});

test('[TY-UI-REQUIRED] no old figure while a width is not a number, including after an edit and reset', async ({ page }) => {
  app = await loadApp(page, { launch: true, path: '/#/tools/tyre' });
  await page.locator('#tyre-max').fill('5');
  await page.locator('#tyre-front').fill('40');
  await expect(page.locator('.tyre-big')).toHaveCount(2);
  await page.locator('#tyre-front').fill('40x');
  await expect(page.locator('#tyre-front-err')).toBeVisible();
  await expect(page.locator('.tyre-big')).toHaveCount(0);
  await page.locator('#tyre-front').fill('40');
  await expect(page.locator('.tyre-big')).toHaveCount(2);
  await page.locator('#tyre-rear').fill('42');
  await expect(page.locator('.tyre-needed')).not.toContainText('same as the front');
  await page.locator('#tyre-rear').fill('');
  await expect(page.locator('#tyre-rear')).toHaveAttribute('placeholder', '40');
});

test('[TY-UI-REQUIRED] a rapid invalid edit keeps the typed width and clears both displayed and saved pressures', async ({ page }) => {
  app = await loadApp(page, { launch: true, path: '/#/tools/tyre' });
  const width = page.locator('#tyre-front');
  const last = () => page.evaluate(() => JSON.parse(localStorage.getItem('copilot:tyre:v1') ?? '{}').entries?.default?.last);
  await page.locator('#tyre-max').fill('5');
  await width.fill('42');
  await expect(page.locator('.tyre-big')).toHaveCount(2);
  await expect.poll(last).toMatchObject({ frontBar: expect.any(Number), rearBar: expect.any(Number) });

  // Let the valid edit render, then type again before the browser paints the next frame.
  await width.evaluate(async (input: HTMLInputElement) => {
    input.value = '40';
    input.dispatchEvent(new Event('input', { bubbles: true }));
    await Promise.resolve();
    input.value = '40x';
    input.dispatchEvent(new Event('input', { bubbles: true }));
  });
  await expect(width).toHaveValue('40x');
  await expect(page.locator('#tyre-front-err')).toBeVisible();
  await expect(page.locator('.tyre-big')).toHaveCount(0);
  await expect.poll(last).toBeNull();
  await width.fill('40');
  await expect(page.locator('#tyre-front-err')).toHaveCount(0);
  await expect(page.locator('.tyre-big')).toHaveCount(2);
  await expect.poll(last).toMatchObject({ frontBar: expect.any(Number), rearBar: expect.any(Number) });
});

test('[TY-UI-REQUIRED] the result links back to a mistake even in a closed group', async ({ page }) => {
  app = await loadApp(page, { launch: true, path: '/#/tools/tyre' });
  await page.locator('#tyre-max').fill('5');
  await page.locator('#tyre-front').fill('40');
  const heat = page.locator('[data-group="heat"] h2 button');
  await heat.click();
  const temperature = page.locator('#tyre-heat-pump');
  await temperature.fill('10x');
  await heat.click();
  await expect(temperature).toBeHidden();
  await expect(page.locator('.tyre-big')).toHaveCount(0);
  await page.locator('.tyre-result').getByRole('button', { name: /Check.*Temperature/ }).click();
  await expect(temperature).toBeFocused();
  await expect(temperature).toBeInViewport();
  await temperature.fill('10');
  await expect(page.locator('.tyre-big')).toHaveCount(2);
});

test('[TY-UI-NEEDED-FIRST] the form, unit question and open settings fit at 320 px with double text', async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 640 });
  app = await loadApp(page, { launch: true, path: '/#/tools/tyre' });
  await page.locator('#tyre-max').waitFor();
  await page.evaluate(async () => { document.documentElement.style.fontSize = '200%'; await document.fonts.ready; });
  const fits = () => page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth);
  expect(await fits()).toBe(true);
  const back = await page.locator('.tyre a[href="#/tools"]').boundingBox();
  const feedback = await page.locator('.app-feedback-link').boundingBox();
  expect(feedback!.x - back!.x - back!.width).toBeGreaterThanOrEqual(8);
  await page.locator('#tyre-max').fill('65');
  await expect(page.locator('#tyre-max-note')).toBeInViewport();
  expect(await fits()).toBe(true);
  await page.getByRole('button', { name: 'Yes, 65 psi' }).click();
  await page.locator('#tyre-front').fill('40');
  await expect(page.locator('.tyre-big')).toHaveCount(2);
  for (const toggle of await page.locator('.tyre-more h2 button').all()) await toggle.click();
  await page.locator('.tyre-assumed summary').click();
  expect(await fits()).toBe(true);
});

test('the tyre screen has no accessibility violations, no sideways scroll, 44 px controls, and a clean console', async ({ page }) => {
  const problems: string[] = [];
  page.on('console', (m) => { if (m.type() === 'error' || m.type() === 'warning') problems.push(m.text()); });
  page.on('pageerror', (e) => problems.push(String(e)));
  app = await loadApp(page, { launch: true });
  await seed(page, app.origin);
  await page.goto(`${app.origin}/#/tools/tyre`);
  await page.reload({ waitUntil: 'domcontentloaded' });
  await page.getByRole('textbox', { name: /Tyre maximum/ }).fill('5');
  await expect(page.locator('.tyre-big')).toHaveCount(2);
  for (const toggle of await page.locator('.tyre-more h2 button').all()) await toggle.click();
  await page.locator('.tyre-assumed summary').click();
  const results = await new AxeBuilder({ page }).analyze();
  expect(results.violations.map((v) => `${v.id}: ${v.nodes.map((n) => n.target.join(' ')).join(' | ')}`)).toEqual([]);
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
  for (const control of await page.locator('main button, main a.btn, main .tyre-option, main input[type="text"], main select').all()) {
    const box = await control.boundingBox();
    if (box) expect(box.height, await control.evaluate((e) => e.outerHTML.slice(0, 80))).toBeGreaterThanOrEqual(43.5);
  }
  expect(problems).toEqual([]);
});

test('[TY-UI-STORE] switching bike in a real browser never writes one bike\'s details over another\'s', async ({ page }) => {
  app = await loadApp(page, { launch: true });
  const second = { ...bike, id: 'bike_b', name: 'Gravel hookless', look: { colour: null, bars: 'drop', ebike: null }, pressure: { wheel: '700c', rim: 'hookless', rimMm: 21 }, frontTyre: '30-622', rearTyre: '30-622' };
  await page.goto(`${app.origin}/#/tools`);
  await page.evaluate((entries) => { for (const [k, v] of Object.entries(entries)) localStorage.setItem(k, v); }, { ...SEED, 'loadcheck:bikeProfiles': JSON.stringify([bike, second]) });
  await page.goto(`${app.origin}/#/tools/tyre`);
  await page.reload({ waitUntil: 'domcontentloaded' });
  await page.locator('#tyre-bike').selectOption('default');
  await page.getByRole('textbox', { name: /Tyre maximum/ }).fill('8');
  await page.getByLabel('Hooked').check();
  await page.locator('#tyre-bike').selectOption('bike_b');
  await expect(page.getByRole('textbox', { name: /Tyre maximum/ })).toHaveValue('');
  await expect(page.getByText('Enter the maximum pressure printed on your tyre')).toBeVisible();
  const store = await page.evaluate(() => JSON.parse(localStorage.getItem('copilot:tyre:v1') ?? '{}'));
  expect(store.entries.bike_b).toBeUndefined();
  expect(store.entries.default.details.tyreMax).toEqual({ value: 8, unit: 'bar' });
  await page.locator('#tyre-bike').selectOption('default');
  await expect(page.getByRole('textbox', { name: /Tyre maximum/ })).toHaveValue('8');
});

test('[TY-UI-BIKEBOX] a bike removed in the real bag planner (its Remove saved bike button) is not preselected or offered in the tyre tool', async ({ page }) => {
  const bikeB = { ...bike, id: 'bike_b2k9x1_4f7a2c9e', name: 'Gravel' };
  app = await loadApp(page, { launch: true });
  await page.goto(`${app.origin}/#/tools`, { waitUntil: 'domcontentloaded' });
  await page.evaluate((entries) => { for (const [k, v] of Object.entries(entries)) localStorage.setItem(k, v); }, { ...SEED, 'loadcheck:bikeProfiles': JSON.stringify([bike, bikeB]) });
  await page.goto(`${app.origin}/#/tools/tyre`);
  await page.reload({ waitUntil: 'domcontentloaded' });
  await expect(page.locator('#tyre-bike')).toHaveValue(bike.id);
  // The bag planner's own path: More details, Saved bikes, choose Trail Bike, Remove saved bike, confirm.
  await page.goto(`${app.origin}/tools/bags/#bike-details=${bike.id}&back=you`, { waitUntil: 'load' });
  await expect(page.locator('#bikeDetailsBox')).toBeVisible();
  await page.evaluate(() => { (document.getElementById('bikeMoreDetails') as HTMLDetailsElement).open = true; (document.getElementById('bikeLibraryPanel') as HTMLDetailsElement).open = true; });
  await page.locator('#bikeSavedSelect').selectOption(bike.id);
  await page.locator('#bikeRemove').click();
  await page.locator('#bikeRemoveConfirm').click();
  await expect.poll(() => page.evaluate(() => JSON.parse(localStorage.getItem('loadcheck:bikeProfiles') ?? '[]').map((b: { id: string }) => b.id))).toEqual([bikeB.id]);
  // The page keeps its current-bike record, as it does for a rider ("Plans using it keep their own copy").
  expect(await page.evaluate(() => localStorage.getItem('loadcheck:bikeProfile'))).toContain('"name":"Trail Bike"');
  await page.goto(`${app.origin}/#/tools/tyre`);
  await page.reload({ waitUntil: 'domcontentloaded' });
  await expect(page.locator('#tyre-bike')).toHaveValue(bikeB.id);
  await expect(page.locator('#tyre-bike option')).toHaveText(['Gravel', 'Without a bike']);
});

for (const typed of [false, true]) {
  test(`[TY-UI-BIKEBOX] opened with no saved bike, a bike saved in the real bag planner (second tab) ${typed ? 'after typing leaves "Without a bike"' : 'becomes the choice'}`, async ({ page }) => {
    app = await loadApp(page, { launch: true, path: '/#/tools/tyre' });
    await expect(page.locator('#tyre-bike')).toHaveValue('default');
    await expect(page.locator('#tyre-bike option')).toHaveText(['No saved bike']);
    if (typed) await page.getByRole('textbox', { name: /Tyre maximum/ }).fill('5');
    // The bag planner in a second tab of the same browser: More details, a name, Save bike for next time.
    const planner = await page.context().newPage();
    await planner.goto(`${app.origin}/tools/bags/#bike-details=new&back=you`, { waitUntil: 'load' });
    await expect(planner.locator('#bikeDetailsBox')).toBeVisible();
    await planner.evaluate(() => { (document.getElementById('bikeMoreDetails') as HTMLDetailsElement).open = true; (document.getElementById('bikeLibraryPanel') as HTMLDetailsElement).open = true; });
    await planner.locator('#bikeName').fill('my bike');
    await planner.locator('#bikeSave').click({ timeout: 8000 });
    await expect.poll(() => planner.evaluate(() => JSON.parse(localStorage.getItem('loadcheck:bikeProfiles') ?? '[]').length)).toBe(1);
    await planner.close();
    await page.bringToFront();
    await page.evaluate(() => document.dispatchEvent(new Event('visibilitychange')));
    await expect(page.locator('#tyre-bike option')).toHaveText(['my bike', 'Without a bike']);
    if (typed) await expect(page.locator('#tyre-bike')).toHaveValue('default');
    else await expect(page.locator('#tyre-bike option:checked')).toHaveText('my bike');
  });
}

test('[TY-UI-LANGUAGE] German first use explains widths and confirms the pressure unit offline', async ({ page }) => {
  test.skip(!['app-phone', 'app-phone-light'].includes(test.info().project.name), 'narrow phone in both themes');
  await page.setViewportSize({ width: 360, height: 640 });
  await page.addInitScript(() => { localStorage.setItem('copilot:language:v1', 'de'); });
  app = await loadApp(page, { launch: true });
  await page.evaluate(async () => {
    await navigator.serviceWorker.ready;
    if (!navigator.serviceWorker.controller) {
      await new Promise<void>((resolve) => navigator.serviceWorker.addEventListener('controllerchange', () => resolve(), { once: true }));
    }
  });
  await goOffline(page);
  await page.getByRole('link', { name: 'Werkzeuge', exact: true }).click();
  await page.getByRole('link', { name: 'Reifendruck öffnen' }).click();
  await expect(page.getByRole('heading', { name: 'Reifendruck', level: 2, exact: true })).toBeVisible();
  const inputs = page.getByRole('region', { name: 'Reifen und Felge' });
  await expect(inputs).toHaveAttribute('lang', 'de');
  await expect(inputs.getByText('Bei einem Reifen mit der Aufschrift 40-622 gibst du 40 mm ein.')).toBeVisible();
  await expect(inputs.getByRole('radio', { name: 'Mit Haken' })).toBeInViewport();

  const max = inputs.getByRole('textbox', { name: 'Maximaldruck am Reifen' });
  await max.fill('65');
  await expect(inputs.getByRole('alert')).toContainText('Meintest du 65 psi?');
  await expect(page.locator('.tyre-big')).toHaveCount(0);
  await inputs.getByRole('button', { name: 'Nein, bar' }).click();
  await expect(inputs.getByRole('alert')).toContainText('65 bar liegt über 11 bar');
  await expect(max).toHaveAttribute('aria-invalid', 'true');
  await max.fill('');
  await max.fill('65');
  await inputs.getByRole('button', { name: 'Ja, 65 psi' }).click();
  await expect(inputs.getByRole('group', { name: 'Einheit für Maximaldruck am Reifen' }).getByRole('radio', { name: 'psi' })).toBeChecked();
  const width = inputs.getByRole('textbox', { name: 'Breite des Vorderreifens' });
  await width.fill('40,5');
  await expect(width).toHaveValue('40,5');
  await inputs.getByRole('radio', { name: 'Mit Haken' }).check();
  await inputs.getByRole('button', { name: 'Reifendruck ansehen' }).click();
  await expect(page.getByRole('heading', { name: 'Dein Reifendruck' })).toBeFocused();
  await expect(page.locator('.tyre-big')).toHaveText([/^\d+,\d{2} bar$/, /^\d+,\d{2} bar$/]);
  await expect(page.getByRole('heading', { name: 'Person und Gepäck' })).toBeVisible();
  await max.fill('165');
  await expect(inputs.getByRole('alert')).toContainText('165 psi liegt über 160 psi');
  await expect(page.locator('.tyre-big')).toHaveCount(0);
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(360);
});

test('[TY-UI-ADJUSTMENTS-DE] optional German settings fit at double text and retain typed values offline', async ({ page }) => {
  test.skip(!['app-phone', 'app-phone-light'].includes(test.info().project.name), 'narrow phone in both themes');
  await page.setViewportSize({ width: 320, height: 640 });
  await page.addInitScript(() => { localStorage.setItem('copilot:language:v1', 'de'); });
  app = await loadApp(page, { launch: true });
  await expect.poll(() => page.evaluate(() => navigator.serviceWorker.controller !== null)).toBe(true);
  await goOffline(page);
  await page.getByRole('link', { name: 'Werkzeuge', exact: true }).click();
  await page.getByRole('link', { name: 'Reifendruck öffnen' }).click();
  await page.getByRole('textbox', { name: 'Maximaldruck am Reifen' }).fill('5');
  await page.getByRole('textbox', { name: 'Breite des Vorderreifens' }).fill('40,5');
  await page.getByRole('radio', { name: 'Mit Haken' }).check();
  await expect(page.locator('.tyre-big')).toHaveCount(2);
  const old = await page.locator('.tyre-big').allTextContents();

  const surface = page.getByRole('button', { name: 'Untergrund', exact: true });
  await surface.click();
  const unpaved = page.getByRole('radio', { name: 'Unbefestigt', exact: true });
  await unpaved.check();
  await expect.poll(() => page.locator('.tyre-big').allTextContents()).not.toEqual(old);
  await surface.click();
  await expect(unpaved).toBeHidden();
  await surface.click();
  await expect(unpaved).toBeChecked();
  const heat = page.getByRole('button', { name: 'Wärme und Höhenlage ändern', exact: true });
  const help = page.getByRole('button', { name: 'Wärme und Höhenlage', exact: true });
  await help.click();
  const dialog = page.getByRole('dialog', { name: 'Wärme und Höhenlage' });
  await expect(dialog).toContainText('Gib die Bedingungen beim Aufpumpen');
  await dialog.getByRole('button', { name: 'Schließen' }).click();
  await expect(help).toBeFocused();
  await heat.click();
  const pump = page.getByRole('textbox', { name: 'Temperatur beim Aufpumpen (°C)' });
  await pump.fill('18x');
  await heat.click();
  await expect(pump).toBeHidden();
  await page.locator('.tyre-result').getByRole('button', { name: /Temperatur beim Aufpumpen/ }).click();
  await expect(pump).toBeFocused();
  await pump.fill('18,5');
  await expect(page.locator('.tyre-big')).toHaveCount(2);
  const sram = page.locator('[data-group="sram"]');
  await sram.getByRole('button', { name: 'Mit SRAM vergleichen ändern' }).click();
  await expect(sram.getByRole('link', { name: 'Reifendruck-Rechner von SRAM öffnen' })).toHaveAttribute('href', /^https:\/\/axs\.sram\.com\//);
  await expect(sram.locator('ul[lang="en"]')).toContainText('Rider weight');
  await page.evaluate(async () => { document.documentElement.style.fontSize = '200%'; await document.fonts.ready; });
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(320);
  await page.getByRole('button', { name: 'Zurück zum Ergebnis' }).click();
  await expect(page.getByRole('heading', { name: 'Dein Reifendruck' })).toBeFocused();
});
