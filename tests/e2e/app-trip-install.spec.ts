import { expect, test } from '@playwright/test';
import { loadApp, removeBuilds, type LoadedApp } from './helpers.ts';

let app: LoadedApp | undefined;
test.afterEach(async () => { await app?.close(); app = undefined; });
test.afterAll(() => removeBuilds());

test('[TRIP-INSTALL-TOP] Trip offers install help beside the theme, switches to a real prompt and hides after installation', async ({ page }) => {
  app = await loadApp(page, { launch: true, path: '/#/trip' });
  const button = page.locator('.trip-install');
  await expect(button).toHaveText('Install app');
  await expect(button).toHaveAttribute('lang', 'en');
  const layout = async () => {
    // Trip renders first. The other header controls arrive together in the deferred tab header.
    await expect(page.locator('.theme-btn')).toBeVisible();
    await expect(page.locator('.app-feedback-link')).toBeVisible();
    await expect(page.locator('.trip-language')).toBeVisible();
    const positions = await page.evaluate(() => {
      const rect = (selector: string) => document.querySelector(selector)!.getBoundingClientRect();
      const install = rect('.trip-install'), theme = rect('.theme-btn'), feedback = rect('.app-feedback-link');
      const heading = document.createRange();
      heading.selectNodeContents(document.querySelector('main > h1')!);
      return {
        aligned: Math.abs(install.top - theme.top) <= 1 && install.right < theme.left,
        gap: install.left - heading.getBoundingClientRect().right,
        feedback: feedback.top >= install.bottom || feedback.right <= install.left,
        language: rect('.trip-language').top >= theme.bottom,
        height: install.height, width: document.documentElement.scrollWidth,
      };
    });
    expect(positions.aligned).toBe(true);
    expect(positions.feedback).toBe(true);
    expect(positions.language).toBe(true);
    expect(positions.gap).toBeGreaterThan(0);
    expect(positions.height).toBeGreaterThanOrEqual(44);
    expect(positions.width).toBeLessThanOrEqual(page.viewportSize()!.width);
  };
  await layout();
  await button.click();
  const help = page.getByRole('dialog');
  await expect(help).toContainText('Chrome');
  await page.keyboard.press('Escape');
  await expect(button).toBeFocused();
  await page.locator('button.trip-language').click();
  await expect(button).toHaveText('App installieren');
  await expect(button).toHaveAttribute('lang', 'de');
  for (const width of [320, 360, 1280]) {
    await page.setViewportSize({ width, height: 740 });
    await layout();
  }
  await button.click();
  await expect(help).toContainText('Chrome');
  await help.getByRole('button').click();
  await expect(button).toBeFocused();
  await page.evaluate(() => {
    const offer = Object.assign(new Event('beforeinstallprompt', { cancelable: true }), {
      prompt: async () => { document.body.dataset.prompted = 'yes'; },
    });
    window.dispatchEvent(offer);
  });
  await expect(button).not.toHaveAttribute('aria-haspopup', 'dialog');
  await button.click();
  await expect(page.locator('body')).toHaveAttribute('data-prompted', 'yes');
  await expect(button).toHaveAttribute('aria-haspopup', 'dialog');
  await page.evaluate(() => window.dispatchEvent(new Event('appinstalled')));
  await expect(button).toHaveCount(0);
});

test('[TRIP-INSTALL-TOP] iPhone shows the Safari steps in German, installed view stays clear', async ({ page }) => {
  await page.addInitScript(() => {
    localStorage.setItem('copilot:language:v1', 'de');
    Object.defineProperty(navigator, 'userAgent', { value: 'iPhone' });
    Object.defineProperty(navigator, 'standalone', { value: sessionStorage.getItem('installed') === 'yes' });
  });
  app = await loadApp(page, { launch: true, path: '/#/trip' });
  await page.getByRole('button', { name: 'App installieren' }).click();
  await expect(page.getByRole('dialog')).toContainText('Zum Home-Bildschirm');
  await expect(page.getByRole('dialog')).toHaveAttribute('lang', 'de');
  await page.evaluate(() => sessionStorage.setItem('installed', 'yes'));
  await page.reload({ waitUntil: 'domcontentloaded' });
  await expect(page.locator('.theme-btn')).toBeVisible();
  await expect(page.locator('.trip-install')).toHaveCount(0);
});

test('[TRIP-INSTALL-TOP] Safari on a Mac shows Add to Dock and never asks for a phone installation', async ({ page }) => {
  await page.addInitScript(() => Object.defineProperty(navigator, 'userAgent', { value: 'Macintosh Safari/605.1.15' }));
  app = await loadApp(page, { launch: true, path: '/#/trip' });
  await page.getByRole('button', { name: 'Install app' }).click();
  await expect(page.getByRole('dialog')).toContainText('Add to Dock');
  await expect(page.getByRole('dialog')).not.toContainText('Home Screen');
});
