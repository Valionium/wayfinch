import AxeBuilder from '@axe-core/playwright';
import { expect, test } from '@playwright/test';
import { goOffline, loadApp, preparedTrip, removeBuilds, withStore, type LoadedApp } from './helpers.ts';
import type { StoreInPage } from './fixtures/store-page.ts';
declare const __store: StoreInPage;

let app: LoadedApp | undefined;
test.afterEach(async () => { await app?.close(); app = undefined; });
test.afterAll(() => removeBuilds());
test.setTimeout(120_000);

for (const de of [true, false]) test('[FINCH-UI] ' + (de ? 'DE' : 'EN') + ' optional offline help on a narrow phone', async ({ page }) => {
  const t = (en: string, german: string) => de ? german : en;
  await page.setViewportSize({ width: 320, height: 720 });
  await page.clock.setFixedTime(new Date('2026-06-10T07:00:00Z'));
  if (de) await page.addInitScript(() => localStorage.setItem('copilot:language:v1', 'de'));
  app = await loadApp(page, { launch: true, path: '/#/trip' });
  await preparedTrip(page, 'heidelberg-strasbourg', { departureDate: '2026-06-10', nights: 1 });
  await page.evaluate(() => navigator.serviceWorker.ready.then(() => undefined));
  await page.reload({ waitUntil: 'domcontentloaded' });
  await expect.poll(() => page.evaluate(() => !!navigator.serviceWorker.controller)).toBe(true);
  await withStore(page);
  if (de) await page.evaluate(() => {
    if (!('chrome' in window)) Object.defineProperty(window, 'chrome', { value: {} });
    class Device {
      static async available(opts: { processLocally: boolean }) { return opts.processLocally ? 'available' : 'unavailable'; }
      get processLocally() { return this.local; }
      set processLocally(value: boolean) { this.local = value; }
      local = false;
      onresult!: (event: unknown) => void;
      start() {
        if (!this.local) throw Error();
        this.onresult({ results: [{ isFinal: true, 0: { transcript: 'Wie weit?' } }] });
      }
      abort() { document.body.dataset.aborted = 'yes'; }
    }
    Object.defineProperty(window, 'SpeechRecognition', { value: Device });
    Object.defineProperty(window, 'SpeechSynthesisUtterance', { value: class { text: string; constructor(text: string) { this.text = text; } } });
    Object.defineProperty(window, 'speechSynthesis', { value: {
      getVoices: () => [{ lang: 'de-DE', localService: false }, { lang: 'de-DE', localService: true }],
      speak: (s: SpeechSynthesisUtterance) => { if (s.voice?.localService) document.body.dataset.read = s.text; },
      cancel: () => { document.body.dataset.read = ''; },
    } });
  });
  await goOffline(page);
  const open = page.getByRole('button', { name: t('Ask Finch', 'Finch fragen') });
  await open.click({ timeout: 9000 });
  const panel = page.getByRole('dialog', { name: 'Finch' });
  const button = (en: string, german: string) => panel.getByRole('button', { name: t(en, german), exact: true });
  const start = button('Enable Finch', 'Finch einschalten');
  await button('Finch settings', 'Finch-Einstellungen').click();
  await expect(start).toBeVisible();
  await expect(panel.getByRole('textbox')).toHaveCount(0);
  await start.click();
  await expect(panel).toContainText('km');
  const entry = panel.getByRole('textbox');
  if (de) {
    await expect(button('Dictate', 'Diktieren')).toBeVisible();
    await button('Dictate', 'Diktieren').click();
    await expect(entry).toHaveValue('Wie weit?');
    await expect(page.locator('body')).toHaveAttribute('data-aborted', 'yes');
    await expect(panel.getByRole('log').locator('small')).toHaveCount(0);
  }
  async function ask(question: string) {
    await entry.fill(question);
    await entry.press('Enter');
    await expect(panel.getByRole('log').locator('small').last()).toHaveText(question);
    return panel.getByRole('log').locator('p').last();
  }
  await expect(await ask(t('How far?', 'Wie weit?'))).toContainText('km');
  if (de) {
    await button('Read aloud', 'Vorlesen').click();
    await expect(page.locator('body')).toHaveAttribute('data-read', /km/);
    await button('Stop', 'Stopp').click();
    await expect(page.locator('body')).toHaveAttribute('data-read', '');
  }
  await expect(await ask(t('And tomorrow?', 'Und morgen?'))).toContainText(t('Tomorrow', 'Morgen'));
  await expect(await ask(t('Can I leave a bag at home?', 'Kann ich eine Tasche zu Hause lassen?'))).toContainText('kg');
  await button('How do I open the packing list?', 'Wie öffne ich die Packliste?').click();
  await expect(panel.getByRole('link')).toHaveAttribute('href', '#/trip?kit');
  await expect(await ask('xyz')).toContainText(t('Do you mean', 'Meinst du'));
  await expect(await ask(t('Last trip?', 'Letzte Tour?'))).toContainText(t('journal', 'Tagebuch'));
  const later = button('Tomorrow +1 h?', 'Morgen +1 Std.?');
  await later.click();
  await expect(panel.getByRole('log')).toContainText('08:30 → 09:30');
  const saved = () => page.evaluate(async () => (await __store.readTrip())!.journey?.starts);
  expect(await saved()).toBeUndefined();
  await button('Cancel', 'Abbrechen').click();
  expect(await saved()).toBeUndefined();
  await later.click();
  await button('Save for tomorrow', 'Für morgen speichern').click();
  await expect.poll(saved).toEqual({ '2026-06-11': '09:30' });
  await button('Reset tomorrow to 08:30', 'Morgen zurück auf 08:30').click();
  await expect(panel.getByRole('log')).toContainText('09:30 → 08:30');
  await button('Save for tomorrow', 'Für morgen speichern').click();
  await expect.poll(saved).toBeUndefined();
  const precise = t('Can you propose this? Start at 10:15 instead of 08:30 tomorrow.',
    'Kannst du das vorschlagen? Morgen um 10:15 statt um 08:30 starten.');
  await expect(await ask(precise)).toContainText('08:30 → 10:15');
  expect(await saved()).toBeUndefined();
  await button('Cancel', 'Abbrechen').click();
  expect(await saved()).toBeUndefined();
  const hints = panel.getByRole('checkbox');
  await expect(hints).not.toBeChecked();
  await hints.check();
  expect(await panel.evaluate(el => el.scrollWidth <= el.clientWidth)).toBe(true);
  const scan = await new AxeBuilder({ page }).include('[data-finch]').analyze();
  expect(scan.violations).toEqual([]);
  await page.keyboard.press('Escape');
  await expect(open).toBeFocused();
  await page.evaluate(() => { location.hash = '#/ahead'; });
  await expect(page.locator('.finch-ride')).toBeVisible();
  await open.click();
  await expect(hints).toBeChecked();
  await expect(panel.getByRole('log')).not.toContainText('xyz');
  await button('Turn off Finch', 'Finch ausschalten').click();
  await expect(panel).toHaveCount(0);
  await expect(page.locator('.finch-ride')).toHaveCount(0);
  await page.evaluate(() => { location.hash = '#/trip'; });
  await open.click();
  await button('Finch settings', 'Finch-Einstellungen').click();
  await expect(start).toBeVisible();
});

for (const de of [true, false]) test('[FINCH-UI] compare stages offline without changing the trip ' + (de ? 'DE' : 'EN'), async ({ page }) => {
  const t = (en: string, german: string) => de ? german : en;
  await page.setViewportSize({ width: 320, height: 720 });
  await page.clock.setFixedTime(new Date('2026-06-10T07:00:00Z'));
  if (de) await page.addInitScript(() => localStorage.setItem('copilot:language:v1', 'de'));
  app = await loadApp(page, { launch: true, path: '/#/trip' });
  await preparedTrip(page, 'heidelberg-strasbourg', { departureDate: '2026-06-10', nights: 1 });
  await page.evaluate(() => navigator.serviceWorker.ready.then(() => undefined));
  await page.reload({ waitUntil: 'domcontentloaded' });
  await expect.poll(() => page.evaluate(() => !!navigator.serviceWorker.controller)).toBe(true);
  await withStore(page);
  const read = () => page.evaluate(async () => JSON.stringify(await __store.readTrip()));
  const before = await read();
  await goOffline(page);
  const external: string[] = [];
  page.on('request', r => { if (new URL(r.url()).origin !== app!.origin) external.push(r.url()); });
  await page.getByRole('button', { name: t('Ask Finch', 'Finch fragen') }).click();
  const panel = page.getByRole('dialog', { name: 'Finch' });
  const pick = (en: string, german: string) => panel.getByRole('button', { name: t(en, german), exact: true }).click();
  const last = panel.getByRole('log').locator('p').last();
  await pick('Finch settings', 'Finch-Einstellungen');
  await pick('Enable Finch', 'Finch einschalten');
  await pick('All stages', 'Alle Etappen');
  await expect(last).toContainText(t('Stage 2', 'Etappe 2') + ' · 2026-06-11');
  await pick('Compare stages 1 and 2', 'Vergleiche Etappe 1 und 2');
  await expect(last).toContainText('2 − 1');
  await pick('Most climbing?', 'Meiste Höhenmeter?');
  await expect(last).toContainText(t('Most climbing', 'Meiste Höhenmeter'));
  await pick('Longest stage?', 'Längste Etappe?');
  await expect(last).toContainText(t('Longest distance', 'Längste Strecke'));
  await pick('Which stage takes the longest?', 'Welche Etappe dauert am längsten?');
  await expect(last).toContainText(t('Longest planned riding time', 'Längste geplante Fahrzeit'));
  const entry = panel.getByRole('textbox');
  await entry.fill(t('Compare stages 2 and 1', 'Vergleiche Etappe 2 mit 1'));
  await entry.press('Enter');
  await expect(last).toContainText('1 − 2');
  await expect(last).toContainText('min');
  // A hypothetical plan must not update the stored start time or reuse
  // today's position. Run from the installed offline build at phone width.
  await entry.fill(t('Will the second half be wet tomorrow if I start at 10:00?',
    'Werde ich morgen auf der zweiten Hälfte der Etappe nass, wenn ich erst um 10 Uhr losfahre?'));
  await entry.press('Enter');
  await expect(last).toContainText('2026-06-11');
  await expect(last).toContainText('10:00');
  await expect(last).toContainText(t('Second half', 'Zweite Hälfte'));
  await expect(last).toContainText(t('forecast is missing', 'Vorhersage fehlt'));
  await entry.fill(t('When is sunset on the second stage?', 'Wann geht auf Etappe 2 die Sonne unter?'));
  await entry.press('Enter');
  await expect(last).toContainText(t('Sunset at the finish', 'Sonnenuntergang am Ziel'));
  await expect(last).toHaveText(/2026-06-11[^]*\d\d:\d\d$/);
  const ask = async (english: string, german: string) => {
    await entry.fill(t(english, german));
    await entry.press('Enter');
  };
  await ask('And the wind?', 'Und der Wind?');
  await expect(last).toContainText('2026-06-11');
  await expect(last).toContainText(t('Wind data missing', 'Winddaten fehlen'));
  await ask('And the day after tomorrow?', 'Und übermorgen?');
  await expect(last).toContainText(t('No upcoming riding stage', 'Keine geplante Etappe'));
  await ask('Which stage has the most climbing?', 'Welche Etappe hat die meisten Höhenmeter?');
  await expect(last).toContainText(t('Most climbing', 'Meiste Höhenmeter'));
  const rankedDate = (await last.innerText()).match(/2026-06-1[01]/)?.[0];
  expect(rankedDate).toBeTruthy();
  await ask('What about sunset there?', 'Und der Sonnenuntergang dort?');
  await expect(last).toContainText(rankedDate!);
  await expect(last).toContainText(t('Sunset at the finish', 'Sonnenuntergang am Ziel'));
  await ask('Compare stages 2 and 1', 'Vergleiche Etappe 2 mit 1');
  await expect(last).toContainText('1 − 2');
  await ask('And the weather there?', 'Und das Wetter dort?');
  await expect(last).toContainText(t('Which stage', 'Welche Etappe'));
  await pick('Stage 2', 'Etappe 2');
  await expect(last).toContainText('2026-06-11');
  await expect(last).toContainText(t('forecast is missing', 'Vorhersage fehlt'));
  await ask('Will it rain today or tomorrow?', 'Regnet es heute oder morgen?');
  await expect(last).toContainText(t('Which day', 'Welchen Tag'));
  await pick('Today', 'Heute');
  await expect(last).toContainText('2026-06-10');
  await expect(last).toContainText(t('forecast is missing', 'Vorhersage fehlt'));
  await ask('Any wind tomorrow or the day after tomorrow?', 'Wind morgen oder übermorgen?');
  await expect(last).toContainText(t('Which day', 'Welchen Tag'));
  await expect(panel.getByRole('button', { name: t('Today', 'Heute'), exact: true })).toHaveCount(0);
  await pick('Day after tomorrow', 'Übermorgen');
  await expect(last).toContainText(t('No upcoming riding stage', 'Keine geplante Etappe'));
  await expect(panel.getByRole('button', { name: t('Save for tomorrow', 'Für morgen speichern') })).toHaveCount(0);
  expect(await panel.evaluate(el => el.scrollWidth <= el.clientWidth)).toBe(true);
  expect(await read()).toBe(before);
  expect(external).toEqual([]);
});
