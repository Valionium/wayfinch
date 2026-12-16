// How it works on How a bike is built, in a real browser (design of 14 November 2026, "How a bike works"): the third switch, its own
// chunk loaded on the press with the focus kept on it, the topics' steps with Back, Next and the arrow keys, each step's parts marked and
// named on the drawing, the line for a part the bike shown lacks, the tyre tool's link, offline, 320 px and both themes (the projects).
import AxeBuilder from '@axe-core/playwright';
import { expect, test } from '@playwright/test';
import type { Page } from '@playwright/test';
import { goOffline, loadApp, removeBuilds } from './helpers.ts';
import type { LoadedApp } from './helpers.ts';

let app: LoadedApp | undefined;
test.afterEach(async () => { await app?.close(); app = undefined; });
test.afterAll(() => removeBuilds());

const step = (page: Page) => page.locator('.bw-step');
const works = (page: Page) => page.getByRole('button', { name: 'How it works' });
const marked = (page: Page) => page.locator('.bl-layer .bl-hot');
const label = (page: Page, id: string) => page.locator(`.bl-label[data-part="${id}"]`);
const storage = (page: Page) => page.evaluate(() => JSON.stringify(Object.keys(localStorage).sort().map((k) => [k, localStorage.getItem(k)])));

async function openWorks(page: Page): Promise<void> {
  app = await loadApp(page, { launch: true, path: '/#/tools?learn' });
  await expect(page.locator('.bl-canvas')).toBeVisible();
  await works(page).click();
  await expect(step(page)).toHaveText('Step 1 of 5: Cranks and bottom bracket');
}

test('[BW-PHONE] opening a lesson on a small phone keeps its switch, first explanation and Next visible', async ({ page }) => {
  await page.setViewportSize({ width: 360, height: 640 });
  await openWorks(page);
  await expect(works(page)).toBeInViewport({ ratio: 1 });
  await expect(page.locator('.bw-text')).toBeInViewport({ ratio: 1 });
  await expect.poll(() => page.evaluate(() => document.querySelector('.bl-next')!.getBoundingClientRect().bottom
    <= document.querySelector('nav.tabs')!.getBoundingClientRect().top)).toBe(true);
});

test('[BW-OPEN] How it works is a third switch beside Explore and Build-up: a press keeps the focus on it, its own chunk loads, step 1 marks its parts', async ({ page }) => {
  const chunks: string[] = [];
  page.on('request', (r) => { if (/\/assets\/.+\.js$/.test(r.url())) chunks.push(r.url()); });
  app = await loadApp(page, { launch: true, path: '/#/tools?learn' });
  await expect(page.locator('.bl-canvas')).toBeVisible();
  const before = await storage(page);
  const loaded = chunks.length;
  const modes = page.getByRole('group', { name: 'Way to learn' }).getByRole('button');
  await expect(modes).toHaveText(['Explore', 'Build-up', 'How it works']);
  await works(page).focus();
  await page.keyboard.press('Enter');
  await expect(works(page)).toHaveAttribute('aria-pressed', 'true');
  await expect(step(page)).toHaveText('Step 1 of 5: Cranks and bottom bracket');
  // the focus stays on the switch it pressed, and a chunk of its own came with the press
  await expect(works(page)).toBeFocused();
  expect(chunks.length).toBeGreaterThan(loaded);
  await expect(page.getByLabel('Topic')).toHaveValue('cranks');
  await expect(page.locator('.bw-text')).toContainText('bottom bracket is a pair of bearings');
  await expect(marked(page).first()).toBeAttached();
  await expect(label(page, 'bottom-bracket')).toBeAttached();
  await expect(label(page, 'crank')).toBeAttached();
  // Explore's list is not shown; the drawing names the step in its name
  await expect(page.locator('.bl-list')).toHaveCount(0);
  await expect(page.locator('.bl-canvas')).toHaveAttribute('aria-label', /Step 1 of 5: Cranks and bottom bracket/);
  // away and back: the topic and the step are kept; Explore keeps the focus on its own button
  await page.getByRole('button', { name: 'Next' }).click();
  await page.getByRole('button', { name: 'Explore' }).focus();
  await page.keyboard.press('Enter');
  await expect(page.getByRole('button', { name: 'Explore' })).toBeFocused();
  await expect(page.locator('.bl-list')).toBeVisible();
  await works(page).click();
  await expect(step(page)).toHaveText('Step 2 of 5: Cranks and bottom bracket');
  expect(await storage(page)).toBe(before);
});

test('[BW-STEPS] Back and Next turn a topic\'s steps, each marking its parts; the arrow keys too; Back on reaching step 1 hands the focus to Next', async ({ page }) => {
  await openWorks(page);
  // a new topic keeps the focus on the drop-down (it is never drawn again)
  await page.getByLabel('Topic').focus();
  await page.getByLabel('Topic').selectOption('brakes');
  await expect(page.getByLabel('Topic')).toBeFocused();
  await expect(step(page)).toHaveText('Step 1 of 5: Brakes');
  await expect(page.locator('[aria-live="polite"]')).toHaveText(/^Step 1 of 5: Brakes\. You pull the brake lever/);
  const back = page.getByRole('button', { name: 'Back' });
  const next = page.getByRole('button', { name: 'Next' });
  await expect(back).toBeDisabled();
  await expect(label(page, 'brake-lever')).toBeAttached();
  await next.click();
  await expect(step(page)).toHaveText('Step 2 of 5: Brakes');
  // a gravel bike's disc brakes: the caliper, the disc and the pads stand out
  await expect(label(page, 'caliper')).toBeAttached();
  await expect(label(page, 'disc')).toBeAttached();
  await expect(label(page, 'brake-lever')).toHaveCount(0);
  // a part of the step: its words, as in Build-up
  await page.locator('.bw-works .bl-part[data-part="caliper"]').click();
  await expect(page.locator('.bl-name')).toHaveText('Disc caliper');
  await next.focus();
  await page.keyboard.press('ArrowRight');
  await page.keyboard.press('ArrowRight');
  await page.keyboard.press('ArrowRight');
  await expect(step(page)).toHaveText('Step 5 of 5: Brakes');
  await expect(page.locator('.bw-text')).toContainText('mineral oil or DOT fluid');
  await page.keyboard.press('ArrowRight');
  await expect(step(page)).toHaveText('Step 5 of 5: Brakes');
  await page.getByRole('button', { name: 'Start again' }).click();
  await expect(step(page)).toHaveText('Step 1 of 5: Brakes');
  await next.click();
  await back.focus();
  await page.keyboard.press('Enter');
  await expect(step(page)).toHaveText('Step 1 of 5: Brakes');
  await expect(back).toBeDisabled();
  await expect(next).toBeFocused();
  // a new topic starts at its first step
  await next.click();
  await page.getByLabel('Topic').selectOption('chain');
  await expect(step(page)).toHaveText('Step 1 of 5: Chain and gear ratio');
});

test('[BW-STEPS] an arrow key that turns the step away from the focused part button or link hands the focus to Next, never to the page', async ({ page }) => {
  await openWorks(page);
  const onBody = () => page.evaluate(() => document.activeElement === document.body || document.activeElement === null);
  // step 1's Bottom bracket is not a part of step 2
  await page.locator('.bw-works .bl-part[data-part="bottom-bracket"]').focus();
  await page.keyboard.press('ArrowRight');
  await expect(step(page)).toHaveText('Step 2 of 5: Cranks and bottom bracket');
  expect(await onBody()).toBe(false);
  await expect(page.getByRole('button', { name: 'Next' })).toBeFocused();
  await page.keyboard.press('ArrowLeft');
  await expect(step(page)).toHaveText('Step 1 of 5: Cranks and bottom bracket');
  // the tyre tool's link is on the last step only
  await page.getByLabel('Topic').selectOption('pressure');
  for (let n = 0; n < 4; n += 1) await page.getByRole('button', { name: 'Next' }).click();
  await page.getByRole('link', { name: 'Open Tyre pressure' }).focus();
  await page.keyboard.press('ArrowLeft');
  await expect(step(page)).toHaveText('Step 4 of 5: Tyre pressure');
  expect(await onBody()).toBe(false);
  await page.keyboard.press('ArrowLeft');
  await expect(step(page)).toHaveText('Step 3 of 5: Tyre pressure');
});

test('[BL-KEYS-FOCUS] in Build-up too, an arrow key that turns the step away from the focused part button hands the focus to Next', async ({ page }) => {
  app = await loadApp(page, { launch: true, path: '/#/tools?learn' });
  await page.getByRole('button', { name: 'Build-up' }).click();
  await expect(page.locator('.bl-step')).toHaveText('Step 1 of 7: Frame');
  await page.locator('.bl-build .bl-part[data-part="down-tube"]').focus();
  await page.keyboard.press('ArrowRight');
  await expect(page.locator('.bl-step')).toHaveText('Step 2 of 7: Fork and headset');
  expect(await page.evaluate(() => document.activeElement === document.body || document.activeElement === null)).toBe(false);
  await expect(page.getByRole('button', { name: 'Next' })).toBeFocused();
  await page.keyboard.press('ArrowLeft');
  await expect(page.locator('.bl-step')).toHaveText('Step 1 of 7: Frame');
});

test('[BW-MISSING] a step about a part the bike shown lacks says so and names a bike that has it; the tyre step links to Tyre pressure', async ({ page }) => {
  await openWorks(page);
  await page.getByLabel('Topic').selectOption('gears');
  const next = page.getByRole('button', { name: 'Next' });
  await next.click();
  await next.click();
  await expect(step(page)).toHaveText('Step 3 of 5: Gears and shifting');
  await expect(page.locator('.bw-none')).toHaveText('No front derailleur on the bike shown: choose Road in Bike to show.');
  // the line is said with the step (review of PR 157, M3), and again when the bike shown changes
  const said = page.locator('[aria-live="polite"]');
  await expect(said).toHaveText(/^Step 3 of 5: Gears and shifting. .* No front derailleur on the bike shown: choose Road in Bike to show.$/);
  await page.getByLabel('Bike to show').selectOption('road');
  await expect(step(page)).toHaveText('Step 3 of 5: Gears and shifting');
  await expect(page.locator('.bw-none')).toHaveCount(0);
  await expect(said).toHaveText(/^Step 3 of 5: Gears and shifting. /);
  await expect(said).not.toContainText('No front derailleur');
  await page.getByLabel('Bike to show').selectOption('city');
  await expect(said).toContainText('No front derailleur');
  await page.getByLabel('Bike to show').selectOption('road');
  await expect(label(page, 'front-derailleur')).toBeAttached();
  await page.getByLabel('Topic').selectOption('pressure');
  for (let n = 0; n < 4; n += 1) await next.click();
  await expect(step(page)).toHaveText('Step 5 of 5: Tyre pressure');
  await page.getByRole('link', { name: 'Open Tyre pressure' }).click();
  await expect(page).toHaveURL(/#\/tools\/tyre$/);
});

test('[BW-PHONE] How it works opens offline, and at 320 px and in this project\'s size and theme: no sideways scroll, 44 px targets, nothing axe objects to', async ({ page }) => {
  app = await loadApp(page, { launch: true, path: '/#/tools' });
  await page.evaluate(async () => { await navigator.serviceWorker.ready; });
  await expect.poll(() => page.evaluate(() => navigator.serviceWorker.controller !== null)).toBe(true);
  await goOffline(page);
  await page.goto(`${app.origin}/#/tools?learn`);
  await page.reload();
  await expect(page.locator('.bl-canvas')).toBeVisible();
  // the topics' chunk was never loaded online: the worker's precache brings it
  await works(page).click();
  await expect(step(page)).toHaveText('Step 1 of 5: Cranks and bottom bracket');
  if ((page.viewportSize()?.width ?? 0) < 600) await page.setViewportSize({ width: 320, height: 640 });
  await page.getByLabel('Topic').selectOption('pressure');
  for (let n = 0; n < 4; n += 1) await page.getByRole('button', { name: 'Next' }).click();
  await expect(page.getByRole('link', { name: 'Open Tyre pressure' })).toBeVisible();
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
  const small = await page.evaluate(() => [...document.querySelectorAll('.bl button, .bl select, .bl a')]
    .filter((e) => (e as HTMLElement).offsetParent !== null).map((e) => e.getBoundingClientRect())
    .filter((r) => r.height < 44 || r.width < 44).length);
  expect(small).toBe(0);
  const results = await new AxeBuilder({ page }).include('.bl').analyze();
  expect(results.violations.map((v) => v.id)).toEqual([]);
});

test('[BW-LANGUAGE] German function lessons keep their steps, drawing and pressure limit offline', async ({ page }) => {
  test.skip(!['app-phone', 'app-phone-light'].includes(test.info().project.name), 'narrow phone in both themes');
  await page.setViewportSize({ width: 320, height: 640 });
  await page.addInitScript(() => { localStorage.setItem('copilot:language:v1', 'de'); });
  app = await loadApp(page, { launch: true });
  await page.evaluate(async () => {
    await navigator.serviceWorker.ready;
    if (!navigator.serviceWorker.controller) {
      await new Promise<void>((resolve) => navigator.serviceWorker.addEventListener('controllerchange', () => resolve(), { once: true }));
    }
  });
  await goOffline(page);
  await page.getByRole('link', { name: 'Werkzeuge' }).click();
  await page.getByRole('link', { name: 'Fahrradteile erklärt öffnen' }).click();
  const mode = page.getByRole('button', { name: 'So funktioniert es' });
  await mode.press('Enter');
  await expect(mode).toBeFocused();
  await expect(step(page)).toHaveText('Schritt 1 von 5: Kurbeln und Tretlager');
  await expect(page.locator('.bw-works:lang(de)')).toBeVisible();
  const topic = page.getByLabel('Thema');
  const next = page.getByRole('button', { name: 'Weiter' });
  await topic.focus();
  await topic.selectOption('chain');
  await expect(topic).toBeFocused();
  await next.click();
  await next.click();
  await expect(step(page)).toHaveText('Schritt 3 von 5: Kette und Übersetzung');
  await expect(page.locator('.bw-text')).toContainText('40 Zähnen vorn und 20 hinten');
  await expect(page.locator('[aria-live="polite"]')).toContainText('Übersetzung 2');
  await expect(label(page, 'chainring')).toBeAttached();
  await expect(page.locator('.bl-canvas')).toHaveAttribute('aria-label', /Schritt 3 von 5: Kette und Übersetzung/);

  await topic.selectOption('brakes');
  for (let i = 0; i < 4; i += 1) await next.click();
  await expect(page.locator('.bw-text')).toContainText('Mische die Flüssigkeiten nie');
  await expect(page.locator('.bw-text')).toContainText('für deine Bremse vorgesehene Flüssigkeit');

  await topic.selectOption('pressure');
  for (let i = 0; i < 3; i += 1) await next.click();
  await expect(page.locator('.bw-text')).toContainText('Überschreite niemals den für Reifen oder Felge zulässigen Höchstdruck.');
  await next.click();
  await expect(page.getByRole('link', { name: 'Reifendruck öffnen' })).toHaveAttribute('href', '#/tools/tyre');
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(320);
});

test('[BW-OFFLINE-DATA] retry restores mechanics while brakes and pressure remain available', async ({ page }) => {
  await page.addInitScript(() => {
    const fetch = window.fetch;
    window.fetch = (input, init) => String(input).includes('en-works-lessons') && !sessionStorage.getItem('allow-lessons')
      ? Promise.resolve(new Response('unavailable', { status: 503 })) : fetch(input, init);
  });
  app = await loadApp(page, { launch: true });
  await expect.poll(() => page.evaluate(() => navigator.serviceWorker.controller !== null)).toBe(true);
  await goOffline(page);
  await page.getByRole('link', { name: 'Tools' }).click();
  await page.getByRole('link', { name: 'Open How a bike is built' }).click();
  await works(page).click();
  const topic = page.getByLabel('Topic');
  const retry = page.getByRole('button', { name: 'Try again' });
  await expect(retry).toBeVisible();
  await topic.selectOption('brakes');
  await expect(page.locator('.bw-text')).toContainText('You pull the brake lever.');
  await topic.selectOption('pressure');
  await expect(page.locator('.bw-text')).toContainText('The air in the tyre pushes out');
  await topic.selectOption('freehub');
  await expect(retry).toBeVisible();
  await page.evaluate(() => sessionStorage.setItem('allow-lessons', '1'));
  await retry.press('Enter');
  await expect(topic).toBeFocused();
  await expect(page.locator('.bw-text')).toContainText('rear gears usually slide onto the freehub');
  await expect(page.locator('[aria-live="polite"]')).toContainText('Freehub and coasting');
});
