import { expect, test } from '@playwright/test';
import AxeBuilder from '@axe-core/playwright';
import { goOffline, loadApp, preparedTrip, removeBuilds, withStore } from './helpers.ts';
import { emptyBudget } from '../../src/core/route/trip-budget.ts';
import { loadFixtureRoute } from '../fixtures/packs/index.ts';
import type { StoreInPage } from './fixtures/store-page.ts';
declare const __store: StoreInPage;

const key = 'copilot:travel-profile:v1';
test.afterAll(() => removeBuilds());
test.setTimeout(110_000);
test.use({ actionTimeout: 16_000 });

for (const de of [true, false]) test('[TRIP-TRAVEL-PROFILE] opt in, separate luggage, recompute and delete offline ' + (de ? 'DE' : 'EN'), async ({ page }) => {
  const t = (en: string, german: string) => de ? german : en;
  await page.setViewportSize({ width: 320, height: 640 });
  await page.clock.setFixedTime(new Date('2027-01-02T11:00:00Z'));
  await page.addInitScript(lang => localStorage.setItem('copilot:language:v1', lang), t('en', 'de'));
  const app = await loadApp(page, { launch: true, path: '/#/you' });
  try {
    await page.evaluate(() => navigator.serviceWorker.ready.then(() => undefined));
    await expect.poll(() => page.evaluate(() => !!navigator.serviceWorker.controller)).toBe(true);
    await goOffline(page);
    const external: string[] = [];
    page.on('request', r => { if (!r.url().startsWith(app.origin + '/')) external.push(r.url()); });
    await withStore(page);
    await page.evaluate(async () => {
      const db = await __store.openDb();
      const row = { loaded: true, up: 240, minutes: 180, km: 60 };
      await db.put('meta', [1, 2, 3].map(d => ({ ...row, date: '2026-12-0' + d }))
        .concat([{ ...row, date: '2026-12-04', loaded: false, km: 90 }, { ...row, date: '2027-01-02', km: 180 }]), 'personal-ride-times');
    });
    const bird = page.locator('[data-travel-profile]');
    const profile = page.locator('[data-travel-editor]');
    const read = () => page.evaluate(k => localStorage.getItem(k), key);
    const save = profile.getByRole('button', { name: t('Save profile', 'Profil speichern') });
    const check = profile.getByRole('checkbox');
    const km = profile.getByLabel(t('km / day', 'km / Tag'));
    await page.evaluate(() => {
      const get = IDBObjectStore.prototype.get;
      document.body.dataset.paceReads = '';
      IDBObjectStore.prototype.get = function (key) {
        if (key === 'personal-ride-times') document.body.dataset.paceReads += 'x';
        return get.call(this, key);
      };
    });
    await bird.click();
    await expect(check).not.toBeChecked();
    await expect(profile).not.toContainText('km/h');
    await expect(page.locator('body')).toHaveAttribute('data-pace-reads', '');
    await check.check();
    await expect(profile).toContainText('20 km/h');
    await expect(page.locator('body')).toHaveAttribute('data-pace-reads', 'x');
    const load = profile.getByRole('combobox').first();
    await load.selectOption('no');
    await expect(profile).toContainText('30 km/h');
    await load.selectOption('yes');
    await expect(profile).toContainText('20 km/h');
    expect(await read()).toBeNull();
    await km.fill('0');
    await expect(save).toBeDisabled();
    await km.fill('65');
    await profile.getByLabel(t('Limit € / day', 'Limit € / Tag')).fill('24,50');
    await profile.getByRole('combobox').last().selectOption('accommodation');
    expect(await profile.evaluate(el => el.scrollWidth <= el.clientWidth && el.querySelector('form')!.scrollWidth <= el.querySelector('form')!.clientWidth)).toBe(true);
    expect((await new AxeBuilder({ page }).include('[data-travel-editor]').analyze()).violations.map(v => v.id)).toEqual([]);
    await save.click();
    await expect(bird).toBeFocused();
    expect(JSON.parse((await read())!)).toEqual({ learn: true, loaded: true, km: 65, up: null, limit: 2450, stay: 'accommodation' });
    await page.reload();
    await withStore(page);
    await page.evaluate(async () => (await __store.openDb()).delete('meta', 'personal-ride-times'));
    await bird.click();
    await expect(km).toHaveValue('65');
    await expect(profile).toContainText(t('No matching rides', 'Noch keine passenden Fahrten'));
    await check.uncheck();
    await page.keyboard.press('Escape');
    await expect(bird).toBeFocused();
    expect(JSON.parse((await read())!).learn).toBe(true);
    await bird.click();
    await check.uncheck();
    await save.click();
    await expect(bird).toBeFocused();
    expect(JSON.parse((await read())!).learn).toBe(false);
    await bird.click();
    page.once('dialog', d => d.accept());
    await profile.getByRole('button', { name: t('Delete profile', 'Profil löschen') }).click();
    await expect(bird).toBeFocused();
    expect(await read()).toBeNull();
    expect(external).toEqual([]);
  } finally { await app.close(); }
});

test('[TRIP-TRAVEL-PROFILE] [FINCH-KNOW] Finch opens You without consent, recover a broken profile without silently opting in', async ({ page }) => {
  await page.addInitScript(k => {
    localStorage.setItem('copilot:language:v1', 'de');
    localStorage.setItem(k, '{"learn":true}');
  }, key);
  const app = await loadApp(page);
  try {
    await page.getByRole('button', { name: 'Finch fragen' }).click();
    const chat = page.locator('[data-finch]');
    await chat.getByRole('textbox').fill('Wo finde ich mein Reiseprofil?');
    await chat.getByRole('textbox').press('Enter');
    await expect(chat.getByRole('log')).toContainText('Du → Reiseprofil');
    await chat.getByRole('link', { name: /Zum Bereich/ }).click();
    await page.locator('[data-travel-profile]').click();
    const profile = page.locator('[data-travel-editor]');
    await expect(profile.getByRole('checkbox')).not.toBeChecked();
    await expect(profile.getByRole('alert')).toContainText('Profil nicht lesbar');
    await expect(profile.getByRole('button', { name: 'Profil speichern' })).toBeDisabled();
    await profile.getByRole('button', { name: 'Finch fragen' }).click();
    await expect(chat).toBeVisible();
    await page.keyboard.press('Escape');
    await expect(profile.getByRole('button', { name: 'Finch fragen' })).toBeFocused();
    page.once('dialog', d => d.accept());
    await profile.getByRole('button', { name: 'Profil löschen' }).click();
    await page.locator('[data-travel-profile]').click();
    await profile.getByLabel('km / Tag').fill('80');
    await page.evaluate(k => {
      const set = Storage.prototype.setItem;
      Storage.prototype.setItem = function (name, value) {
        if (name === k) throw new DOMException('Full', 'QuotaExceededError');
        set.call(this, name, value);
      };
    }, key);
    await profile.getByRole('button', { name: 'Profil speichern' }).click();
    await expect(profile.getByRole('alert')).toContainText('Speichern fehlgeschlagen');
    await expect(profile.getByLabel('km / Tag')).toHaveValue('80');
    expect(await page.evaluate(k => localStorage.getItem(k), key)).toBeNull();
  } finally { await app.close(); }
});

test('[TRIP-TRAVEL-PROFILE] compare with a loaded trip offline, then delete app data without retaining targets', async ({ page }) => {
  await page.clock.setFixedTime(new Date('2027-01-02T11:00:00Z'));
  const app = await loadApp(page);
  try {
    const trip = await preparedTrip(page, 'heidelberg-strasbourg', { nights: 2 });
    const budget = emptyBudget();
    budget.plan.limit = 3500;
    await page.evaluate(async ({ trip, budget }) => {
      const db = await __store.openDb();
      const row = { loaded: true, up: 0, minutes: 180, km: 60 };
      await db.put('meta', [1, 2, 3].map(d => ({ ...row, date: '2026-12-0' + d })), 'personal-ride-times');
      for (const id of ['10', '20']) {
        const plan = { ...trip, departureDate: '2026-11-' + id, stay: 'camping' };
        await db.put('meta', { id, plan, budget, name: 'Private trip', saved: 1, nights: 2 }, 'tour-entry:' + id);
      }
      await navigator.serviceWorker.ready;
    }, { trip, budget });
    await page.reload();
    await withStore(page);
    await goOffline(page);
    await page.locator('[data-trip-details] .trip-step-change').first().click();
    await page.locator('[data-trip-details] [data-travel-profile]').click();
    const dialog = page.locator('[data-travel-editor]');
    await dialog.getByRole('checkbox').check();
    await expect(dialog).toContainText('Past overnight plans · 2');
    await expect(dialog.locator('[role=status]')).toContainText('Camping');
    await expect(dialog.locator('[role=status]')).toContainText('35 €/day');
    await expect(dialog).not.toContainText('Private trip');
    await dialog.getByRole('button', { name: 'Save profile' }).click();
    expect(await page.evaluate(() => __store.readTrip())).toEqual(trip);
    expect(await page.evaluate(k => localStorage.getItem(k), key)).toBeTruthy();
    await page.evaluate(() => __store.deleteCopilotData());
    expect(await page.evaluate(k => localStorage.getItem(k), key)).toBeNull();
  } finally { await app.close(); }
});

for (const fixed of [false, true]) test('[TRIP-TRAVEL-PROFILE] [FINCH-PLAN] apply in preview only, keep explicit wishes ' + fixed, async ({ page }) => {
  const pref = JSON.stringify({ km: 48, up: null, loaded: true, learn: false, stay: 'accommodation', limit: 2200 });
  await page.addInitScript(([k, value]) => localStorage.setItem(k!, value!), [key, pref]);
  const line = await loadFixtureRoute('heidelberg-strasbourg');
  const coordinates = line.points.map(p => [p.lon, p.lat]);
  await page.route('https://geocoding-api.open-meteo.com/**', async r => {
    const name = new URL(r.request().url()).searchParams.get('name')!;
    const [longitude, latitude] = name === 'Heidelberg' ? coordinates[0]! : coordinates.at(-1)!;
    await r.fulfill({ json: { results: [{ name, country: 'Europe', longitude, latitude }] } });
  });
  await page.route('https://routing.openstreetmap.de/**', async r =>
    r.fulfill({ json: { code: 'Ok', routes: [{ geometry: { coordinates } }] } }));
  const app = await loadApp(page, { launch: true, path: '/#/trip' });
  try {
    await withStore(page);
    await page.getByRole('button', { name: 'Ask Finch' }).click();
    const chat = page.locator('[data-finch]');
    const field = chat.getByRole('textbox');
    await field.fill('Plan a trip from Heidelberg to Strasbourg in August' + (fixed ? ' for three days, camping' : ''));
    await field.press('Enter');
    await chat.getByRole('checkbox').check();
    await chat.locator('[type=date]').fill('2027-08-03');
    await chat.getByRole('combobox').selectOption('rail');
    await chat.getByRole('button', { name: 'Find places online' }).click();
    const form = page.locator('[data-plan-ab]');
    for (const name of ['Heidelberg', 'Strasbourg']) await form.locator('.hit').filter({ hasText: name }).click();
    await form.locator('#trip-ab-form > .btn-primary').click();
    const preview = form.locator('[data-journey-preview]');
    const days = preview.getByRole('spinbutton');
    const previous = await days.inputValue();
    const edit = preview.locator('[data-travel-profile]');
    const apply = page.getByRole('button', { name: 'Apply to preview' });
    await edit.click();
    await apply.click();
    await expect(days).toHaveValue(fixed ? '3' : '4');
    await expect(preview.getByRole('combobox')).toHaveValue(fixed ? 'camping' : 'accommodation');
    await expect(preview).toContainText('Over budget');
    await preview.getByRole('button', { name: 'Remove profile from preview' }).click();
    await expect(days).toHaveValue(previous);
    await expect(preview).not.toContainText('Daily limit');
    expect(await page.evaluate(() => __store.readTrip())).toBeNull();
    await days.fill('5');
    await edit.click();
    await page.locator('[data-travel-editor]').getByLabel('Limit € / day').fill('32.51');
    await apply.click();
    await expect(days).toHaveValue('5');
    await preview.getByRole('button', { name: 'Use this trip' }).click();
    await expect.poll(() => page.evaluate(async () => (await __store.readTrip())?.route.stages.length)).toBe(5);
    expect((await page.evaluate(async () => (await __store.openDb()).get('meta', 'route:budget'))).plan.limit).toBe(3251);
    expect(await page.evaluate(k => localStorage.getItem(k), key)).toBe(pref);
  } finally { await app.close(); }
});
