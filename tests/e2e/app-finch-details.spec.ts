import { test, expect } from '@playwright/test';
import { build } from 'esbuild';
import { fileURLToPath } from 'node:url';
import { rideRange } from '../../src/core/route/ebike.ts';
import { goOffline, loadApp, preparedTrip, removeBuilds } from './helpers.ts';

test.afterAll(() => removeBuilds());

for (const de of [true, false]) test('[FINCH-READ] read private trip details offline without editing them ' + (de ? 'DE' : 'EN'), async ({ page }) => {
  const t = (en: string, german: string) => de ? german : en;
  await page.setViewportSize({ width: 320, height: 680 });
  await page.clock.setFixedTime(new Date('2026-06-10T07:00:00Z'));
  await page.addInitScript(lang => localStorage.setItem('copilot:language:v1', lang), t('en', 'de'));
  const app = await loadApp(page, { launch: true, path: '/#/trip' });
  try {
    const trip = await preparedTrip(page, 'heidelberg-strasbourg', { departureDate: '2026-06-10', nights: 1 });
    const reserve = rideRange(trip.route, { wh: 500, start: 100, spare: 0, reserve: 20, rate: 10, mode: 1, mass: 90, bags: 10,
      temp: 20, watts: 300, stops: [] }).low;
    expect(reserve).toBeGreaterThan(0);
    await page.evaluate(() => navigator.serviceWorker.ready.then(() => undefined));
    await goOffline(page);
    await page.reload({ waitUntil: 'domcontentloaded' });
    const outside: string[] = [], errors: string[] = [];
    page.on('request', r => { if (new URL(r.url()).origin !== app.origin) outside.push(r.url()); });
    page.on('pageerror', e => errors.push(e.message));
    const fixture = await build({ bundle: true, format: 'iife', target: 'es2022', write: false, platform: 'browser',
      entryPoints: [fileURLToPath(new URL('./fixtures/finch-details.ts', import.meta.url))] });
    await page.evaluate(fixture.outputFiles[0]!.text);
    const snapshot = () => page.evaluate(() => (window as unknown as { detailsSnapshot: () => Promise<string> }).detailsSnapshot());
    const before = await snapshot();
    await page.getByRole('button', { name: t('Ask Finch', 'Finch fragen') }).click();
    const panel = page.getByRole('dialog', { name: 'Finch' });
    await panel.getByRole('button', { name: /Finch settings|Finch-Einstellungen/ }).click();
    await panel.getByRole('button', { name: t('Enable Finch', 'Finch einschalten') }).click();
    const entry = panel.getByRole('textbox');
    const last = panel.getByRole('log').locator('p').last();
    const ask = async (q: string, expected: RegExp) => {
      await entry.fill(q);
      await entry.press('Enter');
      await expect(last).toHaveText(expected);
      await expect(panel).not.toContainText('SECRET');
      expect(await panel.evaluate(el => el.scrollWidth <= el.clientWidth)).toBe(true);
    };
    await ask(t('How much budget is left?', 'Wie viel Budget ist noch übrig?'), /35[.,]50 EUR[\s\S]*17[.,]75 EUR/);
    await ask(t('Will my battery last until tomorrow?', 'Reicht mein Akku morgen?'), new RegExp('Reserve.*km ' + Math.floor(reserve!) + '\\b'));
    await ask(t('Who carries the shared tent?', 'Wer trägt das gemeinsame Zelt?'), /Tent.*Lina/);
    await ask(t('Which nights are still undecided?', 'Welche Übernachtungen sind noch ungeklärt?'), /2026-06-10/);
    const inspection = 'copilot:inspection:v1:' + JSON.stringify([trip.journey?.id ?? trip.route.id, null, null, false, '2026-06-10']);
    await page.evaluate(k => localStorage.setItem(k, '03'), inspection);
    await ask(t('What do I still need to do before departure?', 'Was muss ich vor der Abfahrt noch erledigen?'),
      /(?:Chain|Kette).*(?:Gears|Schaltung).*(?:Tyres|Reifen)[\s\S]*Notebook/);
    await expect(last).not.toContainText(/Brakes|Bremsen|Lights|Licht/);
    expect(await page.evaluate(k => localStorage.getItem(k), inspection)).toBe('03');
    await page.evaluate(k => localStorage.setItem(k, '01234'), inspection);
    await ask(t('What is still open before I set off?', 'Was ist vor dem Start noch offen?'), /(?:checked off|abgehakt)[\s\S]*Notebook/);
    await expect(last).not.toContainText(/Chain|Kette/);
    await expect(last).toContainText(/\d+ (?:more|weitere)/);
    await expect(panel.getByRole('button', { name: /How do I open the packing list|Wie öffne ich die Packliste/ })).toBeVisible();
    expect(await page.evaluate(k => localStorage.getItem(k), inspection)).toBe('01234');
    expect(await snapshot()).toBe(before);
    await ask(t('What is still unchecked on my packing list?', 'Was fehlt noch auf meiner Packliste?'), /Notebook/);
    await expect(panel.getByRole('link', { name: /Open section|Zum Bereich/ })).toHaveCount(0);
    await panel.getByRole('button', { name: /How do I open the packing list|Wie öffne ich die Packliste/ }).click();
    await expect(panel.getByRole('link', { name: /Open section|Zum Bereich/ })).toHaveAttribute('href', '#/trip?kit');
    await ask(t('Which bag holds the patch kit?', 'In welcher Tasche ist das Flickzeug?'), /no saved location|kein gespeicherter Packort/i);
    await ask(t('What offline data is missing tomorrow?', 'Welche Daten fehlen mir noch für morgen?'), /2026-06-11[\s\S]*(forecast|Vorhersage)/);
    await ask(t('How do I export stage two?', 'Wie exportiere ich nur die zweite Etappe?'), /(?:Stage|Etappe) 2[\s\S]*GPX/);
    expect(await snapshot()).toBe(before);
    expect(outside).toEqual([]);
    expect(errors).toEqual([]);
    const opener = page.getByRole('button', { name: t('Ask Finch', 'Finch fragen') });
    const section = panel.getByRole('link', { name: /Open section|Zum Bereich/ });
    const downloads: string[] = [];
    page.on('download', file => downloads.push(file.suggestedFilename()));
    await section.click();
    await expect(page.locator('[data-nav-export] select').first()).toHaveValue('2');
    await expect(page).toHaveURL(/#\/trip$/);
    expect(downloads).toEqual([]);
    await opener.click();
    await ask(t('Export stage 22 for my Garmin', 'Etappe 22 exportieren'), /no such stage|nicht.*Tour/i);
    await expect(section).toHaveCount(0);
    await ask(t('Show stage two on the map', 'Etappe zwei auf der Karte anzeigen'), /map|karte/i);
    await section.click();
    await expect(page.locator('[data-route-map] select').first()).toHaveValue('2');
    await opener.click();
    await ask(t('Take a rest day tomorrow', 'Morgen einen Ruhetag einlegen'), /rest day|Ruhetag/i);
    await section.click();
    await expect(page.locator('[data-calendar][open] [data-travel-day="1"]')).toBeVisible();
    await expect(page.locator('[data-calendar] [data-travel-day]')).toHaveCount(2);
    expect(downloads).toEqual([]);
    expect(await snapshot()).toBe(before);
    expect(outside).toEqual([]);
    expect(errors).toEqual([]);
  } finally { await app.close(); }
});
