import { readFile } from 'node:fs/promises';
import { expect, test } from '@playwright/test';
import { goOffline, loadApp, preparedTrip, removeBuilds } from './helpers.ts';

test.afterAll(() => removeBuilds());

test('[TRIP-INVITE] two friends can exchange an invitation and compare the file offline without a private transfer', async ({ page, browser }) => {
  test.setTimeout(120_000);
  const app = await loadApp(page);
  const friend = await browser.newContext({ viewport: { width: 320, height: 640 } });
  try {
    await preparedTrip(page, 'heidelberg-strasbourg', { nights: 1, departureDate: '2027-07-14' });
    await page.evaluate(() => navigator.serviceWorker.ready.then(() => undefined));
    await page.reload();
    await expect.poll(() => page.evaluate(() => !!navigator.serviceWorker.controller)).toBe(true);
    await goOffline(page);
    const active = page.locator('[data-trip-line]');
    const before = await active.innerText();
    await page.locator('[data-together]').click();
    const panel = page.locator('.proposals');
    await panel.getByRole('button', { name: 'Propose this trip' }).click();
    await panel.getByLabel('Proposal name').fill('Summer ride');
    await panel.getByLabel('Proposed date').fill('2027-07-15');
    await panel.getByLabel('Proposed start').fill('10:45');
    await panel.getByLabel('Riding days').selectOption('3');
    await panel.getByLabel('Message to the group').fill('Meet at the bridge');
    await panel.getByText('Invite by message', { exact: true }).click({ timeout: 5000 });
    const invitation = panel.getByLabel('Invitation text');
    const message = await invitation.inputValue();
    expect(message).toContain('Summer ride');
    expect(message).toContain('2027-07-15');
    expect(message).toContain('10:45');
    expect(message).toContain('3 days');
    expect(message).toContain('Meet at the bridge');
    expect(message).not.toMatch(/Heidelberg|Strasbourg|points|coordinates|private/i);
    expect(message.match(/https?:\S+/g)).toEqual(['https://app.wayfinch.app/#/trip?plan']);
    await page.evaluate(() => Object.defineProperty(navigator, 'clipboard', {
      value: { writeText: (s: string) => { document.body.dataset.copied = s; } }, configurable: true,
    }));
    await panel.getByRole('button', { name: 'Copy invitation' }).click();
    await expect(page.locator('body')).toHaveAttribute('data-copied', message);
    await expect(panel.locator('.proposal-invite').getByRole('status')).toHaveText('Invitation copied.');
    await page.evaluate(() => Object.defineProperty(navigator, 'clipboard', {
      value: { writeText: async () => { await new Promise(resolve => setTimeout(resolve, 50)); throw new DOMException('Denied'); } },
    }));
    await panel.getByRole('button', { name: 'Copy invitation' }).click();
    await expect(invitation).toBeFocused();
    expect(await invitation.evaluate((e: HTMLTextAreaElement) => e.value.slice(e.selectionStart, e.selectionEnd))).toBe(message);
    const waiting = page.waitForEvent('download');
    await panel.getByRole('button', { name: 'Save proposal file' }).click();
    const file = await (await waiting).path();
    const other = await friend.newPage();
    await other.addInitScript(() => localStorage.setItem('copilot:language:v1', 'de'));
    await other.goto(app.origin + '/#/trip?plan&file=untrusted');
    await expect(other.locator('[data-together]')).toBeVisible();
    await expect(other.locator('.proposals input')).toHaveCount(0);
    await other.evaluate(() => navigator.serviceWorker.ready.then(() => undefined));
    await other.reload();
    await expect.poll(() => other.evaluate(() => !!navigator.serviceWorker.controller)).toBe(true);
    await goOffline(other);
    await other.locator('[data-step="route"] .trip-fold').click();
    await expect(other.locator('[data-together]')).toBeHidden();
    await other.goto(app.origin + '/#/trip?plan');
    const picker = other.locator('.proposals input[type=file]');
    await expect(picker).toBeInViewport();
    await expect(other.locator('[data-transfer]')).toHaveCount(0);
    await expect(other.locator('.proposal-preview')).toHaveCount(0);
    await picker.setInputFiles(file);
    await expect(other.locator('.proposals')).toContainText('Summer ride');
    await expect(other.locator('.tour-entry')).toHaveCount(0);
    await panel.getByRole('button', { name: 'Cancel' }).click();
    await panel.locator('input[type=file]').setInputFiles(file);
    const changes = panel.getByRole('region', { name: 'Changes from your trip' });
    await expect(changes).toContainText('2027-07-14 → 2027-07-15');
    await expect(changes).toContainText('10:45');
    await expect(changes).toContainText('2 days → 3 days');
    const data = JSON.parse(await readFile(file, 'utf8'));
    const reopen = async () => {
      await panel.getByRole('button', { name: 'Close proposal' }).click();
      await panel.locator('input[type=file]').setInputFiles({
        name: 'reply.json', mimeType: 'application/json', buffer: Buffer.from(JSON.stringify(data)),
      });
    };
    data.flatKph = data.flatKph === 19 ? 20 : 19;
    await reopen();
    await expect(changes).toContainText('→ ' + data.flatKph + ' km/h');
    data.points = [[49, 8, 200], [49.3, 8.3, 212]];
    data.ends = [];
    await reopen();
    await expect(panel).toContainText('Different route. Your trip stays unchanged.');
    await expect(changes).toHaveCount(0);
    await expect(panel.getByRole('button', { name: 'Save as a variant' })).toHaveCount(0);
    expect(await active.innerText()).toBe(before);
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
    await expect(page.locator('.tour-entry')).toHaveCount(0);
  } finally { await friend.close(); await app.close(); }
});
