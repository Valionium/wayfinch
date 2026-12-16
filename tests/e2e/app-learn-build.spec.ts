// How a bike is built, the build-up, in a real browser (design of 14 November 2026, section 4): Back and Next through the steps, each
// adding its parts to the drawing, marked, with its line; the arrow keys; an e-bike's last step; 320 px and both themes (the projects).
import AxeBuilder from '@axe-core/playwright';
import { expect, test } from '@playwright/test';
import type { Page } from '@playwright/test';
import { goOffline, loadApp, removeBuilds } from './helpers.ts';
import type { LoadedApp } from './helpers.ts';

let app: LoadedApp | undefined;
test.afterEach(async () => { await app?.close(); app = undefined; });
test.afterAll(() => removeBuilds());

const drawn = (page: Page, cls: string) => page.locator(`.bl-bike .${cls}`);
const step = (page: Page) => page.locator('.bl-step');

async function openBuild(page: Page): Promise<void> {
  app = await loadApp(page, { launch: true, path: '/#/tools?learn' });
  await page.getByRole('button', { name: 'Build-up' }).click();
  await expect(page.getByRole('button', { name: 'Build-up' })).toHaveAttribute('aria-pressed', 'true');
}

test('[BL-BUILD] Build-up goes frame to saddle with Back and Next, each step adding its parts, marked and named, with how they attach', async ({ page }) => {
  await openBuild(page);
  await expect(step(page)).toHaveText('Step 1 of 7: Frame');
  await expect(page.getByRole('button', { name: 'Back' })).toBeDisabled();
  await expect(drawn(page, 'bk-frame').first()).toBeAttached();
  await expect(drawn(page, 'bk-fork')).toHaveCount(0);
  await expect(drawn(page, 'bk-tyre')).toHaveCount(0);
  // With no fork yet, the dropouts marker must be on the rear stays, never floating at the future front wheel.
  expect(await page.evaluate(() => {
    const stay = document.querySelector<SVGPathElement>('.bl-bike .bk-stays')!;
    const marker = document.querySelector<SVGCircleElement>('.bl-layer .bl-ring.bl-hot')!;
    return stay.isPointInStroke(new DOMPoint(marker.cx.baseVal.value, marker.cy.baseVal.value));
  })).toBe(true);
  await expect(page.locator('.bl-build .bl-part[data-part="down-tube"]')).toBeVisible();
  await page.locator('.bl-build .bl-part[data-part="frame"]').click();
  await expect(page.locator('.bl-links').getByRole('button', { name: 'Dropouts' })).toBeVisible();
  await expect(page.locator('.bl-links').getByRole('button', { name: 'Bottom bracket' })).toHaveCount(0);
  await page.getByRole('button', { name: 'Close part details' }).click();
  // the parts list is Explore's; here the step's own parts
  await expect(page.locator('.bl-list')).toHaveCount(0);
  const next = page.getByRole('button', { name: 'Next' });
  await next.click();
  await expect(step(page)).toHaveText('Step 2 of 7: Fork and headset');
  await expect(drawn(page, 'bk-fork').first()).toBeAttached();
  await expect(page.locator('.bl-line')).toContainText('head tube');
  await next.click();
  await expect(step(page)).toHaveText('Step 3 of 7: Wheels');
  await expect(drawn(page, 'bk-tyre')).toHaveCount(2);
  await expect(page.locator('.bl-line')).toContainText('thru-axle');
  await expect(page.locator('.bl-layer .bl-hot').first()).toBeAttached();
  await expect(page.locator('.bl-label')).toHaveCount(0);
  await page.getByRole('button', { name: 'Labels' }).click();
  await expect(page.locator('.bl-label[data-part="tyre"]')).toBeAttached();
  await expect(drawn(page, 'bk-chain')).toHaveCount(0);
  await next.click();
  await expect(step(page)).toHaveText('Step 4 of 7: Drivetrain');
  await expect(drawn(page, 'bk-chain')).toHaveCount(1);
  await expect(drawn(page, 'bk-rotor')).toHaveCount(0);
  await next.click();
  await expect(step(page)).toHaveText('Step 5 of 7: Brakes');
  await expect(drawn(page, 'bk-rotor')).toHaveCount(2);
  await expect(page.locator('.bl-bike .bl-cable')).toHaveCount(1);
  await expect(drawn(page, 'bk-bar')).toHaveCount(0);
  await next.click();
  await expect(step(page)).toHaveText('Step 6 of 7: Cockpit');
  await expect(drawn(page, 'bk-bar')).toHaveCount(1);
  await expect(drawn(page, 'bk-saddle')).toHaveCount(0);
  await next.click();
  await expect(step(page)).toHaveText('Step 7 of 7: Saddle and seatpost');
  await expect(drawn(page, 'bk-saddle')).toHaveCount(1);
  await expect(page.locator('.bl-built')).toBeVisible();
  // a part of the step: its words, as in Explore
  await page.locator('.bl-build .bl-part[data-part="seat-clamp"]').click();
  await expect(page.locator('.bl-name')).toHaveText('Seat clamp');
  await page.getByRole('button', { name: 'Start again' }).click();
  await expect(step(page)).toHaveText('Step 1 of 7: Frame');
  await expect(page.locator('[aria-live="polite"]')).toHaveText(/^Step 1 of 7: Frame\. The frame comes first/);
  // Explore again: the whole bike and the list
  await page.getByRole('button', { name: 'Explore' }).click();
  await expect(drawn(page, 'bk-saddle')).toHaveCount(1);
  await expect(page.locator('.bl-list')).toBeVisible();
});

test('[BL-TAKE-APART] the completed e-bike can be taken apart in reverse and built again', async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 640 });
  await openBuild(page);
  await page.getByLabel('Bike to show').selectOption('ebike');
  const next = page.locator('.bl-next');
  const back = page.locator('.bl-back');
  for (let i = 0; i < 7; i++) await next.click();
  const takeApart = page.getByRole('button', { name: 'Take the bike apart' });
  await expect(takeApart).toBeVisible();
  await takeApart.click();
  await expect(next).toBeFocused();
  await expect(back).toBeDisabled();
  await expect(step(page)).toHaveText('Take-apart step 1 of 8: Motor, battery and display');
  await expect(drawn(page, 'bk-motor').first()).toBeAttached();
  await expect(page.locator('.bl-line')).toHaveCount(0);
  await next.click();
  await expect(step(page)).toHaveText('Take-apart step 2 of 8: Saddle and seatpost');
  await expect(drawn(page, 'bk-motor')).toHaveCount(0);
  await back.click();
  await expect(drawn(page, 'bk-motor').first()).toBeAttached();
  await expect(next).toBeFocused();
  for (let i = 0; i < 7; i++) await next.press('ArrowRight');
  await expect(step(page)).toHaveText('Take-apart step 8 of 8: Frame');
  await expect(drawn(page, 'bk-fork')).toHaveCount(0);
  await expect(drawn(page, 'bk-tyre')).toHaveCount(0);
  await expect(page.getByText('Only the frame remains.')).toBeVisible();
  await page.getByRole('button', { name: 'Build again' }).click();
  await expect(step(page)).toHaveText('Step 1 of 8: Frame');
  await expect(page.locator('.bl-line')).toContainText('frame comes first');
  await expect(next).toBeFocused();
});

test('[BL-TAKE-APART] German instructions still work offline, from the fitted bike to the frame', async ({ page }) => {
  test.skip(!['app-phone', 'app-phone-light'].includes(test.info().project.name), 'narrow phone in both themes');
  await page.setViewportSize({ width: 320, height: 640 });
  await page.addInitScript(() => localStorage.setItem('copilot:language:v1', 'de'));
  app = await loadApp(page, { launch: true });
  await page.evaluate(async () => { await navigator.serviceWorker.ready; });
  await expect.poll(() => page.evaluate(() => navigator.serviceWorker.controller !== null)).toBe(true);
  await goOffline(page);
  await page.goto(app.origin + '/#/tools?learn', { waitUntil: 'domcontentloaded' });
  await page.getByRole('button', { name: 'Aufbau', exact: true }).click();
  await expect(step(page)).toHaveText('Schritt 1 von 7: Rahmen');
  for (let i = 0; i < 6; i++) await page.getByRole('button', { name: 'Weiter', exact: true }).click();
  await page.getByRole('button', { name: 'Fahrrad zerlegen' }).click();
  await expect(step(page)).toHaveText(/^Zerlegen, Schritt 1 von 7:/);
  const remove = page.getByRole('button', { name: 'Diese Teile entfernen' });
  await expect(remove).toBeFocused();
  for (let i = 0; i < 6; i++) await remove.click();
  await expect(step(page)).toHaveText('Zerlegen, Schritt 7 von 7: Rahmen');
  await expect(page.getByRole('button', { name: 'Wieder aufbauen' })).toBeVisible();
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
});

test('[BL-BUILD-PHONE] stepping keeps the picture, explanation and Next together above the phone navigation', async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 640 });
  await openBuild(page);
  const next = page.locator('.bl-next');
  for (let i = 0; i < 4; i++) {
    await next.click();
    await expect(page.locator('.bl-canvas')).toBeInViewport({ ratio: 0.9 });
    await expect(page.locator('.bl-line')).toBeInViewport({ ratio: 1 });
    await expect.poll(() => page.evaluate(() => document.querySelector('.bl-next')!.getBoundingClientRect().bottom
      <= document.querySelector('nav.tabs')!.getBoundingClientRect().top)).toBe(true);
  }
});

test('[BL-PHONE] 320 px at double text fits each mode, even with a long bike type and part names', async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 640 });
  app = await loadApp(page, { launch: true, path: '/#/tools?learn=full' });
  await page.evaluate(() => { document.documentElement.style.fontSize = '200%'; });
  await page.getByRole('button', { name: 'Expand all' }).click();
  await page.locator('.bl-part[data-part="bottom-bracket"]').click();
  for (const mode of ['Explore', 'Build-up', 'How it works']) {
    if (mode !== 'Explore') {
      await page.getByRole('button', { name: mode, exact: true }).click();
      await page.locator('.bl-next').click();
    }
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(320);
    expect(await page.locator('.bl button:visible').evaluateAll((buttons) =>
      buttons.filter((b) => b.scrollWidth > b.clientWidth + 1).map((b) => b.textContent))).toEqual([]);
  }
});

test('[BL-BUILD] the arrow keys turn the steps while the focus is in the build-up; an e-bike has its motor step, and leaving it falls back to the last step', async ({ page }) => {
  await openBuild(page);
  await page.getByLabel('Bike to show').selectOption('ebike');
  await expect(step(page)).toHaveText('Step 1 of 8: Frame');
  await page.getByRole('button', { name: 'Next' }).focus();
  await page.keyboard.press('ArrowRight');
  await page.keyboard.press('ArrowRight');
  await expect(step(page)).toHaveText('Step 3 of 8: Wheels');
  await page.keyboard.press('ArrowLeft');
  await expect(step(page)).toHaveText('Step 2 of 8: Fork and headset');
  for (let n = 0; n < 6; n += 1) await page.keyboard.press('ArrowRight');
  await expect(step(page)).toHaveText('Step 8 of 8: Motor, battery and display');
  await expect(drawn(page, 'bk-battery')).toHaveCount(1);
  await expect(drawn(page, 'bk-motor')).toHaveCount(1);
  // a further arrow stays on the last step; Next there starts again
  await page.keyboard.press('ArrowRight');
  await expect(step(page)).toHaveText('Step 8 of 8: Motor, battery and display');
  await page.getByLabel('Bike to show').selectOption('city');
  await expect(step(page)).toHaveText('Step 7 of 7: Saddle and seatpost');
  // the city bike's own drivetrain line
  for (let n = 0; n < 3; n += 1) await page.getByRole('button', { name: 'Back' }).click();
  await expect(step(page)).toHaveText('Step 4 of 7: Drivetrain');
  await expect(page.locator('.bl-line')).toContainText('hub gears');
});

test('[BL-BUILD-PHONE] Build-up at 320 px and in this project\'s size and theme: no sideways scroll, 44 px targets, nothing axe objects to', async ({ page }) => {
  await openBuild(page);
  if ((page.viewportSize()?.width ?? 0) < 600) await page.setViewportSize({ width: 320, height: 640 });
  for (let n = 0; n < 3; n += 1) await page.getByRole('button', { name: 'Next' }).click();
  await expect(step(page)).toHaveText('Step 4 of 7: Drivetrain');
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
  const small = await page.evaluate(() => [...document.querySelectorAll('.bl button, .bl select, .bl a')]
    .filter((e) => (e as HTMLElement).offsetParent !== null).map((e) => e.getBoundingClientRect())
    .filter((r) => r.height < 44 || r.width < 44).length);
  expect(small).toBe(0);
  const results = await new AxeBuilder({ page }).include('.bl').analyze();
  expect(results.violations.map((v) => v.id)).toEqual([]);
});

test('[BL-FOCUS] Back that reaches the first step, by a press or the arrow key, hands the focus to Next, never to the page', async ({ page }) => {
  await openBuild(page);
  const back = page.getByRole('button', { name: 'Back' });
  const next = page.getByRole('button', { name: 'Next' });
  await next.click();
  await next.click();
  await back.focus();
  await page.keyboard.press('Enter');
  await page.keyboard.press('Enter');
  await expect(step(page)).toHaveText('Step 1 of 7: Frame');
  await expect(back).toBeDisabled();
  await expect(next).toBeFocused();
  await next.click();
  await back.focus();
  await page.keyboard.press('ArrowLeft');
  await expect(step(page)).toHaveText('Step 1 of 7: Frame');
  await expect(next).toBeFocused();
  expect(await page.evaluate(() => document.activeElement !== document.body && document.activeElement !== null)).toBe(true);
});
