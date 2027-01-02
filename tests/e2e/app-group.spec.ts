import { readFile } from 'node:fs/promises';
import AxeBuilder from '@axe-core/playwright';
import { expect, test, type Page } from '@playwright/test';
import { blankItem, libraryKey } from '../../src/core/gear/library.ts';
import { fixtureGpx } from '../fixtures/gpx.ts';
import { goOffline, loadApp, removeBuilds, type LoadedApp } from './helpers.ts';

let app: LoadedApp | undefined;
test.afterEach(async () => { await app?.close(); app = undefined; });
test.afterAll(() => removeBuilds());
test.setTimeout(180_000);
test.use({ actionTimeout: 18_000 });

async function open(page: Page) {
  await page.locator('[data-library] .trip-ab-toggle').click();
  await page.locator('.proposals summary').click();
}

const ui = (p: Page) => {
  const panel = p.locator('.proposals');
  const press = (name: string) => panel.getByRole('button', { name, exact: true }).click();
  const field = (name: string, value: string) => panel.getByLabel(name, { exact: true }).fill(value);
  const file = async (label: string) => {
    const wait = p.waitForEvent('download');
    await press(label);
    const path = await (await wait).path();
    return { path: path!, text: await readFile(path!, 'utf8') };
  };
  return { panel, press, field, file };
};

test('[TRIP-GROUP] two offline riders distribute gear, mark it packed and exchange a separate group reply', async ({ page, browser }) => {
  const library = { version: 1, items: [{ ...blankItem('gear1'), name: 'Zelt', kg: 2.5, litres: 4, actual: 10, price: 789, notes: 'Private note' }] };
  await page.addInitScript(({ key, data }) => {
    localStorage.setItem('copilot:language:v1', 'de');
    localStorage.setItem(key, JSON.stringify(data));
  }, { key: libraryKey, data: library });
  app = await loadApp(page, { launch: true, path: '/#/trip' });
  const context = await browser.newContext({ viewport: { width: 320, height: 680 }, locale: 'en-GB' });
  try {
    const peer = await context.newPage();
    await peer.goto(app.origin + '/#/trip');
    await page.locator('input[type=file]').first().setInputFiles({
      name: 'route.gpx', mimeType: 'application/gpx+xml', buffer: Buffer.from(await fixtureGpx('loop')),
    });
    await expect(page.locator('[data-summary]')).toContainText('Heilbronn');
    for (const p of [page, peer]) {
      await expect.poll(() => p.evaluate(() => !!navigator.serviceWorker.controller)).toBe(true);
      await goOffline(p);
      await open(p);
    }
    const a = ui(page), b = ui(peer);
    await a.press('Gruppe & Gepäck');
    const rider = async (name: string, space: string, paid: string, speed: string) => {
      await a.press('Person hinzufügen');
      await a.field('Name oder Spitzname', name);
      await a.field('Tempo in der Ebene (5–40 km/h)', speed);
      await a.field('Freie Zuladung (kg)', '5');
      await a.field('Freier Platz (L)', space);
      await a.field('Für die Gruppe ausgelegt (€)', paid);
      await a.press('Speichern');
      await expect(a.panel.locator('.group-line b').filter({ hasText: name })).toBeVisible();
    };
    await rider('Lea', '5', '20,50', '16');
    await rider('Jo', '13', '0', '21');
    await expect(a.panel).toContainText('10,25');
    await expect(a.panel).toContainText('16 km/h');
    await a.press('Gegenstand hinzufügen');
    await a.panel.getByLabel('Aus meiner Ausrüstung übernehmen').selectOption({ label: 'Zelt' });
    await expect(a.panel.getByLabel('Volumen (L)')).toHaveValue('10');
    await a.press('Speichern');
    await a.press('Treffpunkt & Pausen');
    await a.field('Treffpunkt & Pausen', 'Station 09:00');
    await a.press('Speichern');
    await a.press('Offenes Gepäck verteilen');
    await expect(a.panel).toContainText('Vorschau');
    await a.press('Abbrechen');
    const who = a.panel.getByLabel('Wer nimmt es mit?');
    await expect(who).toHaveValue('');
    await a.press('Offenes Gepäck verteilen');
    await a.press('Verteilung übernehmen');
    await expect(who).toHaveValue('1');
    await who.selectOption('0');
    await expect(a.panel).toContainText('Zu viel Gepäck');
    await who.selectOption('1');
    await a.panel.getByRole('checkbox', { name: 'Eingepackt' }).check();
    await expect(a.panel).toContainText('1 von 1 eingepackt');
    await page.reload();
    await open(page);
    await a.press('Gruppe & Gepäck');
    await expect(a.panel.getByRole('checkbox', { name: 'Eingepackt' })).toBeChecked();
    const audit = await new AxeBuilder({ page }).include('.proposals').analyze();
    expect(audit.violations.map((v) => [v.id, v.nodes.map((n) => n.target)])).toEqual([]);
    await a.press('Tour mit Gruppe vorschlagen');
    await expect(a.panel).toContainText('Zahlungen');
    await a.field('Name des Vorschlags', 'River');
    await a.press('Fahrtage auf 2 setzen');
    await a.panel.getByText('Per Nachricht einladen', { exact: true }).click();
    const invitation = await a.panel.getByLabel('Einladungstext').inputValue();
    expect(invitation).toContain('River');
    expect(invitation).toContain('Bist du dabei?');
    expect(invitation).not.toMatch(/Lea|Jo\b|Station|€|Zelt|Private note/);
    const offer = await a.file('Vorschlagsdatei speichern');
    expect(offer.text.includes('Private note')).toBe(false);
    expect(JSON.parse(offer.text).flatKph).toBe(16);
    expect(JSON.parse(offer.text).ends).toHaveLength(1);
    expect(JSON.parse(offer.text).group.items[0]).toEqual({ name: 'Zelt', grams: 2500, ml: 10000, by: 1, packed: true });
    await b.panel.locator('input[type=file]').setInputFiles(offer.path);
    await expect(b.panel).toContainText('Station 09:00');
    await expect(peer.locator('.tour-entry')).toHaveCount(0);
    await b.press('Edit group reply');
    await peer.evaluate(() => { document.documentElement.style.fontSize = '200%'; });
    await expect.poll(() => peer.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
    await b.panel.getByLabel('Carried by').selectOption('');
    await expect(b.panel.getByRole('checkbox', { name: 'Packed' })).not.toBeChecked();
    await b.press('Propose trip with group');
    const reply = await b.file('Save proposal file');
    expect(JSON.parse(reply.text).group.items[0].by).toBeNull();
    await a.press('Abbrechen');
    await a.press('Gruppe schließen');
    await a.press('Diese Reise vorschlagen');
    const normal = await a.file('Vorschlagsdatei speichern');
    expect(JSON.parse(normal.text).group).toBeUndefined();
    await a.press('Abbrechen');
    await a.panel.locator('input[type=file]').setInputFiles(reply.path);
    await expect(a.panel).toContainText('1 noch offen');
    await a.press('In „Gespeicherte Reisen“ speichern');
    await expect(page.locator('.tour-entry').filter({ hasText: 'River' })).toHaveCount(1);
    await expect(page.locator('[data-summary]')).toContainText('Heilbronn');
    await a.press('Gruppe & Gepäck');
    await expect(who).toHaveValue('1');
  } finally { await context.close(); }
});
