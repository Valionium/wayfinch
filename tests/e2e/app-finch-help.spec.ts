import { test, expect } from '@playwright/test';
import AxeBuilder from '@axe-core/playwright';
import { loadApp, goOffline, removeBuilds } from './helpers.ts';

test.afterAll(() => removeBuilds());
test.setTimeout(120_000);

test.describe('A stale translation file on first visit', () => {
  test.use({ serviceWorkers: 'block' });
  test('[FINCH-KNOW] reject mixed releases and keep ride questions available', async ({ page }) => {
    await page.route('**/locales/de-gpx.json', async route => {
      const current = await route.fetch();
      // Valid JSON with different bytes. The browser must enforce integrity.
      await route.fulfill({ response: current, body: (await current.text()) + ' ' });
    });
    const app = await loadApp(page);
    try {
      await page.getByRole('button', { name: 'Ask Finch' }).click();
      const panel = page.getByRole('dialog', { name: 'Finch' });
      await panel.getByRole('button', { name: /Finch settings|Finch-Einstellungen/ }).click();
      await panel.getByRole('button', { name: 'Enable Finch' }).click();
      const entry = panel.getByRole('textbox');
      await entry.fill('How do I import a GPX file?');
      await entry.press('Enter');
      await expect(panel.getByRole('log')).toContainText('App help could not load');
      await expect(panel.getByRole('link')).toHaveCount(0);
      await entry.fill('How far?');
      await entry.press('Enter');
      await expect(panel.getByRole('log').locator('p').last()).toContainText('Open a trip');
    } finally { await app.close(); }
  });
});

test.describe('Finch while a tool is loading', () => {
  test.use({ serviceWorkers: 'block' });
  test('[FINCH-UI] a tool finishing after Finch closes leaves focus on the bird', async ({ page }) => {
    const app = await loadApp(page);
    try {
      const bird = page.getByRole('button', { name: 'Ask Finch' });
      for (const [screen, heading] of [['tools/care', '.care-title'], ['tools?learn', '.bl-title'], ['tools?finder', '.bf-title']] as const) {
        let release!: () => void;
        const delay = new Promise<void>(resolve => { release = resolve; });
        const pending = page.waitForRequest('**/assets/ui-*.js');
        await page.route('**/assets/ui-*.js', async route => { await delay; await route.continue(); }, { times: 1 });
        await page.goto(app.origin + '/#/' + screen);
        await pending;
        try {
          await bird.click();
          await expect(page.getByRole('dialog', { name: 'Finch' })).toBeVisible();
          await page.keyboard.press('Escape');
          await expect(bird).toBeFocused();
        } finally { release(); }
        await expect(page.locator(heading)).toBeVisible();
        // Preact runs the tool's initial focus effect after paint.
        await page.evaluate(() => new Promise<void>(resolve => requestAnimationFrame(() => requestAnimationFrame(() => resolve()))));
        await expect(bird).toBeFocused();
      }
    } finally { await app.close(); }
  });
});

test('[FINCH-UI] opening Finch offline keeps reference data and trip editors on demand', async ({ page }) => {
  const app = await loadApp(page);
  try {
    await page.evaluate(async () => { await navigator.serviceWorker.ready; });
    await expect.poll(() => page.evaluate(() => !!navigator.serviceWorker.controller)).toBe(true);
    await goOffline(page);
    const scripts: string[] = [];
    page.on('request', request => scripts.push(new URL(request.url()).pathname));
    const editors = () => scripts.filter(url => /\/assets\/(trip-route|tour-sharing|tour-supplies|tour-records|paint)-/.test(url));
    const reference = () => scripts.filter(url => /\/assets\/en-learn-parts-.*\.json$/.test(url));
    await page.getByRole('button', { name: 'Ask Finch' }).click();
    const panel = page.getByRole('dialog', { name: 'Finch' });
    await panel.getByRole('button', { name: /Finch settings|Finch-Einstellungen/ }).click();
    await panel.getByRole('button', { name: 'Enable Finch' }).click();
    await expect(panel.getByRole('textbox')).toBeVisible();
    expect(editors()).toEqual([]);
    expect(reference()).toEqual([]);
    const ask = async (text: string) => {
      await panel.getByRole('textbox').fill(text);
      await panel.getByRole('textbox').press('Enter');
      await expect(panel.getByRole('log').locator('small').last()).toHaveText(text);
    };
    await ask('How far?');
    expect(reference()).toEqual([]);
    await ask('Where is the tyre pressure tool?');
    await expect(panel.getByRole('link')).toHaveAttribute('href', '#/tools/tyre');
    expect(reference()).toHaveLength(1);
    await ask('How do I import a GPX file?');
    expect(reference()).toHaveLength(1);
    expect(editors()).toEqual([]);
  } finally { await app.close(); }
});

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
    await panel.getByRole('button', { name: /Finch settings|Finch-Einstellungen/ }).click();
    await panel.getByRole('button', { name: de ? 'Finch einschalten' : 'Enable Finch' }).click();
    const field = panel.getByRole('textbox');
    await field.fill(de ? 'Kann ich das auch runterladen?' : 'How do I download it?');
    await field.press('Enter');
    const last = panel.getByRole('log').locator('p').last();
    await expect(last).toContainText(de ? 'Was möchtest du herunterladen?' : 'What would you like to download?');
    await expect(panel.getByRole('link')).toHaveCount(0);
    await expect(panel.getByRole('button', { name: /Finch[- ](M|m)odel/ })).toBeVisible();
    await expect(panel.getByRole('button', { name: /Offline[- ](Tourdaten|trip data)/ })).toBeVisible();
    await panel.getByRole('button', { name: de ? 'Wayfinch-App' : 'Wayfinch app', exact: true }).click();
    await expect(panel.getByRole('link')).toHaveAttribute('href', '#/trip');
    await field.fill(de ? 'Daten exportieren' : 'Where is export?');
    await field.press('Enter');
    await expect(last).toContainText(de ? 'Was möchtest du exportieren?' : 'What would you like to export?');
    await panel.getByRole('button', { name: de ? 'Datensicherung' : 'Full backup', exact: true }).click();
    await expect(panel.getByRole('link')).toHaveAttribute('href', '#/you?transfer');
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
