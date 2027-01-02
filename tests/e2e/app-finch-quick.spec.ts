import { expect, test } from '@playwright/test';
import { loadApp, removeBuilds } from './helpers.ts';

test.afterAll(() => removeBuilds());
test.setTimeout(90_000);

test('[FINCH-VOICE] [FINCH-KNOW] on a phone, enable a German speech pack and follow up on a bike without a route', async ({ page }) => {
  await page.setViewportSize({ width: 360, height: 720 });
  const app = await loadApp(page, { launch: true });
  try {
    await page.evaluate(() => {
      if (!('chrome' in window)) Object.defineProperty(window, 'chrome', { value: {} });
      class Local {
        static async available() { return document.body.dataset.pack ? 'available' : 'downloadable'; }
        static async install(o: { langs: string[]; processLocally: boolean }) {
          if (!o.processLocally) throw Error();
          document.body.dataset.pack = o.langs[0]!;
          return true;
        }
        local = false;
        get processLocally() { return this.local; }
        set processLocally(value: boolean) { this.local = value; }
        lang = '';
        onresult!: (event: unknown) => void;
        start() {
          if (!this.local || this.lang !== 'de-DE') throw Error();
          this.onresult({ results: [{ isFinal: true, 0: { transcript: 'Sag mir was zu meinem Fahrrad' } }] });
        }
        abort() {}
      }
      Object.defineProperty(window, 'SpeechRecognition', { value: Local });
    });
    await page.getByRole('button', { name: 'Ask Finch' }).click();
    const panel = page.locator('dialog[data-finch]');
    const mic = panel.getByRole('button', { name: 'Speak and send' });
    await mic.click();
    await panel.getByLabel('Dictation language').selectOption('de');
    await expect(page.locator('body')).not.toHaveAttribute('data-pack');
    await panel.getByRole('button', { name: 'Install offline dictation' }).click();
    await expect(page.locator('body')).toHaveAttribute('data-pack', 'de-DE');
    await expect(panel.getByRole('log').locator('small')).toHaveCount(0);
    await mic.click();
    await expect(panel.getByRole('log')).toContainText('deinem Fahrrad');
    const input = panel.getByRole('textbox');
    await input.fill('Ich meine ich möchte eine weltreise mit meinem Fahrrad machen geht das?');
    await input.press('Enter');
    await expect(panel.getByRole('log')).toContainText('Probefahrt');
    await expect(panel.getByRole('link', { name: /Bag Planner/ })).toHaveAttribute('href', '/tools/bags/#ride');
    await panel.getByRole('button', { name: 'Fahrraddaten' }).click();
    await expect(panel.getByRole('log')).toContainText('Speichern');
    expect(await panel.evaluate(el => el.scrollWidth <= el.clientWidth)).toBe(true);
  } finally { await app.close(); }
});

test('[FINCH-VOICE] opt-in speech works independently of the browser and rejects a corrupt download without opening the mic', async ({ page }) => {
  const app = await loadApp(page);
  try {
    const requests: string[] = [];
    await page.context().route(/^https:\/\/(cdn\.jsdelivr\.net|huggingface\.co)\//, async route => {
      requests.push(route.request().url());
      await route.fulfill({ body: 'corrupt', headers: { 'Access-Control-Allow-Origin': '*' } });
    });
    await page.evaluate(() => {
      for (const key of ['SpeechRecognition', 'webkitSpeechRecognition']) Object.defineProperty(window, key, { value: undefined });
      Object.defineProperty(navigator.mediaDevices, 'getUserMedia', { value: () => { document.body.dataset.mic = 'yes'; } });
    });
    await page.getByRole('button', { name: 'Ask Finch' }).click();
    const panel = page.locator('dialog[data-finch]');
    await panel.getByRole('button', { name: 'Speak and send' }).click();
    const download = panel.getByRole('button', { name: /Download offline voice/ });
    await expect(download).toBeVisible({ timeout: 5000 });
    await expect(panel).toContainText('55 MB');
    expect(requests).toEqual([]);
    await download.click();
    await expect(panel).toContainText('Verification failed');
    expect(requests).toHaveLength(1);
    await expect(page.locator('body')).not.toHaveAttribute('data-mic');
    await expect(download).toBeEnabled();
    await expect(panel.getByRole('textbox')).toBeEditable();
  } finally { await app.close(); }
});

test('[FINCH-VOICE] without local speech, a tap focuses the field and never starts cloud recognition', async ({ page }) => {
  const app = await loadApp(page, { launch: true });
  try {
    await page.evaluate(() => {
      class Cloud { start() { document.body.dataset.cloud = 'yes'; } }
      for (const name of ['SpeechRecognition', 'webkitSpeechRecognition']) Object.defineProperty(window, name, { value: Cloud });
    });
    await page.getByRole('button', { name: 'Ask Finch' }).click();
    const panel = page.locator('dialog[data-finch]');
    await panel.getByRole('button', { name: 'Speak and send' }).click();
    await expect(panel.getByRole('textbox')).toBeFocused();
    await expect(panel).toContainText('keyboard mic');
    await expect(page.locator('body')).not.toHaveAttribute('data-cloud');
  } finally { await app.close(); }
});

test('[FINCH-PLAN] speak, pick towns, route both directions, pack and prepare with the chosen date', async ({ page }) => {
  await page.setViewportSize({ width: 360, height: 720 });
  const requests: string[] = [];
  const track = [[8.69, 49.4], [8.58, 49.46], [8.47, 49.49]];
  await page.route('https://geocoding-api.open-meteo.com/**', async r => {
    const name = new URL(r.request().url()).searchParams.get('name')!;
    requests.push(name);
    const [longitude, latitude] = name === 'heidelberg' ? track[0]! : track[2]!;
    await r.fulfill({ json: { results: [{ name, country: 'Germany', longitude, latitude }] } });
  });
  const legs: string[] = [];
  await page.route('https://routing.openstreetmap.de/**', async r => {
    legs.push(r.request().url());
    const coordinates = legs.length === 1 ? track : [...track].reverse();
    await r.fulfill({ json: { code: 'Ok', routes: [{ geometry: { coordinates } }] } });
  });
  const app = await loadApp(page, { launch: true, path: '/#/you' });
  try {
    await page.evaluate(() => {
      if (!('chrome' in window)) Object.defineProperty(window, 'chrome', { value: {} });
      class Device {
        static async available() { return 'available'; }
        local = false;
        get processLocally() { return this.local; }
        set processLocally(value: boolean) { this.local = value; }
        onresult!: (event: unknown) => void;
        start() {
          if (!this.local) throw Error();
          this.onresult({ results: [{ isFinal: true, 0: { transcript: 'bau mir eine route von heidelberg nach mannheim' } }] });
        }
        abort() { document.body.dataset.aborted = 'yes'; }
      }
      Object.defineProperty(window, 'SpeechRecognition', { value: Device });
    });
    const panel = page.locator('dialog[data-finch]');
    const open = page.getByRole('button', { name: 'Ask Finch' });
    await open.click();
    await expect(panel.getByRole('textbox')).toBeVisible();
    await expect(panel.locator('.finch-options button, .finch-model')).toHaveCount(0);
    await panel.getByRole('button', { name: 'Speak and send' }).click();
    await expect(panel.getByRole('log').locator('small')).toHaveCount(1);
    await expect(page.locator('body')).toHaveAttribute('data-aborted', 'yes');
    await expect(panel.getByText(/back to heidelberg/)).toBeVisible();
    const search = panel.getByRole('button', { name: 'Find places online' });
    await expect(search).toBeDisabled();
    await panel.locator('[type=date]').fill('2027-05-04');
    await panel.getByRole('combobox').selectOption('bike');
    expect(requests).toEqual([]);
    await search.click();
    await expect(page).toHaveURL(/#\/trip$/);
    const form = page.locator('[data-plan-ab]');
    for (const name of ['heidelberg', 'mannheim']) await form.locator('.hit').filter({ hasText: name }).click();
    expect(requests.sort()).toEqual(['heidelberg', 'mannheim']);
    expect(legs).toEqual([]);
    await form.getByRole('button', { name: 'Plan the route' }).click();
    const brief = page.locator('[data-finch-ride]');
    await expect(brief).toContainText('2027-05-04');
    await expect(brief).toContainText('heidelberg – mannheim – heidelberg');
    expect(legs).toHaveLength(2);
    expect(legs[0]).not.toBe(legs[1]);
    await expect(page.locator('[data-kit-preview] > strong')).toContainText(/\d+ bags?/);
    await expect(page.locator('[data-kit-water]')).toContainText(/\d.*water in the plan/);
    await brief.getByRole('button').click();
    await expect(page.locator('[data-step=getready]')).toHaveAttribute('data-open', 'true');
    // A one-way request for a train return should ask before replacing the loop.
    await open.click();
    await panel.getByRole('textbox').fill('Plan a bike route from mannheim to heidelberg.');
    await panel.getByRole('textbox').press('Enter');
    await panel.locator('[type=date]').fill('2027-06-08');
    await panel.getByRole('combobox').selectOption('rail');
    await search.click();
    for (const name of ['mannheim', 'heidelberg']) await form.locator('.hit').filter({ hasText: name }).click();
    await expect(form.locator('[data-ride-plan]')).toContainText('Train back');
    await form.getByRole('button', { name: 'Plan the route' }).click();
    const replace = page.locator('[data-replace]');
    await expect(replace).toContainText('2027-06-08');
    expect(legs).toHaveLength(3);
    await page.keyboard.press('Escape');
    await expect(replace).toHaveCount(0);
    await expect(page.locator('[data-trip-line]').first()).toContainText('heidelberg – mannheim – heidelberg');
    await open.click();
    await panel.getByRole('textbox').fill('kann ich meine Taschen irgendwie packen?');
    await panel.getByRole('textbox').press('Enter');
    await expect(panel.getByRole('link', { name: /Bag Planner/ })).toHaveAttribute('href', '/tools/bags/#ride');
  } finally { await app.close(); }
});

test('[FINCH-PLAN] day and return stay editable and a new request clears the previous ride', async ({ page }) => {
  const lookups: string[] = [];
  await page.route('https://geocoding-api.open-meteo.com/**', async r => {
    lookups.push(r.request().url());
    await r.fulfill({ json: { results: [] } });
  });
  const app = await loadApp(page, { launch: true });
  try {
    await page.clock.setFixedTime(new Date('2027-03-27T12:00:00Z'));
    await page.getByRole('button', { name: 'Ask Finch' }).click();
    const dialog = page.locator('dialog[data-finch]');
    const ask = async (text: string) => {
      const field = dialog.getByRole('textbox', { name: 'Question', exact: true });
      await field.fill(text);
      await field.press('Enter');
      await expect(dialog.getByRole('log').locator('small').last()).toHaveText(text);
    };
    await ask('Ich möchte morgen von Heidelberg nach Mannheim und zurück fahren.');
    const date = dialog.locator('[type=date]');
    const back = dialog.getByRole('combobox');
    await expect(dialog.getByRole('log')).toContainText('Heidelberg → Mannheim');
    await expect(date).toHaveValue('2027-03-28');
    await expect(back).toHaveValue('bike');
    await back.selectOption('rail');
    await expect(back).toHaveValue('rail');
    await ask('Plan a ride from Bath to Bristol');
    await expect(date).toHaveValue('');
    await expect(back).toHaveValue('');
    await expect(dialog.getByRole('button', { name: 'Find places online' })).toBeDisabled();
    await ask('Plan a ride from Bath to Bristol via Keynsham');
    await expect(dialog.getByRole('log').locator('p').last()).toContainText('start and destination');
    await expect(dialog.locator('.finch-plan')).toHaveCount(0);
    expect(lookups).toEqual([]);
  } finally { await app.close(); }
});

test('[FINCH-UI] fold Trip without losing a draft, fold You and reopen by shortcut', async ({ page }) => {
  const app = await loadApp(page);
  try {
    const step = page.locator('[data-step=route]');
    await step.getByRole('button', { name: 'Plan from A to B' }).click();
    const start = step.getByRole('searchbox').first();
    await start.fill('Heidelberg');
    const toggle = step.locator('.trip-step-head [aria-expanded]').first();
    await toggle.click();
    await expect(start).toBeHidden();
    await toggle.click();
    await expect(start).toHaveValue('Heidelberg');
    await page.goto(app.origin + '/#/you');
    const cards = page.locator('[data-you-loaded] .card > h2 button[aria-expanded]');
    await expect(cards).toHaveCount(7);
    await page.getByRole('button', { name: 'Collapse all' }).click();
    await expect(page.locator('[data-you-loaded] .card > h2 button[aria-expanded=false]')).toHaveCount(7);
    await page.locator('.you-sections button').first().click();
    await expect(page.locator('[data-you-loaded] .card > h2 button[aria-expanded=true]')).toHaveCount(1);
  } finally { await app.close(); }
});
