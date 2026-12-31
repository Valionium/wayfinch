import { expect, test } from '@playwright/test';
import { goOffline, loadApp, removeBuilds } from './helpers.ts';

test.afterAll(() => removeBuilds());
test.setTimeout(120_000);

test('[FINCH-KNOW] installation help links to the specific Finch answer and restores focus', async ({ page }) => {
  const app = await loadApp(page);
  try {
    await page.locator('.trip-install').click();
    const help = page.getByRole('link', { name: /Finch/ });
    await expect(help).toHaveAttribute('href', '#/finch?install');
    await help.click();
    const panel = page.getByRole('dialog', { name: 'Finch', exact: true });
    await panel.getByRole('button', { name: 'Enable Finch' }).click();
    await expect(panel.getByRole('log')).toContainText('already installed');
    await page.keyboard.press('Escape');
    await expect(help).toBeFocused();
    await page.goto(app.origin + '/#/finch?install');
    await page.reload();
    await expect(panel.getByRole('log')).toContainText('already installed');
  } finally { await app.close(); }
});

test('[FINCH-UI] closing Finch must not steal focus from the next tyre edit', async ({ page }) => {
  const app = await loadApp(page, { launch: true, path: '/#/tools/tyre' });
  try {
    const field = page.getByRole('textbox', { name: /Tyre maximum/ });
    await field.fill('5');
    await page.getByLabel('Hooked').check();
    const split = page.locator('.tyre-split strong');
    await expect(split).toBeVisible();
    await page.getByRole('button', { name: 'Ask Finch' }).click();
    const panel = page.locator('dialog[data-finch]');
    await expect(panel).toBeVisible();
    // The browser closes the modal synchronously, then queues its close event.
    // Focus and select before that event every time, independent of CPU speed.
    await field.evaluate((input: HTMLInputElement) => {
      document.querySelector<HTMLDialogElement>('dialog[data-finch]')!.close();
      input.focus();
      input.select();
    });
    await expect(panel).toHaveCount(0);
    await expect(field).toBeFocused();
    await page.keyboard.press('Backspace');
    await expect(field).toHaveValue('');
    await expect(split).toHaveCount(0);
  } finally { await app.close(); }
});

test('[FINCH-KNOW] tyre pressure uses the displayed split and updates after editing the bike', async ({ page }) => {
  const app = await loadApp(page, { launch: true, path: '/#/tools/tyre' });
  try {
    await page.getByRole('textbox', { name: /Tyre maximum/ }).fill('5');
    await page.getByLabel('Hooked').check();
    await expect(page.locator('.tyre-big')).toHaveCount(2);
    const split = page.locator('.tyre-split strong');
    await expect(split).toBeVisible();
    const current = await split.innerText();
    const open = page.getByRole('button', { name: 'Ask Finch' });
    const panel = page.getByRole('dialog', { name: 'Finch' });
    await open.click();
    await panel.getByRole('button', { name: /Finch settings|Finch-Einstellungen/ }).click();
    await panel.getByRole('button', { name: 'Enable Finch' }).click();
    const field = panel.getByRole('textbox');
    await field.fill('What can I do here?');
    await field.press('Enter');
    await expect(panel.getByRole('log')).toContainText('Open tyre pressure in Tools.');
    await panel.getByRole('button', { name: 'Why two pressures?' }).click();
    await expect(panel.getByRole('log')).toContainText(current);
    await page.keyboard.press('Escape');
    await page.getByRole('textbox', { name: /Tyre maximum/ }).fill('');
    await expect(split).toHaveCount(0);
    await open.click();
    await field.fill('Why is rear pressure higher than front?');
    await field.press('Enter');
    await expect(panel.getByRole('log')).toContainText('effective tyre width');
    await expect(panel.getByRole('log')).not.toContainText(current);
  } finally { await app.close(); }
});

test('[FINCH-KNOW] offline help on a phone, follow-up, actual error context, forgetting and failed model install', async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 660 });
  await page.addInitScript(() => localStorage.setItem('copilot:language:v1', 'de'));
  const contacted: string[] = [];
  page.context().on('request', request => {
    if (/huggingface|jsdelivr|openai/.test(request.url())) contacted.push(request.url());
  });
  const app = await loadApp(page);
  try {
    await page.evaluate(async () => { await navigator.serviceWorker.ready; });
    await expect.poll(() => page.evaluate(() => !!navigator.serviceWorker.controller)).toBe(true);
    await goOffline(page);
    const open = page.getByRole('button', { name: 'Finch fragen' });
    const panel = page.getByRole('dialog', { name: 'Finch' });
    const ask = async (q: string) => {
      const field = panel.getByRole('textbox');
      await field.fill(q);
      await field.press('Enter');
    };
    const log = panel.getByRole('log');
    await open.click();
    await panel.getByRole('button', { name: /Finch settings|Finch-Einstellungen/ }).click();
    await panel.getByRole('button', { name: 'Finch einschalten' }).click();
    await ask('Meine Bremse schleift');
    await expect(log).toContainText('Welche Art');
    await panel.getByRole('button', { name: 'Scheibenbremse' }).click();
    await expect(panel.getByRole('link')).toHaveAttribute('href', '#/tools/care');
    await expect(log.locator('details')).toHaveCount(1);
    await ask('Komoot');
    await panel.getByRole('button', { name: 'GPX exportieren' }).click();
    await expect(log).toContainText('Navi-Export');
    expect(await panel.evaluate(el => el.scrollWidth <= el.clientWidth)).toBe(true);
    await page.keyboard.press('Escape');
    await page.locator('[data-add-route] input[type="file"]').first().setInputFiles({
      name: 'private-test-route.gpx', mimeType: 'application/gpx+xml', buffer: Buffer.from('invalid'),
    });
    await expect(page.locator('[data-gpx-refusal="gpx-unreadable"]')).toBeVisible();
    await open.click();
    await expect(log).not.toContainText('Navi-Export');
    await ask('Warum geht das nicht?');
    await expect(log).toContainText('mindestens zwei Streckenpunkten');
    await expect(log).not.toContainText('private-test-route');
    await panel.locator('.finch-model summary').click();
    expect(contacted).toEqual([]);
    await panel.getByRole('button', { name: /Modell laden/ }).click();
    await expect(panel.locator('.finch-model')).toContainText('Modell nicht verfügbar');
    await ask('Wie wird die Reichweite berechnet?');
    await expect(log).toContainText('Wh/km');
    await expect(panel.getByRole('button', { name: 'Mit lokaler KI erklären' })).toHaveCount(0);
    expect(contacted.every(url => !url.includes('private-test-route') && !url.includes('Warum'))).toBe(true);
  } finally { await app.close(); }
});
