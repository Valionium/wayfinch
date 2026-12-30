import { test, expect } from '@playwright/test';
import AxeBuilder from '@axe-core/playwright';
import { loadApp, goOffline, removeBuilds } from './helpers.ts';

test.afterAll(() => removeBuilds());
test.setTimeout(120_000);

for (const de of [true, false]) test('[FINCH-UI] app questions without a trip, navigation and standalone pages ' + (de ? 'DE' : 'EN'), async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 660 });
  await page.addInitScript(lang => localStorage.setItem('copilot:language:v1', lang), de ? 'de' : 'en');
  const app = await loadApp(page);
  try {
    await page.evaluate(async () => { await navigator.serviceWorker.ready; });
    await expect.poll(() => page.evaluate(() => !!navigator.serviceWorker.controller)).toBe(true);
    await goOffline(page);
    const open = page.getByRole('button', { name: de ? 'Finch fragen' : 'Ask Finch' });
    const panel = page.getByRole('dialog', { name: 'Finch' });
    await expect(open).toBeInViewport();
    await open.click();
    await panel.getByRole('button', { name: de ? 'Finch einschalten' : 'Enable Finch' }).click();
    const field = panel.getByRole('textbox');
    await field.fill(de ? 'Wie kann ich eine GPX Datei importieren?' : 'How do I load a GPX file?');
    await field.press('Enter');
    await expect(panel.getByRole('log')).toContainText('GPX');
    await expect(panel.getByRole('log').locator('p').last()).toContainText(de ? 'Tour' : 'Trip');
    await field.fill(de ? 'Wo ist der Reifendruckrechner?' : 'Where can I find the tyre pressure tool?');
    await field.press('Enter');
    const link = panel.getByRole('link');
    await expect(link).toHaveAttribute('href', '#/tools/tyre');
    await expect(panel.getByRole('checkbox')).toHaveCount(0);
    expect((await new AxeBuilder({ page }).include('[data-finch]').analyze()).violations.map(v => v.id)).toEqual([]);
    await link.click();
    await expect(page).toHaveURL(/#\/tools\/tyre$/);
    await expect(panel).toHaveCount(0);
    for (const screen of ['tools/tyre', 'tools/care', 'tools?learn', 'tools?finder', 'tools', 'you', 'ahead', 'trip']) {
      await page.goto(app.origin + '/#/' + screen);
      await expect(open).toHaveCount(1);
      await expect(open).toBeInViewport();
      await open.click();
      await expect(field).toBeVisible();
      await expect(panel.getByRole('log').locator('small')).toHaveCount(0);
      expect(await panel.evaluate(el => el.scrollWidth <= el.clientWidth)).toBe(true);
      await page.keyboard.press('Escape');
      await expect(open).toBeFocused();
    }
    for (const path of ['/tools/bags/', '/tools/feedback/', '/tools/bags/#gear-advisor&back=tools', '/legal/privacy/']) {
      await page.goto(app.origin + path);
      await expect(open).toBeVisible();
      await open.click();
      const frame = page.frameLocator('iframe[data-finch-frame]');
      await expect(frame.getByRole('textbox')).toBeVisible();
      await frame.getByRole('button', { name: de ? 'Schließen' : 'Close', exact: true }).click();
      await expect(open).toBeFocused();
      await expect(page).toHaveURL(app.origin + path);
    }
    await page.goto(app.origin + '/tools/bags/#gear-library');
    const gear = page.locator('#gearDialog');
    await gear.getByRole('button', { name: de ? 'Finch fragen' : 'Ask Finch' }).click({ timeout: 10000 });
    const frame = page.frameLocator('iframe[data-finch-frame]');
    await frame.getByRole('button', { name: de ? 'Was kann ich hier tun?' : 'What can I do here?' }).click();
    await expect(frame.getByRole('log')).toContainText(de ? 'Meine Ausrüstung' : 'My gear');
    await frame.getByRole('textbox').press('Escape');
    await expect(gear).toBeVisible();
    await page.goto(app.origin + '/#/you');
    await page.goto(app.origin + '/tools/bags/#bike-details=new&back=you');
    const bike = page.locator('#bikeDetailsBox');
    await expect(bike).toBeVisible();
    const size = bike.locator('#fitSizeChips [data-size="M"]');
    await expect(size).toBeVisible();
    await size.click();
    await expect(size).toHaveAttribute('aria-pressed', 'true');
    await bike.getByRole('button', { name: de ? 'Finch fragen' : 'Ask Finch' }).click();
    await frame.getByRole('button', { name: de ? 'Was kann ich hier tun?' : 'What can I do here?' }).click();
    await expect(frame.getByRole('log')).toContainText(de ? 'Speichern' : 'Save');
    await frame.getByRole('textbox').press('Escape');
    await expect(page.locator('iframe[data-finch-frame]')).toHaveCount(0);
    await expect(size).toBeVisible();
    await expect(size).toHaveAttribute('aria-pressed', 'true');
  } finally { await app.close(); }
});
