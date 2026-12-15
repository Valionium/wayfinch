// The update button is always whole and reachable, wherever the page is scrolled and however wide the window is (owner's report, 9 Nov:
// on a laptop the left rail covered it). A worker waiting is faked in the page, so no second build is needed.
import { expect, test } from '@playwright/test';
import type { Page } from '@playwright/test';
import { loadApp, removeBuilds } from './helpers.ts';
import type { LoadedApp } from './helpers.ts';

let app: LoadedApp | undefined;
test.afterEach(async () => { await app?.close(); app = undefined; });
test.afterAll(() => removeBuilds());

const PROMPT = 'Update ready — apply now';

/** A registration with a worker waiting, put in place of the real one before the app starts. */
async function fakeWaitingWorker(page: Page): Promise<void> {
  await page.addInitScript(() => {
    const worker = Object.assign(new EventTarget(), { postMessage: () => undefined, state: 'installed' });
    const registration = Object.assign(new EventTarget(), { waiting: worker, installing: null, active: worker, update: () => Promise.resolve() });
    const sw = navigator.serviceWorker;
    Object.defineProperty(sw, 'ready', { get: () => Promise.resolve(registration) });
    Object.defineProperty(sw, 'getRegistration', { value: () => Promise.resolve(registration) });
    Object.defineProperty(sw, 'register', { value: () => Promise.resolve(registration) });
  });
}

test('[UPDATE-BAR-VISIBLE] a tall waiting banner leaves the whole action notice below it even with a slow network', async ({ page }) => {
  test.skip(!['app-phone', 'app-phone-light'].includes(test.info().project.name), 'narrow phone in both themes');
  await page.setViewportSize({ width: 320, height: 640 });
  await fakeWaitingWorker(page);
  let releaseHeightChunk!: () => void;
  const heightChunk = new Promise<void>((resolve) => { releaseHeightChunk = resolve; });
  await page.route('**/bar-h-*.js', async (route) => {
    await heightChunk;
    await route.continue();
  });
  try {
    app = await loadApp(page, { launch: true, path: '/#/tools' });
    await expect(page.getByRole('button', { name: PROMPT, exact: true })).toBeVisible();
    // Simulate extra safe-area space and an error arriving while an update is waiting.
    await page.addStyleTag({ content: '.update-bar { padding-top: 48px; }' });
    await page.evaluate(() => {
      const notice = document.createElement('span');
      notice.className = 'action-notice';
      notice.dataset.notice = 'This route could not be saved.';
      notice.dataset.error = 'true';
      document.querySelector('main.screen')!.append(notice);
    });
    const notice = page.locator('.action-notice');
    const banner = page.locator('.update-bar');
    await expect.poll(async () => {
      const bar = (await banner.boundingBox())!;
      return (await notice.boundingBox())!.y - bar.y - bar.height;
    }).toBeGreaterThanOrEqual(8);
    await expect(notice).toBeInViewport({ ratio: 1 });
  } finally { releaseHeightChunk(); }
});


const SIZES: [number, number][] = [[320, 640], [360, 640], [839, 700], [840, 700], [1280, 720], [1600, 900]];

for (const [width, height] of SIZES) {
  test(`[UPDATE-BAR-VISIBLE] ${width} x ${height}: the update button is whole, uncovered and 44 px, at the top and when the page is scrolled`, async ({ page }) => {
    await page.setViewportSize({ width, height });
    await fakeWaitingWorker(page);
    app = await loadApp(page);
    await page.goto(`${app.origin}/#/tools`);
    const button = page.getByRole('button', { name: PROMPT, exact: true });
    await expect(button).toBeVisible();

    const check = async (where: string): Promise<void> => {
      const result = await page.evaluate((name) => {
        const el = [...document.querySelectorAll('button')].find((b) => b.textContent === name)!;
        const r = el.getBoundingClientRect();
        const inset = 5;
        const points: [number, number][] = [[r.left + inset, r.top + inset], [r.right - inset, r.top + inset], [r.left + inset, r.bottom - inset], [r.right - inset, r.bottom - inset], [r.left + r.width / 2, r.top + r.height / 2]];
        const hits = points.map(([x, y]) => { const top = document.elementFromPoint(x, y); return top === el || el.contains(top); });
        return {
          rect: { left: r.left, top: r.top, right: r.right, bottom: r.bottom, height: r.height, width: r.width },
          hits, vw: document.documentElement.clientWidth, vh: window.innerHeight, scrollW: document.documentElement.scrollWidth,
        };
      }, PROMPT);
      expect(result.rect.left, where).toBeGreaterThanOrEqual(0);
      expect(result.rect.top, where).toBeGreaterThanOrEqual(0);
      expect(result.rect.right, where).toBeLessThanOrEqual(result.vw);
      expect(result.rect.bottom, where).toBeLessThanOrEqual(result.vh);
      expect(result.rect.height, where).toBeGreaterThanOrEqual(44);
      expect(result.hits, `${where}: something covers the button`).toEqual([true, true, true, true, true]);
      expect(result.scrollW, `${where}: sideways scroll`).toBeLessThanOrEqual(result.vw);
    };

    await check('at the top');
    if (width === 360) {
      const notice = page.locator('.action-notice');
      await page.evaluate(() => {
        const el = document.createElement('span');
        el.className = 'action-notice';
        el.dataset.notice = 'This route could not be saved.';
        el.dataset.error = 'true';
        document.querySelector('main.screen')!.append(el);
      });
      await expect.poll(async () => {
        const banner = (await page.locator('.update-bar').boundingBox())!;
        return (await notice.boundingBox())!.y - banner.y - banner.height;
      }).toBeGreaterThanOrEqual(8);
      await check('with an action notice');
    }
    // Make the page long enough to scroll, then scroll well down.
    await page.evaluate(() => { const pad = document.createElement('div'); pad.style.height = '3000px'; document.querySelector('main.screen')!.append(pad); });
    await page.evaluate(() => window.scrollTo(0, 400));
    await check('scrolled');
    await page.evaluate(() => window.scrollTo(0, document.documentElement.scrollHeight));
    await check('scrolled to the end');
  });
}

for (const [width, height] of [[360, 640], [1280, 720]] as [number, number][]) {
  test(`[UPDATE-BAR-VISIBLE] ${width} x ${height}: on a screen with the back bar the two do not overlap, and the tabs stay reachable`, async ({ page }) => {
    await page.setViewportSize({ width, height });
    await fakeWaitingWorker(page);
    app = await loadApp(page);
    await page.goto(`${app.origin}/#/tools/tyre`);
    await expect(page.getByRole('button', { name: PROMPT, exact: true })).toBeVisible();
    await page.evaluate(() => { const pad = document.createElement('div'); pad.style.height = '3000px'; document.querySelector('main.screen')!.append(pad); });
    await page.evaluate(() => window.scrollTo(0, 600));
    await page.waitForTimeout(400);
    const r = await page.evaluate((name) => {
      const btn = [...document.querySelectorAll('button')].find((b) => b.textContent === name)!.getBoundingClientRect();
      const bar = document.querySelector('.update-bar')!.getBoundingClientRect();
      const back = document.querySelector('.wf-bar')?.getBoundingClientRect();
      const tabs = [...document.querySelectorAll('.tab')].map((t) => {
        const b = t.getBoundingClientRect();
        const hit = document.elementFromPoint(b.left + b.width / 2, b.top + b.height / 2);
        return t === hit || t.contains(hit);
      });
      return { btnTop: btn.top, barBottom: bar.bottom, backTop: back?.top ?? null, backBottom: back?.bottom ?? null, backAway: document.querySelector('.wf-bar')?.classList.contains('wf-bar-away'), tabs };
    }, PROMPT);
    expect(r.btnTop).toBeGreaterThanOrEqual(0);
    expect(r.tabs).toEqual([true, true, true, true]);
    // The back bar, when it shows, starts at or below the update bar's lower edge; when it has slid away it is hidden behind it.
    if (r.backTop !== null && !r.backAway) expect(r.backTop).toBeGreaterThanOrEqual(r.barBottom - 1);
  });
}

// With a note showing (two or three sentences, en.ts appUpdateNotSaved) the bar is much taller than one line: the back bar and a focused field
// must still sit below it, not under it (review of PR 105).
const NOTE = 'Your data could not be saved on this device, so the update was not applied. Export it, then try again.';
for (const [width, height] of [[320, 640], [360, 640], [1280, 720]] as [number, number][]) {
  for (const route of ['tools/tyre', 'ahead', 'trip', 'you']) {
    test(`[UPDATE-BAR-NOTE] ${width} x ${height} #/${route}: with a note showing, the back link and a focused field are not under the update bar`, async ({ page }) => {
      await page.setViewportSize({ width, height });
      await fakeWaitingWorker(page);
      app = await loadApp(page);
      await page.goto(`${app.origin}/#/${route}`);
      await expect(page.getByRole('button', { name: PROMPT, exact: true })).toBeVisible();
      if (route === 'tools/tyre') await expect(page.locator('.wf-bar-app a')).toBeVisible(); // the tool loads lazily: add the probes after it
      await page.evaluate((note) => {
        const p = document.createElement('p'); p.setAttribute('role', 'status'); p.textContent = note; document.querySelector('.update-bar')!.append(p);
        const pad = document.createElement('div'); pad.style.height = '3000px'; document.querySelector('main.screen')!.append(pad);
        const input = document.createElement('input'); input.id = 'probe-field'; input.setAttribute('aria-label', 'probe');
        input.style.cssText = 'position:absolute;left:16px;top:1020px;height:30px;width:100px'; document.body.style.position = 'relative'; document.body.append(input);
      }, NOTE);
      await page.waitForTimeout(300);
      await page.evaluate(() => window.scrollTo(0, 1000));
      await page.waitForTimeout(300);
      await page.evaluate(() => window.scrollTo(0, 960)); // a short scroll up brings the back bar back
      await page.waitForTimeout(500);
      // The back bar slides in over 0.2 s (slower on a throttled phone): poll until it has settled, then it must be the hit target.
      const linkState = (): Promise<boolean | null> => page.evaluate(() => {
        const link = document.querySelector('.wf-bar-app a') as HTMLElement | null;
        if (!link || document.querySelector('.wf-bar')?.classList.contains('wf-bar-away')) return null;
        const b = link.getBoundingClientRect(); const top = document.elementFromPoint(b.left + b.width / 2, b.top + b.height / 2);
        return top === link || link.contains(top);
      });
      const hasBackBar = await page.evaluate(() => document.querySelector('.wf-bar-app a') !== null);
      if (hasBackBar) await expect.poll(linkState, { message: 'the back link is covered (or the back bar never came back) ' + JSON.stringify(await page.evaluate(() => ({ cls: document.querySelector('.wf-bar')?.className, y: scrollY, top: document.querySelector('.wf-bar')?.getBoundingClientRect().top, upd: document.querySelector('.update-bar')?.getBoundingClientRect().bottom, v: getComputedStyle(document.documentElement).getPropertyValue('--wf-update-h') }))), timeout: 5000 }).toBe(true);
      await page.evaluate(() => (document.getElementById('probe-field') as HTMLElement).focus());
      await page.waitForTimeout(500);
      const field = await page.evaluate(() => {
        const f = document.getElementById('probe-field')!.getBoundingClientRect();
        const bar = document.querySelector('.update-bar')!.getBoundingClientRect();
        return { top: f.top, barBottom: bar.bottom };
      });
      expect(field.top, 'the focused field is under the update bar').toBeGreaterThanOrEqual(field.barBottom - 1);
    });
  }
}
