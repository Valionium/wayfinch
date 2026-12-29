// The Bag planner looks like Wayfinch (the owner's ruling of 14 Nov 2026, "yes, make the Bag planner look like Wayfinch"; sweep of
// 14 Nov, finding 27) in a real browser, launch build, in the four app projects: the phone ones at 320 and 360 px, the laptop ones at
// 1280 and 1440 px, each in both themes (the page's one theme button switches them). The header reads "Wayfinch · Bag planner", step
// one is Ride, Check's last button goes back to step one, the footer is English; the header and step labels are drawn in the app's own
// Source Sans 3, offline too, in Wayfinch's colours; nothing scrolls sideways. tests/unit/tools/planner-look.test.ts holds the build's
// side. Nothing here prints the page: failures compare short texts, booleans and sizes.
import { expect, test } from '@playwright/test';
import type { Page } from '@playwright/test';
import { loadApp, removeBuilds } from './helpers.ts';
import type { LoadedApp } from './helpers.ts';

let app: LoadedApp | undefined;
test.afterEach(async () => { await app?.close(); app = undefined; });
test.afterAll(() => removeBuilds());

const ready = (page: Page) => page.waitForFunction('typeof DRAFT_READY !== "undefined" && DRAFT_READY === true');

for (const de of [false, true]) test(`[LC-WF-STEPS] Tools starts at Ride even after Kit, without losing the draft (${de ? 'de' : 'en'})`, async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 640 });
  app = await loadApp(page, { launch: true, path: '/tools/bags/' });
  await ready(page);
  await page.locator('#nights').fill('4');
  await page.locator('#crumbs [data-to="2"]').click();
  await page.locator('#quickPick [data-pick="seat"]').click();
  await page.locator('#crumbs [data-to="3"]').click();
  await page.evaluate('flushDraft()');
  await page.reload();
  await ready(page);
  await expect(page.locator('#s3')).toBeVisible();
  const draft = () => page.evaluate(() => localStorage.getItem('loadcheck:draft'));
  const before = await draft();
  expect(JSON.parse(before!).step).toBe(3);
  if (de) await page.evaluate(() => localStorage.setItem('copilot:language:v1', 'de'));
  await page.goto(app.origin + '/#/tools');
  await page.locator('.tool-pack .tool-entry h2 a').click();
  await ready(page);
  expect(await page.evaluate('S.step')).toBe(1);
  expect(await draft()).toBe(before);
  await expect(page).toHaveURL(app.origin + '/tools/bags/');
  await expect(page.locator('#nights')).toHaveValue('4');
  await expect(page.locator('#s1 > .sub')).toContainText(de ? 'Ort, Monat und Nächte' : 'Place, month and nights');
  const skip = page.getByRole('button', { name: de ? 'Überspringen' : 'Skip to bags' });
  await expect(skip).toBeInViewport({ ratio: 1 });
  expect((await skip.boundingBox())!.height).toBeGreaterThanOrEqual(44);
  await skip.press('Enter');
  await expect(page.locator('#stepTitle2')).toBeFocused();
  expect(await page.evaluate('S.bags.map(b => b.pos)')).toEqual(['seat']);
  expect(await page.evaluate('S.nights')).toBe(4);
  await expect(page.locator('#s3')).toBeHidden();
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(320);
});

test('[LC-BAG-MOUNT-NOTICE] a rejected mounting position gives an on-screen reason and keeps the bag where it was', async ({ page }) => {
  test.skip(!['app-phone', 'app-phone-light'].includes(test.info().project.name), 'narrow phone in both themes');
  await page.setViewportSize({ width: 320, height: 640 });
  await openPlanner(page);
  await page.getByRole('button', { name: 'Bags', exact: true }).click();
  await page.locator('#quickPick [data-pick="bar"]').click();
  await page.locator('#quickPick [data-pick="seat"]').click();
  await page.clock.install();
  const from = page.getByRole('combobox', { name: /Mounting position for .*handlebar/i });
  await from.focus();
  await from.selectOption('seat');

  const message = 'that position already has a bag';
  await expect(page.locator('#bagMoveStatus')).toContainText(message);
  const notice = page.locator('#bagMountNotice');
  await expect(notice).toContainText(message);
  await expect(notice).toBeInViewport({ ratio: 1 });
  await expect(from).toHaveValue('bar');
  await expect(from).toBeFocused();
  expect(await page.evaluate('S.bags.map(b => b.pos).sort()')).toEqual(['bar', 'seat']);
  await page.clock.fastForward(8000);
  await expect(notice).toBeHidden();
  await expect(page.locator('#bagMoveStatus')).toContainText(message);

  await from.selectOption('seat');
  await expect(notice).toBeVisible();
  await from.selectOption('frame');
  await expect(notice).toBeHidden();
  expect(await page.evaluate('S.bags.map(b => b.pos).sort()')).toEqual(['frame', 'seat']);
});
const phone = () => test.info().project.use.viewport?.width === 360;
const WIDTHS = () => (phone() ? [320, 360] : [1280, 1440]);

/** The bag planner, past the walkthrough's invitation, as a rider who has been here before. */
async function openPlanner(page: Page): Promise<void> {
  app = await loadApp(page, { launch: true, path: '/' });
  await page.evaluate(() => { localStorage.setItem('loadcheck:walkthrough:v1', 'done'); localStorage.setItem('copilot:moved-card', 'seen'); });
  await page.goto(`${app.origin}/tools/bags/`, { waitUntil: 'load' });
  await ready(page);
  await chooseStepOne(page);
}

/** Return to Ride even when a different step was saved. */
async function chooseStepOne(page: Page): Promise<void> {
  await page.locator('#crumbs button[data-to="1"]').click();
  await expect(page.locator('#crumbs button[aria-current="step"]')).toHaveCount(1);
}

/** What the header shows, as the browser draws it: fonts, colours against the page's own tokens, sizes and room. */
const headerFacts = (page: Page) => page.evaluate(async () => {
  await document.fonts.ready;
  const token = (name: string): string => {
    const probe = document.createElement('i');
    probe.style.color = `var(${name})`;
    document.body.appendChild(probe);
    const colour = getComputedStyle(probe).color;
    probe.remove();
    return colour;
  };
  const h1 = document.querySelector('header.mast h1')!;
  const line = document.querySelector('header.mast p')!;
  const steps = [...document.querySelectorAll<HTMLElement>('#crumbs button')];
  const current = steps.find((b) => b.getAttribute('aria-current') === 'step')!;
  const others = steps.filter((b) => b !== current);
  const theme = document.getElementById('themeBtn')!;
  const loaded = (weight: string) => [...document.fonts].some((f) => f.family.replace(/["']/g, '') === 'Source Sans 3' && f.weight === weight && f.status === 'loaded');
  const font = (el: Element) => getComputedStyle(el).fontFamily.replace(/["']/g, '').split(',')[0]!.trim();
  const plain = (el: Element) => getComputedStyle(el).textTransform === 'none' && ['0px', 'normal'].includes(getComputedStyle(el).letterSpacing);
  const within = (el: Element) => { const r = el.getBoundingClientRect(); return r.left >= 0 && r.right <= document.documentElement.clientWidth + 0.5; };
  return {
    theme: document.documentElement.getAttribute('data-theme'),
    fonts: [font(h1), font(line), ...steps.map(font)],
    loaded: [loaded('400'), loaded('600'), loaded('700')],
    plain: [h1, line, ...steps].every(plain),
    colours: {
      h1: getComputedStyle(h1).color === token('--ink'),
      line: getComputedStyle(line).color === token('--muted'),
      current: getComputedStyle(current).color === token('--ink') && getComputedStyle(current).borderBottomColor === token('--blaze'),
      others: others.every((b) => getComputedStyle(b).color === token('--muted')),
      themeButton: getComputedStyle(theme).color === token('--ink') && getComputedStyle(theme).backgroundColor === (() => {
        const probe = document.createElement('i'); probe.style.backgroundColor = 'var(--panel)'; document.body.appendChild(probe);
        const c = getComputedStyle(probe).backgroundColor; probe.remove(); return c;
      })(),
    },
    targets: [...steps, theme].every((b) => { const r = b.getBoundingClientRect(); return r.height >= 44 && r.width >= 44; }),
    within: [h1, line, theme, ...steps].every(within),
    sideways: document.documentElement.scrollWidth > document.documentElement.clientWidth,
    // the app's theme icon is 24 px; the title stays on one line from 320 px up (review of PR 159, m4 and m5)
    icon: Math.round(theme.querySelector('svg')!.getBoundingClientRect().width),
    titleLines: Math.round(h1.getBoundingClientRect().height / parseFloat(getComputedStyle(h1).lineHeight)),
    themeButtons: [...document.querySelectorAll('button')].filter((b) => /\b(light|dark)\b/i.test(`${b.getAttribute('aria-label') ?? ''} ${b.textContent ?? ''}`) && b.getClientRects().length > 0).length,
  };
});

test('[LC-WF-STEPS] first visit has one guide, four short pages, and a way back after finishing', async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 568 });
  app = await loadApp(page, { launch: true, path: '/tools/bags/' });
  await ready(page);
  const start = page.locator('#walkthroughStart');
  const guide = page.locator('#walkthroughOpen');
  await expect(start).toBeVisible();
  await expect(guide).toBeHidden();
  await start.focus();
  await page.keyboard.press('Enter');
  const dialog = page.locator('#walkthroughBox');
  await expect(dialog).toHaveRole('dialog');
  for (const step of ['Ride', 'Bags', 'Kit', 'Check']) {
    await expect(dialog.locator('[aria-current="step"]')).toContainText(step);
    await expect(dialog.locator('h2')).toBeFocused();
    await page.evaluate(() => document.fonts.ready);
    const next = dialog.locator('#walkthroughNext');
    await expect(next).toBeInViewport({ ratio: 1 });
    expect(await dialog.locator('.walkthrough-card').evaluate(el => el.scrollWidth <= el.clientWidth && el.scrollHeight <= el.clientHeight)).toBe(true);
    const more = dialog.locator('summary');
    await more.click();
    await expect(dialog.locator('.walkthrough-options li').first()).toBeVisible();
    await more.click();
    await next.click();
  }
  await expect(dialog).toBeHidden();
  await expect(start).toBeHidden();
  await expect(guide).toBeFocused();
  expect(await page.evaluate(() => localStorage.getItem('loadcheck:walkthrough:v1'))).toBe('done');
  await page.reload({ waitUntil: 'load' });
  await ready(page);
  await expect(start).toBeHidden();
  await page.locator('#crumbs [data-to="3"]').click();
  await guide.click();
  await expect(dialog.locator('[aria-current="step"]')).toContainText('Kit');
  await page.keyboard.press('Escape');
  await expect(guide).toBeFocused();
});

test('[LC-WF-STEPS] first visit starts on Ride with place, month and nights in view. Dismissing the guide keeps it available', async ({ page }) => {
  await page.setViewportSize({ width: 360, height: 640 });
  app = await loadApp(page, { launch: true, path: '/tools/bags/' });
  await ready(page);
  await page.evaluate(() => document.fonts.ready);
  await expect(page.locator('#crumbs [aria-current="step"]')).toHaveText('Ride');
  for (const id of ['geoInput', 'month', 'nights']) await expect(page.locator('#' + id)).toBeInViewport({ ratio: 1 });
  const month = await page.locator('#month').boundingBox();
  const nights = await page.locator('#nights').boundingBox();
  expect(Math.abs(month!.y - nights!.y)).toBeLessThan(1);
  await expect(page.locator('#tellInput')).toBeHidden();
  await page.locator('#walkthroughSkip').click();
  await expect(page.locator('#walkthroughInvite')).toBeHidden();
  await expect(page.locator('#walkthroughOpen')).toBeFocused();
  expect(await page.evaluate(() => localStorage.getItem('loadcheck:walkthrough:v1'))).toBe('dismissed');
  await page.locator('#nights').fill('2');
  await expect(page.locator('#sleepChips')).toBeVisible();
  const alternate = page.locator('.tellbox summary');
  await alternate.click();
  await page.locator('#tellInput').fill('3 days camping');
  await alternate.click();
  await alternate.click();
  await expect(page.locator('#tellInput')).toHaveValue('3 days camping');
  await expect(page.locator('#nights')).toHaveValue('2');
  await expect(page.locator('#gpxPick')).toBeVisible();
});

test('[LC-WF-STEPS] bag choices come before repairs, with no removal controls until a bag is added', async ({ page }) => {
  app = await loadApp(page, { launch: true, path: '/tools/bags/' });
  await ready(page);
  await page.locator('#crumbs [data-to="2"]').click();
  await expect(page.locator('#rigMode')).toBeHidden();
  await expect(page.locator('#rigReset')).toBeHidden();
  await expect(page.locator('#rigBikeDetails')).toBeVisible();
  const first = page.locator('#quickPick [data-pick="frame"]');
  await expect(first).toBeVisible();
  expect((await first.boundingBox())!.y).toBeLessThan((await page.locator('#bikeDetailsOpen').boundingBox())!.y);
  for (const width of [320, 360]) {
    await page.setViewportSize({ width, height: 640 });
    const targets = await page.locator('#quickPick .pick').evaluateAll(nodes => nodes.map(n => {
      const { top, height, left, right } = n.getBoundingClientRect();
      return { top, height, left, right };
    }));
    expect(targets.length).toBeGreaterThan(2);
    expect(targets[0]!.top).toBe(targets[1]!.top);
    expect(targets.every(r => r.height >= 44 && r.left >= 0 && r.right <= width)).toBe(true);
  }
  await first.click();
  await expect(page.locator('#rigMode')).toBeVisible();
  await expect(page.locator('#rigReset')).toBeEnabled();
  await expect(page.locator('#rigSvg [data-add="seat"]')).toBeVisible();
  await expect(page.locator('#bagList')).toContainText('Frame bag');
  await page.locator('#crumbs [data-to="3"]').click();
  await page.locator('#crumbs [data-to="2"]').click();
  await expect(page.locator('#bagList')).toContainText('Frame bag');
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
});

test('[LC-WF-STEPS] Check points an empty plan to Bags before suggesting that kit be removed', async ({ page }) => {
  app = await loadApp(page, { launch: true, path: '/tools/bags/' });
  await ready(page);
  await page.locator('#crumbs [data-to="4"]').click();
  await expect(page.locator('#verdictBox .verdict')).toContainText('Add your bags');
  await expect(page.locator('#verdictBox .meter')).toHaveCount(3);
  await page.locator('#verdictBox .firstfixes [data-result-jump="bags"]').click();
  await expect(page.locator('#s2')).toBeVisible();
  await page.locator('#quickPick [data-pick="frame"]').click();
  await page.locator('#crumbs [data-to="4"]').click();
  await expect(page.locator('#verdictBox .verdict')).not.toContainText('Add your bags');
});

test('[LC-WF-NAME] [LC-WF-STEPS] [LC-WF-FOOT] the header names "Wayfinch · Bag planner", step one is Ride, Check goes "Back to step one", the footer is English', async ({ page }) => {
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(String(e)));
  await openPlanner(page);
  await expect(page.locator('header.mast h1')).toHaveText('Wayfinch · Bag planner');
  await expect(page.getByRole('heading', { level: 1 })).toHaveAccessibleName('Wayfinch Bag planner');
  await expect(page.locator('header.mast p')).toHaveText('What to take, where it goes, what to leave at home.');
  await expect(page.locator('#crumbs button')).toHaveText(['Ride', 'Bags', 'Kit', 'Check']);
  // Check's last button goes to step one, by keyboard too
  await page.locator('#crumbs button[data-to="4"]').click();
  const back = page.locator('#s4 .nav button[data-to="1"]');
  await expect(back).toHaveText('Back to step one');
  await back.focus();
  await page.keyboard.press('Enter');
  await expect(page.locator('#s1')).toBeVisible();
  await expect(page.locator('#crumbs button[data-to="1"]')).toHaveAttribute('aria-current', 'step');
  // the footer's button opens the same dialog as before
  const legal = page.locator('#legalBtn');
  await expect(legal).toHaveText('Imprint and privacy');
  expect(await legal.getAttribute('lang')).toBeNull();
  await legal.click();
  await expect(page.locator('#legalBox .lgl-card')).toBeVisible();
  expect(errors).toEqual([]);
});

test('[LC-WF-TYPE] header and step labels in Source Sans 3 and Wayfinch\'s colours, 44 px targets, one theme button, no sideways scroll, at 320/360 px and wide in both themes', async ({ page }) => {
  await openPlanner(page);
  const height = page.viewportSize()!.height;
  for (const width of WIDTHS()) {
    await page.setViewportSize({ width, height });
    const seen: (string | null)[] = [];
    for (let pass = 0; pass < 2; pass += 1) {
      if (pass === 1) await page.locator('#themeBtn').click();
      await expect.poll(() => page.evaluate(() => document.documentElement.getAttribute('data-theme'))).not.toBe(seen[0] ?? '');
      const facts = await headerFacts(page);
      seen.push(facts.theme);
      const where = `${width} px, ${facts.theme}`;
      expect(facts.fonts, where).toEqual(Array(6).fill('Source Sans 3'));
      expect(facts.loaded, where).toEqual([true, true, true]);
      expect(facts.plain, where).toBe(true);
      expect(facts.colours, where).toEqual({ h1: true, line: true, current: true, others: true, themeButton: true });
      expect(facts.targets, where).toBe(true);
      expect(facts.within, where).toBe(true);
      expect(facts.sideways, where).toBe(false);
      expect(facts.themeButtons, where).toBe(1);
      expect(facts.icon, where).toBe(24);
      expect(facts.titleLines, where).toBe(1);
    }
    expect(new Set(seen), `${width} px: both themes`).toEqual(new Set(['dark', 'light']));
  }
});

test("[LC-WF-OFFLINE] the header's font is the app's own precached file: offline the page still draws it", async ({ page, context }) => {
  await openPlanner(page);
  await page.evaluate(async () => { await navigator.serviceWorker.ready; });
  await page.reload({ waitUntil: 'load' });
  await expect.poll(() => page.evaluate(() => navigator.serviceWorker.controller !== null)).toBe(true);
  await context.setOffline(true);
  await page.goto(`${app!.origin}/tools/bags/`, { waitUntil: 'load' });
  await ready(page);
  await chooseStepOne(page);
  const facts = await headerFacts(page);
  expect(facts.loaded).toEqual([true, true, true]);
  expect(facts.fonts).toEqual(Array(6).fill('Source Sans 3'));
  // the page's stylesheet names the app's three files, and the worker holds that stylesheet and each file
  const held = await page.evaluate(async () => {
    const css = await (await fetch('/tools/bags/font.css')).text();
    const urls = [...css.matchAll(/url\((\/assets\/[^)]+\.woff2)\)/g)].map((m) => m[1]!);
    const inCache = async (url: string) => (await caches.match(url)) !== undefined;
    return { names: urls.map((u) => u.replace(/-[A-Za-z0-9_-]{8}\.woff2$/, '.woff2')), all: (await Promise.all(['/tools/bags/font.css', ...urls].map(inCache))).every(Boolean) };
  });
  expect(held).toEqual({ names: ['/assets/source-sans-3-latin-400-normal.woff2', '/assets/source-sans-3-latin-600-normal.woff2', '/assets/source-sans-3-latin-700-normal.woff2'], all: true });
  await context.setOffline(false);
});

test('[LC-WF-STEPS] a phone user can go straight from an empty bike to the bag list and add a bag by keyboard', async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 568 });
  app = await loadApp(page, { launch: true, path: '/tools/bags/' });
  await ready(page);
  await page.locator('#crumbs [data-to="4"]').click();
  await expect(page.locator('#verdictBox .big')).toHaveText('No bags yet');
  await page.locator('#verdictBox .firstfixes [data-result-jump="bags"]').click();
  const list = page.getByRole('button', { name: 'Choose from list', exact: true });
  await expect(list).toBeInViewport({ ratio: 1 });
  await list.focus();
  await page.keyboard.press('Enter');
  const first = page.locator('#quickPick .pick').first();
  await expect(first).toBeFocused();
  expect(await page.evaluate('VIEWPORT_ANCHOR')).toBeNull();
  await expect(first).toBeInViewport({ ratio: 1 });
  await page.keyboard.press('Enter');
  await expect(page.locator('#rigMode')).toBeVisible();
  await expect(list).toBeHidden();
  await expect(page.locator('#bagList')).toContainText('Top tube bag');
});
