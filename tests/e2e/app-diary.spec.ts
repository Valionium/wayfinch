import AxeBuilder from '@axe-core/playwright';
import { expect, test } from '@playwright/test';
import { goOffline, loadApp, preparedTrip, removeBuilds } from './helpers.ts';

test.afterAll(() => removeBuilds());
test.setTimeout(120_000);

for (const mode of ['times', 'removal']) test('[TRIP-RECAP] an open yearbook follows ' + mode, async ({ page }) => {
  await page.clock.setFixedTime(new Date('2026-06-11T11:00:00Z'));
  const app = await loadApp(page, { launch: true, path: '/#/trip' });
  try {
    await preparedTrip(page, 'heidelberg-strasbourg', { departureDate: '2026-06-10', nights: 1 });
    await page.reload({ waitUntil: 'domcontentloaded' });
    const journal = page.locator('[data-journal]');
    await journal.locator('summary').click();
    await journal.getByRole('button', { name: 'Add a day' }).click();
    await journal.getByLabel('Highlight of the day').fill('Riverside');
    await journal.getByLabel('Ridden (km)').fill('60');
    await journal.getByLabel('Ascent (m)').fill('250');
    await journal.locator('textarea').fill('Personal ticket');
    await journal.getByRole('button', { name: 'Save entry' }).click();
    await expect(journal.locator('article')).toContainText('Riverside');
    if (mode === 'removal') {
      const finish = page.locator('[data-trip-recap]');
      await finish.locator('summary').click();
      await finish.getByRole('button', { name: 'Finish trip' }).click();
      await finish.getByRole('button', { name: 'Save and finish' }).click();
      await expect(page.locator('[data-trip-finished]')).toBeVisible();
    }
    const library = page.locator('[data-library]');
    await library.getByRole('button', { name: 'Saved trips', exact: true }).click();
    await library.getByText('Year in review', { exact: true }).click();
    const sheet = page.locator('.diary');
    await sheet.getByRole('checkbox').check();
    await expect(sheet).toContainText('Personal ticket');
    if (mode === 'removal') {
      await page.locator('.tour-entry').click();
      await library.getByRole('button', { name: 'Remove from Saved trips' }).click();
      await library.getByRole('button', { name: 'Remove saved copy' }).click();
      await expect(library).toContainText('Trip removed');
      await expect(library).not.toContainText('Personal ticket');
      await expect(library).toContainText('Add your first day');
    } else {
      const pace = page.locator('[data-personal-pace]');
      await pace.locator(':scope > summary').click();
      await pace.getByRole('button', { name: 'Log riding time' }).click();
      await pace.locator('select').selectOption('2026-06-11');
      await pace.getByLabel('Hours').fill('3');
      await pace.getByLabel('Minutes').fill('0');
      await pace.getByRole('button', { name: 'Save', exact: true }).click();
      await expect(pace).toContainText('Riding time saved');
      await expect(sheet).toContainText('20 km/h');
    }
  } finally { await app.close(); }
});

test('[FINCH-KNOW] Finch opens the yearbook without an active trip or enabling private pages', async ({ page }) => {
  const app = await loadApp(page);
  try {
    await page.getByRole('button', { name: 'Ask Finch' }).click();
    const panel = page.getByRole('dialog', { name: 'Finch' });
    await panel.getByRole('button', { name: /Finch settings|Finch-Einstellungen/ }).click();
    await panel.getByRole('button', { name: 'Enable Finch' }).click();
    await panel.getByRole('textbox').fill('How can I print my journal?');
    await panel.getByRole('textbox').press('Enter');
    await expect(panel.getByRole('log')).toContainText('PDF');
    await panel.getByRole('link', { name: /Open section/ }).click();
    await expect(page.getByText('Year in review', { exact: true })).toBeFocused();
    await expect(page.locator('[data-library]')).toContainText('Add your first day');
    await expect(page.locator('.diary img')).toHaveCount(0);
  } finally { await app.close(); }
});

for (const de of [true, false]) test('[TRIP-RECAP] annual diary, optional photos, private print and year change offline ' + (de ? 'DE' : 'EN'), async ({ page }) => {
  const t = (en: string, german: string) => de ? german : en;
  await page.clock.setFixedTime(new Date('2026-06-11T11:00:00Z'));
  if (de) await page.addInitScript(() => localStorage.setItem('copilot:language:v1', 'de'));
  const app = await loadApp(page, { launch: true, path: '/#/trip' });
  try {
    await preparedTrip(page, 'heidelberg-strasbourg', { departureDate: '2026-06-10', nights: 1 });
    await page.evaluate(() => navigator.serviceWorker.ready.then(() => undefined));
    await page.reload({ waitUntil: 'domcontentloaded' });
    await expect.poll(() => page.evaluate(() => !!navigator.serviceWorker.controller)).toBe(true);
    await goOffline(page);
    const journal = page.locator('[data-journal]');
    await journal.locator('summary').click();
    for (const earlier of [true, false]) {
      await journal.getByRole('button', { name: t('Add a day', 'Tag eintragen') }).click();
      await journal.locator('input[type=date]').fill(earlier ? '2025-11-03' : '2026-06-11');
      await journal.getByLabel(t('Highlight of the day', 'Höhepunkt des Tages')).fill(earlier ? 'Taunus' : 'Rhein');
      await journal.locator('textarea').fill(earlier ? 'Autumn' : 'PrivateRiver <img src=outside> memory');
      await journal.getByLabel(t('Ridden (km)', 'Gefahren (km)')).fill(earlier ? '10' : '63,4');
      await journal.getByLabel(t('Ascent (m)', 'Anstieg (m)')).fill('780');
      if (!earlier) {
        const image = await page.evaluate(() => {
          const canvas = document.createElement('canvas');
          const ctx = canvas.getContext('2d')!;
          ctx.fillStyle = '#735533';
          ctx.fillRect(0, 0, canvas.width, canvas.height);
          return canvas.toDataURL().split(',')[1]!;
        });
        await journal.locator('input[type=file]').setInputFiles({ name: 'memory.png', mimeType: 'image/png', buffer: Buffer.from(image, 'base64') });
        await expect(journal.locator('form img')).toBeVisible();
      }
      await journal.getByRole('button', { name: t('Save entry', 'Eintrag speichern') }).click();
      await expect(journal.locator('form')).toHaveCount(0);
    }
    await page.locator('[data-library]').getByRole('button', { name: t('Saved trips', 'Gespeicherte Reisen'), exact: true }).click();
    const sheet = page.locator('.diary');
    await page.getByText(t('Year in review', 'Jahresrückblick'), { exact: true }).click({ timeout: 5000 });
    await expect(sheet).toContainText(t('63.4 km', '63,4 km'));
    await expect(sheet).toContainText('Rhein');
    await expect(sheet).not.toContainText('Taunus');
    await expect(sheet).not.toContainText('PrivateRiver');
    await expect(sheet.locator('img')).toHaveCount(0);
    await expect(sheet.locator('svg path').first()).toHaveAttribute('d', /M.*L/);
    const include = sheet.getByRole('checkbox');
    await include.check();
    await expect(sheet).toContainText('PrivateRiver <img src=outside> memory');
    await expect(sheet.locator('img')).toHaveCount(1);
    await expect.poll(() => sheet.locator('img').evaluate((x: HTMLImageElement) => x.naturalWidth)).toBeGreaterThan(0);
    expect((await new AxeBuilder({ page }).include('.diary').analyze()).violations.map(v => v.id)).toEqual([]);
    await page.evaluate(() => { window.print = () => { document.title = 'Print selected'; }; });
    await sheet.getByRole('button', { name: /PDF/ }).click();
    await expect(page).toHaveTitle('Print selected');
    await page.emulateMedia({ media: 'print' });
    await expect(sheet.locator('img')).toBeVisible();
    await expect(sheet.locator('article')).toHaveCSS('break-inside', 'avoid');
    await expect(sheet.locator('article')).toHaveCSS('display', 'grid');
    await expect(journal).not.toBeVisible();
    await expect(include).not.toBeVisible();
    await expect(page.locator('.diary')).toContainText('Rhein');
    await page.emulateMedia({ media: 'screen' });
    await sheet.getByLabel(t('Year', 'Jahr'), { exact: true }).selectOption('2025');
    await expect(sheet).toContainText('Taunus');
    await expect(sheet).not.toContainText('Rhein');
    await expect(sheet).not.toContainText('Autumn');
    await expect(include).not.toBeChecked();
    await expect(sheet.locator('img')).toHaveCount(0);
    await page.setViewportSize({ width: 320, height: 720 });
    await page.evaluate(() => { document.documentElement.style.fontSize = '200%'; });
    await expect.poll(() => page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
  } finally { await app.close(); }
});
