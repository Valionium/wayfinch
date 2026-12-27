import { expect, test } from '@playwright/test';
import type { LoadedApp } from './helpers.ts';
import { loadApp, removeBuilds } from './helpers.ts';

const cors = { 'access-control-allow-origin': '*' };
const endpoint = 'https://formspree.io/f/**';
let app: LoadedApp | undefined;
test.afterEach(async () => { await app?.close(); app = undefined; });
test.afterAll(() => removeBuilds());

for (const language of ['de', 'en'] as const) {
  test(`[LC-PACK-CAL] packing answers keep the sign, the unit and the latest choice in ${language}`, async ({ page }) => {
    const de = language === 'de';
    await page.addInitScript(lang => localStorage.setItem('copilot:language:v1', lang), language);
    app = await loadApp(page, { launch: true, path: '/tools/bags/#feedback-step=check' });
    const reports: unknown[] = [];
    await page.context().route(endpoint, async (route) => {
      reports.push(route.request().postDataJSON());
      await route.fulfill({ headers: cors, json: {} });
    });
    await page.locator('#quickSave').click();
    const saved = page.locator('.setup').filter({ has: page.locator('.poll') });
    const option = saved.getByRole('button', { name: de ? 'Etwa 2,5 L' : 'About 2.5 L', exact: true });
    await saved.getByRole('button', { name: de ? 'Mehr Platz frei als geschätzt' : 'More space left than expected' }).click();
    await expect(saved).toContainText(de ? 'Wie viel mehr Platz' : 'How much more space');
    await option.click();
    const localAnswers = () => page.evaluate(() => {
      const entries = JSON.parse(localStorage.getItem('loadcheck:feedback') ?? '[]') as {reported: number}[];
      return entries.map(item => item.reported);
    });
    await expect.poll(localAnswers).toEqual([2.5]);
    await page.locator('[data-clear]').click();
    await saved.getByRole('button', { name: de ? 'Nicht alles hat reingepasst' : 'It did not all fit' }).click();
    await expect(saved).toContainText(de ? 'Wie viel Ausrüstung' : 'How much gear');
    await option.click();
    await expect.poll(localAnswers).toEqual([-2.5]);
    await page.locator('[data-clear]').click();
    await saved.getByRole('button', { name: de ? 'Passt ungefähr' : 'Just about right' }).click();
    await expect.poll(localAnswers).toEqual([0]);
    expect(reports).toEqual([]);
    await expect(page.locator('#sendRep')).toBeEnabled();
    await page.locator('#sendRep').click();
    await expect(page.locator('#sendRep')).toBeDisabled();
    expect(reports).toEqual([expect.objectContaining({ verdict: 'exact', reported: 0, packEff: 0.88 })]);
  });
}

test('[FB-PAGE] German feedback offers guidance and sends only the chosen topic and text on request', async ({ page }) => {
  const requests: unknown[] = [];
  await page.addInitScript(() => localStorage.setItem('copilot:language:v1', 'de'));
  app = await loadApp(page, { launch: true, path: '/tools/feedback/?from=/%23/trip' });
  await page.context().route(endpoint, async (route) => {
    requests.push(route.request().postDataJSON());
    await route.fulfill({ headers: cors, json: {} });
  });
  await expect(page.getByText('Tour', { exact: true })).toBeVisible();
  await page.getByLabel('Etwas ist unklar').check();
  await expect(page.locator('#feedback-prompt')).toContainText('welcher Stelle');
  await page.getByLabel('Deine Nachricht').fill('Ich finde die Etappen nicht.');
  expect(requests).toEqual([]);
  await page.getByRole('button', { name: 'Senden', exact: true }).click();
  await expect(page.getByRole('status')).toContainText('Danke');
  expect(requests).toEqual([{ _subject: 'Wayfinch — feedback', kind: 'feedback', message: '[Etwas ist unklar] Ich finde die Etappen nicht.', pageUrl: app.origin + '/#/trip' }]);
  await expect(page.getByRole('button', { name: 'Senden', exact: true })).toBeDisabled();
});

test('[FB-PAGE] keep private URLs out of feedback and retain a failed report on a narrow phone', async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 640 });
  app = await loadApp(page, { launch: true, path: '/tools/feedback/?from=' + encodeURIComponent('/#/trip?bike=private') });
  const requests: unknown[] = [];
  await page.context().route(endpoint, async (route) => {
    requests.push(route.request().postDataJSON());
    await route.abort();
  });
  await expect(page.locator('[data-feedback-source]')).toHaveAttribute('href', app.origin + '/');
  await page.getByLabel('A problem', { exact: true }).check();
  const text = page.getByLabel('Your message');
  await text.fill('   ');
  await page.getByRole('button', { name: 'Send', exact: true }).click();
  expect(requests).toEqual([]);
  await text.fill('The map did not open.');
  await page.getByRole('button', { name: 'Send', exact: true }).click();
  await expect(page.getByRole('status')).toContainText('Could not send');
  await expect(page.getByRole('status')).toBeInViewport();
  await expect(text).toHaveValue('The map did not open.');
  await expect(page.getByLabel('A problem', { exact: true })).toBeChecked();
  expect(requests).toEqual([{ _subject: 'Wayfinch — feedback', kind: 'feedback', message: '[A problem] The map did not open.', pageUrl: app.origin + '/' }]);
  await page.evaluate(() => { document.documentElement.style.fontSize = '200%'; });
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
});

test('[FB-PAGE] feedback sends only on Send and keeps the originally opened public screen', async ({ page }) => {
  const requests: unknown[] = [];
  app = await loadApp(page, { launch: true, path: '/#/tools/tyre?bike=personal-bike-id' });
  await page.context().route(endpoint, async (route) => {
    requests.push(route.request().postDataJSON());
    await route.fulfill({ status: requests.length === 1 ? 503 : 200, headers: cors, json: {} });
  });

  await page.getByRole('link', { name: 'Feedback', exact: true }).click();
  const url = app.origin + '/#/tools/tyre';
  await expect(page.getByRole('link', { name: 'Page you opened feedback from' })).toHaveAttribute('href', url);
  await page.getByLabel('Your message').fill('A general comment');
  await page.evaluate(() => { history.replaceState(null, '', '?from=/#/trip'); });
  expect(requests).toEqual([]);

  await page.getByRole('button', { name: 'Send', exact: true }).click();
  await expect(page.getByRole('status')).toContainText('Could not send');
  await expect(page.getByLabel('Your message')).toHaveValue('A general comment');
  await page.getByRole('button', { name: 'Send', exact: true }).click();
  await expect(page.getByRole('status')).toHaveText('Sent — thank you.');
  const report = { _subject: 'Wayfinch — feedback', kind: 'feedback', message: 'A general comment', pageUrl: url };
  expect(requests).toEqual([report, report]);
  await page.getByRole('link', { name: 'Back to Wayfinch' }).click();
  await expect(page).toHaveURL(url);
});

test('[FB-PAGE] tools, legal pages and Bag planner steps have shareable feedback links', async ({ page }) => {
  app = await loadApp(page, { launch: true, path: '/#/tools?finder' });
  const origin = app.origin;
  const reports: { pageUrl?: string }[] = [];
  await page.context().route(endpoint, async (route) => {
    reports.push(route.request().postDataJSON());
    await route.fulfill({ headers: cors, json: {} });
  });
  const source = page.getByRole('link', { name: 'Page you opened feedback from' });
  for (const path of ['/#/tools?finder', '/#/tools?learn', '/legal/privacy/', '/legal/imprint/', '/legal/licences/', '/tools/bags/#gear-advisor']) {
    await page.goto(origin + path);
    await page.getByRole('link', { name: 'Feedback', exact: true }).click();
    await expect(source).toHaveAttribute('href', origin + path);
  }

  await page.goto(origin + '/tools/bags/#gear-advisor');
  await expect(page.getByRole('link', { name: 'Feedback', exact: true })).toBeVisible();
  await page.goto(origin + '/tools/bags/#feedback-step=kit');
  const step = page.locator('#s3');
  await expect(step).toBeVisible();
  await page.reload();
  await expect(step).toBeVisible();
  await step.getByRole('button', { name: 'Feedback on this step' }).click();
  await step.getByRole('textbox', { name: /anything confusing/i }).fill('What does comfortable mean?');
  await step.getByRole('button', { name: 'Send', exact: true }).click();
  await expect(step.getByText('Sent — thank you.')).toBeVisible();
  expect(reports.at(-1)?.pageUrl).toBe(origin + '/tools/bags/#feedback-step=kit');
});
