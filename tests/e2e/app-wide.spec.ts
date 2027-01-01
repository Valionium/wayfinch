// Laptop and wide screens (plan Task 22, spec section 3.8): the rail, the two panes, the keys and the drop zones, at 1280 x 720
// unless a test says another size. Runs in Chromium and in Firefox (WIDE-FIREFOX).
import { expect, test } from '@playwright/test';
import type { Locator, Page } from '@playwright/test';
import { fixtureGpx } from '../fixtures/gpx.ts';
import { atPosition, fixedClock, loadApp, preparedTrip, removeBuilds } from './helpers.ts';
import type { LoadedApp } from './helpers.ts';

let app: LoadedApp | undefined;
test.afterEach(async () => { await app?.close(); app = undefined; });
test.afterAll(() => removeBuilds());

const today = (): string => new Date().toISOString().slice(0, 10);

/** A window of this size, the app loaded with a prepared trip and a position at km 40, on `screen`. */
async function open(page: Page, width: number, height: number, screen = 'ahead', opts: { position?: boolean; trip?: boolean; clock?: string } = {}): Promise<void> {
  await page.setViewportSize({ width, height });
  if (opts.clock) await fixedClock(page, opts.clock);
  app = await loadApp(page);
  if (opts.trip !== false) {
    await preparedTrip(page, 'heidelberg-strasbourg', { departureDate: today(), places: true });
    if (opts.position !== false) await atPosition(page, 40);
  }
  await page.goto(`${app.origin}/#/${screen}`);
  await page.reload({ waitUntil: 'domcontentloaded' });
  await expect(page.locator('main.screen')).toBeVisible();
  if (screen === 'ahead') await expect(page.locator(opts.trip === false ? '.ahead[data-ahead]' : '.ah-cards')).toBeVisible();
}

const box = async (l: Locator) => (await l.boundingBox())!;

test('[WIDE-UNDER-600] at 360 x 640 no rule of the wide layout applies: the screens look the same with those rules taken out', async ({ page }) => {
  await open(page, 360, 640);
  // Every element's place and every computed style, in one text. A picture of the page would do, but the drawing of the bike
  // is not the same pixel for pixel from one paint to the next; the geometry and the styles are what a picture is made of.
  const NL = String.fromCharCode(10);
  const look = (): Promise<string> => page.evaluate(() => [...document.querySelectorAll('body *')].map((el) => {
    const r = el.getBoundingClientRect();
    const cs = getComputedStyle(el);
    const styles = [...cs].map((name) => `${name}:${cs.getPropertyValue(name)}`).join(';');
    return `${el.tagName}.${el.getAttribute('class') ?? ''} ${r.x.toFixed(2)} ${r.y.toFixed(2)} ${r.width.toFixed(2)} ${r.height.toFixed(2)} ${styles}`;
  }).join('\n'));
  // Once the page has stopped moving (fonts arriving): two looks in a row alike.
  const stable = async (): Promise<string> => {
    let last = await look();
    for (let i = 0; i < 20; i += 1) {
      await page.waitForTimeout(250);
      const next = await look();
      if (next === last) return next;
      last = next;
    }
    return last;
  };
  for (const screen of ['ahead', 'trip', 'tools']) {
    await page.goto(`${app!.origin}/#/${screen}`);
    await page.locator(`main[data-screen="${screen}"]`).waitFor();
    // The shell alone can stay still for two samples while the trip or the tools are loading.
    if (screen === 'ahead') await expect(page.locator('.ah-cards')).toBeVisible();
    if (screen === 'trip') await expect(page.locator('[data-trip-loaded]')).toBeVisible();
    if (screen === 'tools') await expect(page.locator('main .tool-entry')).toHaveCount(6);
    // A reload starts the five-second invitation again. Compare every element in the same settled state.
    await expect(page.locator('.tabs .wf-float span')).toBeHidden({ timeout: 10_000 });
    const withWide = await stable();
    // Delete every rule that sits inside a query of 600 px or more, then look again.
    const removed = await page.evaluate(() => {
      let n = 0;
      const wide = (cond: string): boolean => [...cond.matchAll(/min-width:\s*(\d+)px/g)].some((m) => Number(m[1]) >= 600);
      for (const sheet of [...document.styleSheets]) {
        const rules = sheet.cssRules;
        for (let i = rules.length - 1; i >= 0; i -= 1) {
          const r = rules[i]!;
          if (r instanceof CSSMediaRule && wide(r.conditionText)) { sheet.deleteRule(i); n += 1; }
        }
      }
      return n;
    });
    expect(removed).toBeGreaterThan(0);
    const without = await stable();
    if (without !== withWide) {
      const a = withWide.split(NL);
      const b = without.split(NL);
      const at = a.findIndex((line, i) => line !== b[i]);
      const [x, y] = [a[at] ?? '', b[at] ?? ''].map((l) => l.split(';'));
      const [p, q] = [x!, y!];
      const field = p.findIndex((v, i) => v !== q[i]);
      throw new Error(`${screen} differs at element ${at}: ${p[0]!.slice(0, 80)} | ${p[field]} vs ${q[field]}`);
    }
    await page.reload({ waitUntil: 'domcontentloaded' });
  }
});

test('[WIDE-RAIL] up to 839 px one column and the bottom bar; from 840 px a labelled rail and two panes', async ({ page }) => {
  await open(page, 700, 800);
  const nav = page.locator('nav.tabs');
  let bar = await box(nav);
  expect(bar.y).toBeGreaterThan(400);
  expect(bar.width).toBeGreaterThan(600);
  expect((await box(page.locator('main.screen'))).width).toBeLessThanOrEqual(641);
  await page.setViewportSize({ width: 839, height: 800 });
  bar = await box(nav);
  expect(bar.width).toBeGreaterThan(800);
  await page.setViewportSize({ width: 840, height: 800 });
  bar = await box(nav);
  expect(bar.x).toBe(0);
  expect(bar.width).toBeLessThan(200);
  expect(bar.height).toBeGreaterThanOrEqual(790);
  for (const name of ['En route', 'Trip', 'Tools', 'You']) await expect(nav.getByRole('link', { name })).toBeVisible();
  const main = await box(page.locator('.ah-main'));
  const side = await box(page.locator('.ah-cards'));
  expect(side.x).toBeGreaterThan(main.x + main.width - 1);
});

test('[WIDE-PANES] Ahead: weather at the top, position, strip and chips in the main pane, and ride details beside them; Trip, Tools and You as listed', async ({ page }) => {
  await open(page, 1280, 720);
  const side = await box(page.locator('.ah-cards'));
  for (const sel of ['[data-position-line]', '[data-strip]', '.ah-chips']) {
    const b = await box(page.locator(sel));
    expect(b.x + b.width, sel).toBeLessThanOrEqual(side.x + 1);
  }
  const names = await page.locator('.ah-cards [data-card]').evaluateAll((els) => els.map((e) => e.getAttribute('data-card')));
  expect(names).toEqual(['water', 'food', 'daylight', 'climbing', 'sleep']);
  await expect(page.locator('#ah-ride-details')).toBeHidden();
  await page.locator('.ah-cards > summary').click();
  await expect(page.locator('#ah-ride-details')).toBeVisible();
  const tops = await page.locator('.ah-cards [data-card]').evaluateAll((els) => els.map((e) => e.getBoundingClientRect().top));
  expect([...tops].sort((a, b) => a - b)).toEqual(tops);

  await page.goto(`${app!.origin}/#/trip`);
  await page.locator('[data-trip-loaded]').waitFor();
  // The guided Trip (design of 8 Nov 2026, §2.2): the steps in the main pane, the route's summary in the supporting one.
  const steps = await box(page.locator('.trip-steps-list'));
  const summary = await box(page.locator('.trip-side [data-summary]'));
  expect(summary.x).toBeGreaterThan(steps.x + steps.width - 1);
  expect((await box(page.locator('.trip-main [data-step="route"]'))).x).toBeLessThan(summary.x);

  await page.goto(`${app!.origin}/#/tools`);
  const cards = page.locator('main[data-screen="tools"] .tool-entry');
  // Tools is a chunk of its own (TB-TOOLS-LAZY): its bag card shows at once, the tyre card, the Bike care card (sub-project 12) and the
  // Gear advisor's (sub-project 13, group 3) when the chunk has loaded, Find a bike type (the Bike finder of 14 Nov 2026), and How a bike is
  // built last (the owner's wish of 14 Nov 2026). Two columns: the two packing tools side by side, tyre pressure below the bags.
  await expect(cards).toHaveCount(6);
  expect(await cards.count()).toBe(6);
  await expect(cards.nth(4).locator('h2')).toHaveText('Find a bike type');
  await expect(cards.nth(1).locator('h2')).toHaveText('Gear advisor');
  const [a, b, c] = [await box(cards.nth(0)), await box(cards.nth(1)), await box(cards.nth(2))];
  expect(Math.abs(a.y - b.y)).toBeLessThan(2);
  expect(b.x).toBeGreaterThan(a.x + a.width - 1);
  expect(c.y).toBeGreaterThan(a.y);
  expect(Math.abs(c.x - a.x)).toBeLessThan(2);

  await page.goto(`${app!.origin}/#/you`);
  await expect(page.locator('main[data-screen="you"]')).toBeVisible();
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
});

test('[WIDE-ORDER] in each pane the elements are in the DOM in the order they are seen', async ({ page }) => {
  await open(page, 1280, 720);
  const inOrder = (sel: string): Promise<boolean> => page.evaluate((s) => {
    const tops = [...document.querySelectorAll(s)].map((e) => e.getBoundingClientRect().top);
    return tops.length > 0 && tops.every((t, i) => i === 0 || t >= tops[i - 1]! - 0.5);
  }, sel);
  expect(await inOrder('.ah-main > *')).toBe(true);
  await page.locator('.ah-cards > summary').click();
  expect(await inOrder('.ah-cards > summary, #ah-ride-details > *')).toBe(true);
  // The panes themselves: main before supporting in the DOM, left before right on the screen.
  expect(await page.evaluate(() => {
    const m = document.querySelector('.ah-main')!;
    const c = document.querySelector('.ah-cards')!;
    return Boolean(m.compareDocumentPosition(c) & Node.DOCUMENT_POSITION_FOLLOWING) && m.getBoundingClientRect().left < c.getBoundingClientRect().left;
  })).toBe(true);
  await page.goto(`${app!.origin}/#/trip`);
  await page.locator('[data-trip-loaded]').waitFor();
  expect(await inOrder('.trip-main > *')).toBe(true);
  expect(await inOrder('.trip-side > *')).toBe(true);
  await page.goto(`${app!.origin}/#/tools`);
  // The bag card appears first. Once all six tools are loaded, reading order starts at the left of each new row.
  const cards = page.locator('main[data-screen="tools"] > .card');
  await expect(cards).toHaveCount(6);
  const rects = await cards.evaluateAll(entries => entries.map(el => {
    const { top, right, bottom, left, width } = el.getBoundingClientRect();
    return { top, right, bottom, left, width };
  }));
  for (let i = 0; i < rects.length; i += 2) {
    const left = rects[i]!, right = rects[i + 1]!;
    expect(left.width).toBeGreaterThan(0);
    expect(right.width).toBeGreaterThan(0);
    expect(right.left).toBeGreaterThanOrEqual(left.right);
    expect(Math.abs(left.bottom - right.bottom)).toBeLessThan(2);
    if (i > 0) {
      expect(left.left).toBe(rects[0]!.left);
      expect(right.left).toBe(rects[1]!.left);
      expect(Math.min(left.top, right.top)).toBeGreaterThanOrEqual(Math.max(rects[i - 2]!.bottom, rects[i - 1]!.bottom));
    }
  }
});

test('[WIDE-FOLD] at 1280 x 720 the weather, position and strip show without scrolling', async ({ page }) => {
  await open(page, 1280, 720);
  for (const sel of ['[data-card="weather"]', '[data-position-line]', '[data-strip]', '[aria-controls="ah-ride-details"]']) {
    const b = await box(page.locator(sel));
    expect(b.y, sel).toBeGreaterThanOrEqual(0);
    expect(b.y + b.height, sel).toBeLessThanOrEqual(720);
  }
  expect(await page.evaluate(() => window.scrollY)).toBe(0);
});

test('[WIDE-KEYS] arrows move along the strip, Enter sets a manual position, Esc collapses a card', async ({ page }) => {
  await open(page, 1280, 720);
  const ruler = page.getByRole('slider', { name: 'Choose a point along the strip' });
  await ruler.focus();
  const before = Number(await ruler.getAttribute('aria-valuenow'));
  await page.keyboard.press('ArrowRight');
  await page.keyboard.press('ArrowRight');
  await page.keyboard.press('ArrowRight');
  expect(Number(await ruler.getAttribute('aria-valuenow'))).toBeCloseTo(before + 3, 5);
  await page.keyboard.press('ArrowLeft');
  expect(Number(await ruler.getAttribute('aria-valuenow'))).toBeCloseTo(before + 2, 5);
  await page.keyboard.press('Shift+ArrowRight');
  const at = Number(await ruler.getAttribute('aria-valuenow'));
  expect(at).toBeCloseTo(before + 12, 5);
  // One action by that name: the ruler's button says what it sets, and the text is in the app's own font, not monospace. The picker
  // starts folded at every width since the owner's ruling of 14 Nov 2026 (sweep item 23), so it is opened for the count.
  await expect(page.getByRole('button', { name: 'Use this position' })).toHaveCount(0);
  const read = page.locator('.ah-ruler-read');
  await expect(read.getByRole('button', { name: `Set position at km ${at}` })).toBeVisible();
  expect(await read.evaluate((el) => getComputedStyle(el).fontFamily + getComputedStyle(el.querySelector('button')!).fontFamily)).not.toMatch(/mono/i);
  await page.keyboard.press('Enter');
  await expect(page.locator('[data-position-line]')).toContainText(`km ${at} of`);
  await expect(page.locator('[data-position-line]')).toContainText('set by hand');
  // opened, the picker holds the one "Use this position"
  await page.getByRole('button', { name: 'Set position by hand', exact: true }).click();
  await expect(page.getByRole('button', { name: 'Use this position' })).toHaveCount(1);

  await page.locator('.ah-cards > summary').click();
  const toggle = page.locator('[data-card="food"] .ah-toggle');
  await toggle.click();
  await expect(toggle).toHaveAttribute('aria-expanded', 'true');
  await page.keyboard.press('Escape');
  await expect(toggle).toHaveAttribute('aria-expanded', 'false');
  await expect(toggle).toBeFocused();
});

test('[WIDE-FOCUS] the focus always shows and is never under the bottom bar; the manual position passes with the keyboard alone', async ({ page }) => {
  // The bottom bar is the one sticky bar left (600-839 px): a tab stop is never hidden under it.
  await open(page, 700, 520);
  const bar = await box(page.locator('nav.tabs'));
  for (let i = 0; i < 40; i += 1) {
    await page.keyboard.press('Tab');
    const state = await page.evaluate(async () => {
      await new Promise(requestAnimationFrame);
      const el = document.activeElement as HTMLElement | null;
      if (!el || el === document.body) return null;
      const r = el.getBoundingClientRect();
      const s = getComputedStyle(el);
      return { bottom: r.bottom, nav: Boolean(el.closest('nav')), outline: s.outlineStyle !== 'none' && parseFloat(s.outlineWidth) >= 2 };
    });
    if (!state) continue;
    expect(state.outline).toBe(true);
    if (!state.nav) expect(state.bottom).toBeLessThanOrEqual(bar.y + 1);
  }
  // Firefox may scroll again after focusin, leaving the focused Weather button just beneath the bar.
  const weather = page.locator('[data-card="weather"] .ah-toggle');
  await weather.evaluate((button: HTMLButtonElement) => {
    button.focus({ preventScroll: true });
    const bottom = document.querySelector('nav.tabs')!.getBoundingClientRect().top;
    window.scrollBy(0, button.getBoundingClientRect().bottom - bottom - 12);
  });
  await expect(weather).toBeFocused();
  await expect.poll(async () => { const r = await box(weather); return r.y + r.height; }).toBeLessThanOrEqual(bar.y + 1);

  // Keyboard only at 1280: Set position by hand (folded at every width since the owner's ruling of 14 Nov 2026), the kilometre, then
  // Use this position.
  await page.setViewportSize({ width: 1280, height: 720 });
  await page.reload({ waitUntil: 'domcontentloaded' });
  const toggle = page.getByRole('button', { name: 'Set position by hand', exact: true });
  await expect(toggle).toHaveAttribute('aria-expanded', 'false');
  await toggle.focus();
  await page.keyboard.press('Enter');
  const km = page.locator('#ah-picker').getByLabel('Route kilometre');
  await km.focus();
  await page.keyboard.press('Control+A');
  await page.keyboard.type('55');
  await page.keyboard.press('Tab');
  await page.keyboard.press('Tab');
  await expect(page.locator('#ah-picker').getByRole('button', { name: 'Use this position' })).toBeFocused();
  await page.keyboard.press('Enter');
  await expect(page.locator('[data-position-line]')).toContainText('km 55 of');
  // What can be dragged has a typed twin (WCAG 2.5.7): the kilometre box beside the picker's slider.
  expect(await page.locator('#ah-picker input[type="range"]').count()).toBe(1);
  expect(await page.locator('#ah-picker input[type="number"]').count()).toBe(1);
});

// Review M4 of PR 45: #/you/legal is You at its legal links, in You's own layout on a computer.
test('[APP-SCREENS-FULL] [WIDE-PANES] at 1280 x 720 #/you/legal is You in its two columns, at its legal links', async ({ page }) => {
  await open(page, 1280, 720, 'you');
  await expect(page.locator('[data-you-loaded]')).toBeVisible();
  const layout = () => page.locator('main.screen').evaluate((m) => ({ display: getComputedStyle(m).display, columns: getComputedStyle(m).gridTemplateColumns, width: m.getBoundingClientRect().width }));
  const you = await layout();
  expect(you.display).toBe('grid');
  const left = await box(page.locator('[data-bikes]'));
  const right = await box(page.locator('[data-you-settings]'));
  expect(right.x).toBeGreaterThan(left.x + left.width);
  expect(Math.abs(left.y - right.y)).toBeLessThan(3);
  expect(right.x + right.width).toBeGreaterThan(1200);
  await page.goto(`${app!.origin}/#/you/legal`);
  await expect(page.locator('main[data-screen="you/legal"] [data-you-loaded]')).toBeVisible();
  expect(await layout()).toEqual(you);
  await expect(page.locator('[data-legal-links]').getByRole('link', { name: 'Licences and data', exact: true })).toBeInViewport();
});

test('[WIDE-DROP] a GPX file dropped anywhere on Trip becomes the route; the file picker stays', async ({ page }) => {
  await open(page, 1280, 720, 'trip', { trip: false });
  await expect(page.locator('[data-add-route] input[type=file]')).toBeAttached();
  const gpx = await fixtureGpx('heidelberg-strasbourg', { heights: true });
  const data = await page.evaluateHandle((text) => {
    const dt = new DataTransfer();
    dt.items.add(new File([text], 'heidelberg.gpx', { type: 'application/gpx+xml' }));
    return dt;
  }, gpx);
  await page.dispatchEvent('.trip-side', 'drop', { dataTransfer: data });
  await expect(page.locator('[data-summary]')).toBeVisible();
  await expect(page.locator('[data-summary]')).toContainText('km');
});

// Review of PR 73, I3: with a route there (Go is the open step on the trip's day), a GPX dropped on Trip opens the Route step, which
// asks before it replaces the route, as its Change does.
test('[WIDE-DROP] with a route already there, a GPX dropped anywhere on Trip asks before it replaces it, whatever step is open', async ({ page }) => {
  await open(page, 1280, 720, 'trip');
  await expect(page.locator('[data-step="go"][data-open]')).toBeVisible();
  await expect(page.locator('[data-summary]')).toContainText('Heidelberg');
  const gpx = await fixtureGpx('loop', { heights: true });
  const data = await page.evaluateHandle((text) => {
    const dt = new DataTransfer();
    dt.items.add(new File([text], 'loop.gpx', { type: 'application/gpx+xml' }));
    return dt;
  }, gpx);
  await page.dispatchEvent('.trip-side', 'drop', { dataTransfer: data });
  await expect(page.locator('[data-step="route"] [data-replace]')).toContainText('Replace your route?');
  await expect(page.locator('[data-summary]')).toContainText('Heidelberg');
  await page.locator('[data-replace]').getByRole('button', { name: 'Replace route' }).click();
  await expect(page.locator('[data-summary]')).toContainText('Heilbronn loop');
});

test('[WIDE-STRAY] a file dropped where there is no zone is cancelled at window level: nothing opens or downloads', async ({ page }) => {
  await open(page, 1280, 720);
  const url = page.url();
  const result = await page.evaluate(() => {
    const out: Record<string, boolean> = {};
    for (const [where, el] of [['ahead', document.querySelector('.ah-cards')!], ['body', document.body], ['rail', document.querySelector('nav.tabs')!]] as const) {
      for (const type of ['dragenter', 'dragover', 'drop']) {
        const dt = new DataTransfer();
        dt.items.add(new File(['x'], 'photo.png', { type: 'image/png' }));
        const e = new DragEvent(type, { bubbles: true, cancelable: true, dataTransfer: dt });
        el.dispatchEvent(e);
        out[`${where}:${type}`] = e.defaultPrevented;
      }
    }
    return out;
  });
  expect(Object.values(result).every(Boolean), JSON.stringify(result)).toBe(true);
  expect(page.url()).toBe(url);
  // A drag that carries no file (text, a link) is left alone.
  expect(await page.evaluate(() => {
    const dt = new DataTransfer();
    dt.setData('text/plain', 'hello');
    const e = new DragEvent('drop', { bubbles: true, cancelable: true, dataTransfer: dt });
    document.body.dispatchEvent(e);
    return e.defaultPrevented;
  })).toBe(false);
});

test('[WIDE-ZOOM] 1280 px at 400 % (320 CSS px wide) works on every screen, with no sideways scroll', async ({ page }) => {
  await open(page, 320, 180);
  for (const screen of ['ahead', 'trip', 'tools', 'tools/tyre', 'you']) {
    await page.goto(`${app!.origin}/#/${screen}`);
    await page.locator(`main[data-screen="${screen}"]`).waitFor();
    await page.waitForTimeout(300);
    const over = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
    expect(over, screen).toBeLessThanOrEqual(0);
    await expect(page.locator('nav.tabs')).toBeVisible();
  }
});

// The owner's ruling of 14 Nov 2026 (sweep item 23): Set your position by hand starts folded at every width, all three controls
// inside (it was open from the start in the rail layout).
test('[WIDE-COMPUTER-POS] in the rail layout Ahead opens with the picker folded, asks for no position, and says a computer is approximate; opened, it holds all three controls', async ({ page }) => {
  await page.addInitScript(() => {
    const w = window as unknown as { __geo: string[] };
    w.__geo = [];
    const geo = { watchPosition() { w.__geo.push('watch'); return 1; }, getCurrentPosition() { w.__geo.push('get'); }, clearWatch() { /* none */ } };
    Object.defineProperty(navigator, 'geolocation', { configurable: true, get: () => geo });
  });
  // With no position at all the day-1 answers show only on departure day before the ride (spec 3.2: first use is the button and the
  // picker alone), so the clock is fixed at dawn of the departure day instead of following the real time of day.
  await open(page, 1280, 720, 'ahead', { position: false, clock: `${today()}T05:00:00Z` });
  await expect(page.locator('#ah-picker')).toHaveCount(0);
  await expect(page.getByRole('button', { name: 'Set position by hand', exact: true })).toHaveAttribute('aria-expanded', 'false');
  await expect(page.getByText('On a computer, this is usually approximate.')).toBeVisible();
  await page.getByRole('button', { name: 'Set position by hand', exact: true }).click();
  await expect(page.locator('#ah-picker input[type="range"]')).toHaveCount(1);
  await expect(page.locator('#ah-picker input[type="number"]')).toHaveCount(1);
  // the town list, or its line when no town is mapped
  expect(await page.locator('#ah-picker select').count() + await page.locator('#ah-picker').getByText('No towns are saved for this route yet.', { exact: false }).count()).toBe(1);
  expect(await page.evaluate(() => (window as unknown as { __geo: string[] }).__geo)).toEqual([]);
  // On a phone-sized window none of it is added.
  await page.setViewportSize({ width: 360, height: 640 });
  await page.reload({ waitUntil: 'domcontentloaded' });
  await expect(page.getByText('On a computer, this is usually approximate.')).toHaveCount(0);
});

test('[WIDE-FIREFOX] the same layout in desktop Firefox at 1280 x 720', async ({ page, browserName }) => {
  test.skip(browserName !== 'firefox', 'this one is about the Firefox project');
  await open(page, 1280, 720);
  expect(await page.evaluate(() => navigator.userAgent)).toContain('Firefox');
  expect((await box(page.locator('nav.tabs'))).x).toBe(0);
  const b = await box(page.locator('[data-card="weather"]'));
  expect(b.y + b.height).toBeLessThanOrEqual(720);
});
