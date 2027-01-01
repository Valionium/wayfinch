import { test, expect } from '@playwright/test';
import { loadApp, removeBuilds } from './helpers.ts';

test.afterAll(() => removeBuilds());
test.setTimeout(110_000);

for (const de of [true, false]) test('[FINCH-UI] the bird stays above the tabs when the five-second invitation closes ' + (de ? 'DE' : 'EN'), async ({ page }) => {
  await page.setViewportSize({ width: 360, height: 740 });
  await page.emulateMedia({ colorScheme: de ? 'light' : 'dark', reducedMotion: 'reduce' });
  await page.addInitScript(lang => localStorage.setItem('copilot:language:v1', lang), de ? 'de' : 'en');
  await page.clock.install({ time: new Date('2027-01-02T10:00:00Z') });
  await page.clock.pauseAt(new Date('2027-01-02T10:01:00Z'));
  const app = await loadApp(page, { launch: true, path: '/#/trip' });
  try {
    const bird = page.getByRole('button', { name: de ? 'Finch fragen' : 'Ask Finch', exact: true });
    const bubble = page.locator('.wf-float span');
    const above = () => bird.evaluate(el => {
      const r = el.getBoundingClientRect();
      return r.bottom < document.querySelector('.tabs')!.getBoundingClientRect().top &&
        r.right < innerWidth && r.right > innerWidth - 40 && r.height >= 44 && r.width >= 44 &&
        el.contains(document.elementFromPoint(r.x + r.width / 2, r.y + r.height / 2));
    });
    await expect(bubble).toHaveText(de ? 'Frag Finch · KI-Hilfe' : 'Ask Finch AI');
    await expect(bubble).toBeVisible();
    expect(await bubble.evaluate(el => el.closest('button'))).toBeNull();
    await expect(bird).toHaveAccessibleName(de ? 'Finch fragen' : 'Ask Finch');
    expect(await above()).toBe(true);
    expect(await bubble.evaluate(el => getComputedStyle(el).touchAction)).toContain('pan-y');
    await page.clock.fastForward(4999);
    await expect(bubble).toBeVisible();
    await page.clock.fastForward(1);
    await expect(bubble).toBeHidden();
    await page.clock.resume();
    for (const screen of ['tools', 'you', 'ahead', 'trip']) {
      await page.goto(app.origin + '/#/' + screen);
      await page.evaluate(() => window.scrollTo(0, document.body.scrollHeight));
      await expect.poll(above).toBe(true);
      await expect(bubble).toBeHidden();
      await bird.click({ trial: true });
    }
    await page.reload();
    await expect(bubble).toBeVisible();
    const r = (await bubble.boundingBox())!;
    const drag = async (dx: number) => {
      await page.mouse.move(r.x + 14, r.y + 16);
      await page.mouse.down();
      await page.mouse.move(r.x + 14 + dx, r.y + 18, { steps: 4 });
    };
    await drag(-12);
    await page.mouse.up();
    await expect(bubble).toBeVisible();
    await drag(70);
    expect((await bubble.boundingBox())!.x).toBeGreaterThan(r.x + 45);
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(360);
    await page.mouse.up();
    await expect(bubble).toBeHidden();
    await expect(page.locator('[data-finch]')).toHaveCount(0);
    expect(await above()).toBe(true);
    await page.reload();
    await expect(bubble).toBeVisible();
    await bird.click();
    await expect(page.locator('[data-finch]')).toBeVisible();
    const settings = page.getByRole('button', { name: de ? 'Finch-Einstellungen' : 'Finch settings' });
    const preference = page.getByRole('switch', { name: de ? /Sprechblase/ : /speech bubble/ });
    await settings.click();
    await expect(preference).toBeChecked();
    await preference.click();
    await expect(preference).not.toBeChecked();
    await page.keyboard.press('Escape');
    await expect(bird).toBeFocused();
    await expect(bubble).toBeHidden();
    await page.reload();
    await expect(bird).toBeVisible();
    await expect(bubble).toBeHidden();
    await page.goto(app.origin + '/tools/bags/');
    await expect(bird).toBeVisible();
    await expect(bubble).toBeHidden();
    await page.goto(app.origin + '/#/trip');
    await bird.click();
    await settings.click();
    await expect(preference).not.toBeChecked();
    await preference.click();
    await page.reload();
    await expect(bubble).toBeVisible();
    await page.setViewportSize({ width: 1200, height: 760 });
    await expect.poll(() => bird.evaluate(el => {
      const r = el.getBoundingClientRect();
      return r.right > innerWidth - 40 && r.bottom > innerHeight - 40;
    })).toBe(true);
  } finally { await app.close(); }
});

test('[FINCH-UI] touch swipe dismisses only the invitation and a new launch slides it away automatically', async ({ page }) => {
  await page.setViewportSize({ width: 360, height: 720 });
  await page.emulateMedia({ reducedMotion: 'no-preference' });
  const app = await loadApp(page);
  try {
    const bubble = page.locator('.wf-float span');
    await expect(bubble).toBeVisible();
    const rect = (await bubble.boundingBox())!;
    const touch = await page.context().newCDPSession(page);
    const x = Math.round(rect.x + 10), y = Math.round(rect.y + 20);
    await touch.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x, y }] });
    for (let dx = 5; dx <= 65; dx += 5)
      await touch.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: [{ x: x + dx, y }] });
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(360);
    await touch.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
    await expect(bubble).toBeHidden({ timeout: 2200 });
    await expect(page.locator('[data-finch]')).toHaveCount(0);
    // A native fling can swallow the following tap, even after the
    // animation ended. A mouse click would not expose this.
    const bird = (await page.getByRole('button', { name: 'Ask Finch', exact: true }).boundingBox())!;
    const tap = { x: Math.round(bird.x + bird.width / 2), y: Math.round(bird.y + bird.height / 2) };
    await touch.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [tap] });
    await touch.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
    await expect(page.locator('[data-finch]')).toBeVisible({ timeout: 2500 });
    await page.keyboard.press('Escape');
    await page.reload();
    await expect(bubble).toBeVisible();
    await bubble.evaluate(el => el.addEventListener('animationstart', e => {
      if ((e as AnimationEvent).animationName === 'wf-fly') el.dataset.flew = 'yes';
    }));
    await expect(bubble).toHaveAttribute('data-flew', 'yes', { timeout: 8000 });
    await expect(bubble).toBeHidden();
    await page.getByRole('button', { name: 'Ask Finch', exact: true }).click();
    await expect(page.locator('[data-finch]')).toBeVisible();
  } finally { await app.close(); }
});

test('[FINCH-UI] a vertical touch over the invitation scrolls Trip without opening Finch', async ({ page }) => {
  await page.setViewportSize({ width: 360, height: 600 });
  const app = await loadApp(page, { path: '/#/trip', launch: true });
  try {
    const bubble = page.locator('.wf-float span');
    await expect(bubble).toBeVisible();
    const rect = (await bubble.boundingBox())!;
    const touch = await page.context().newCDPSession(page);
    const x = Math.round(rect.x + 18), y = Math.round(rect.y + 20);
    await touch.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x, y }] });
    for (let dy = 6; dy <= 90; dy += 6)
      await touch.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: [{ x: x + 1, y: y - dy }] });
    await touch.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
    await expect.poll(() => page.evaluate(() => window.scrollY)).toBeGreaterThan(15);
    await expect(bubble).toBeVisible();
    await expect(page.locator('[data-finch]')).toHaveCount(0);
  } finally { await app.close(); }
});

test('[FINCH-UI] Finch remains tappable inside the bag planner guide and explanations', async ({ page }) => {
  await page.setViewportSize({ width: 360, height: 720 });
  const app = await loadApp(page, { launch: true, path: '/tools/bags/' });
  try {
    const ask = page.getByRole('button', { name: 'Ask Finch', exact: true });
    await expect(ask).toBeInViewport();
    await page.locator('#walkthroughOpen:visible, #walkthroughStart:visible').first().click();
    const guide = page.locator('#walkthroughBox');
    await expect(guide).toBeVisible();
    await guide.getByRole('button', { name: 'Ask Finch' }).click({ timeout: 5000 });
    const frame = page.frameLocator('iframe[data-finch-frame]');
    await frame.getByRole('textbox').press('Escape');
    await expect(guide).toBeVisible();
    await guide.locator('#walkthroughClose').click();
    await page.locator('.info-button:visible').first().click({ timeout: 8000 });
    const explanation = page.locator('#calculationInfoBox');
    await explanation.getByRole('button', { name: 'Ask Finch' }).click({ timeout: 5000 });
    await frame.getByRole('textbox').press('Escape');
    await expect(explanation).toBeVisible();
    await explanation.locator('#calculationInfoClose').click();
    await ask.click({ trial: true });
  } finally { await app.close(); }
});
