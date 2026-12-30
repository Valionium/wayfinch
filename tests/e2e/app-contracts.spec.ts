import { backToBikeTiles } from './fixtures/bike-tiles.ts';
// The bag planner's side of the contracts with the co-pilot, in a real browser, built with the launch switch on (sub-project 6, group 2).
// qa/contracts.cjs holds the detailed cases on the page's own code; here start-up, the fragment and the address are real.
// Nothing here prints the page: failures compare booleans, counts and short values.
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { expect, test } from '@playwright/test';
import type { Page } from '@playwright/test';
import { goOffline, loadApp, preparedTrip, removeBuilds } from './helpers.ts';
import type { LoadedApp } from './helpers.ts';

let app: LoadedApp | undefined;
test.afterEach(async () => { await app?.close(); app = undefined; });
test.afterAll(() => removeBuilds());
// Storage, workers and contracts, not looks: once per browser size, in the dark theme only, so the run stays inside its time.
test.skip(({ colorScheme }) => colorScheme === 'light', 'storage, not the theme');

const ID = 'fedcba9876543210fedcba9876543210';
const ready = (page: Page) => page.waitForFunction('typeof DRAFT_READY !== "undefined" && DRAFT_READY === true');

/** A new load of the page, as from another screen: a change of fragment alone would not load it again. */
async function openFresh(page: Page, path: string): Promise<void> {
  await page.goto('about:blank');
  await page.goto(`${app!.origin}${path}`, { waitUntil: 'load' });
}

/** The bag planner with a saved plan of three bags, a saved setup and a bike, as a rider leaves it. */
async function plannerWithPlan(page: Page): Promise<void> {
  app = await loadApp(page, { launch: true, path: '/tools/bags/' });
  await ready(page);
  await page.evaluate(`(async () => {
    S.bags = [{ uid: 1, pos: 'seat', L: 14 }, { uid: 2, pos: 'frame', L: 6 }, { uid: 3, pos: 'bar', L: 12 }];
    S.nextUid = 4;
    S.bikeProfile = normaliseBikeProfile({ id: 'bike_e2e', name: 'Tourer' });
    await store.set('loadcheck:bikeProfile', S.bikeProfile);
    await flushDraft();
  })()`);
  expect(await page.evaluate(() => localStorage.getItem('loadcheck:draft') !== null)).toBe(true);
}

test('[C-DELETE] opened from You with a stored request: the plan, bike and the rest are gone before the draft is restored, the fragment goes, an empty plan shows', async ({ page }) => {
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(String(e)));
  await plannerWithPlan(page);
  await page.evaluate((id) => {
    localStorage.setItem('copilot:delete-request:v1', JSON.stringify({ app: 'copilot', kind: 'delete-request', v: 1, id, createdAt: new Date(Date.now() + 1000).toISOString() }));
    localStorage.setItem('copilot:other:v1', '"kept"');
  }, ID);
  await openFresh(page, `/tools/bags/#copilot-delete=${ID}`);
  await ready(page);
  expect(await page.evaluate(() => location.hash)).toBe('');
  const left = await page.evaluate(() => Object.keys(localStorage).filter((k) => k.startsWith('loadcheck:')).sort());
  expect(left).not.toContain('loadcheck:draft');
  expect(left).not.toContain('loadcheck:bikeProfile');
  expect(left).toContain('loadcheck:delete-applied');
  expect(await page.evaluate('S.bags.length')).toBe(0);
  expect(await page.evaluate('S.bikeProfile')).toBeNull();
  await expect(page.locator('#draftBar')).toBeHidden();
  expect(await page.evaluate(() => localStorage.getItem('copilot:other:v1'))).toBe('"kept"');
  expect(await page.evaluate(() => JSON.parse(localStorage.getItem('loadcheck:delete-applied')!).id)).toBe(ID);

  // A new plan after that, and a reload with the same request still stored: the new plan stays.
  await page.evaluate(`(async () => { S.bags = [{ uid: 1, pos: 'seat', L: 10 }]; S.nextUid = 2; await flushDraft(); })()`);
  const draft = await page.evaluate(() => localStorage.getItem('loadcheck:draft'));
  expect(draft).not.toBeNull();
  await openFresh(page, `/tools/bags/#copilot-delete=${ID}`);
  await ready(page);
  expect(await page.evaluate(() => localStorage.getItem('loadcheck:draft'))).toBe(draft);
  expect(await page.evaluate('S.bags.length')).toBe(1);
  expect(errors).toEqual([]);
});

test('[C-DELETE-FRAGMENT] #copilot-delete= with no stored request deletes nothing; the plan is restored and the fragment goes', async ({ page }) => {
  await plannerWithPlan(page);
  const before = await page.evaluate(() => JSON.stringify(Object.fromEntries(Object.keys(localStorage).sort().map((k) => [k, localStorage.getItem(k)]))));
  await openFresh(page, `/tools/bags/#copilot-delete=${ID}`);
  await ready(page);
  expect(await page.evaluate(() => location.hash)).toBe('');
  expect(await page.evaluate('S.bags.length')).toBe(3);
  const after = await page.evaluate(() => JSON.parse(localStorage.getItem('loadcheck:draft')!) as { bags: unknown[] });
  expect(after.bags.length).toBe(3);
  const kept = JSON.parse(before) as Record<string, string>;
  for (const [k, v] of Object.entries(kept)) if (!['loadcheck:summary:v1', 'loadcheck:saved-at:v1'].includes(k)) expect(await page.evaluate((key) => localStorage.getItem(key), k), k).toBe(v);
});

test('[YOU-EXPORT-UI] You backs up and restores bike details, saved setups and the working bags after background deletion', async ({ page }, testInfo) => {
  await plannerWithPlan(page);
  await page.evaluate(`(async () => {
    S.bikeProfile = normaliseBikeProfile({id:'bike_e2e',name:'Tourer',brakes:'hydraulic-disc',frontTyre:'42-622',look:{colour:'#123456'}});
    await bikeStoreSet('loadcheck:bikeProfiles',[S.bikeProfile]);
    await persistBikeProfileSelection();
    const setup=normaliseSetup({...captureDraft(),id:'setup_e2e',name:'Weekend',kind:'general',
      predicted:{mounted:32,kit:22,spare:10,spilled:0,kg:5}});
    await store.set('loadcheck:setups',[setup]);
    await flushDraft();
  })()`);
  await openFresh(page, '/#/you');
  const download = page.waitForEvent('download');
  await page.getByRole('button', { name: 'Export my data' }).click();
  const file = testInfo.outputPath('backup.json');
  await (await download).saveAs(file);
  const backup = JSON.parse(readFileSync(file, 'utf8'));
  expect(backup.bagPlanner.bikeProfiles[0]).toMatchObject({ name: 'Tourer', brakes: 'hydraulic-disc', frontTyre: '42-622', look: { colour: '#123456' } });
  expect(backup.bagPlanner.setups[0].name).toBe('Weekend');
  expect(backup.bagPlanner.draft.bags).toHaveLength(3);

  // An older Wayfinch file can carry rider data without a Bag planner section.
  const older = { ...backup, profile: { ...backup.profile, weightKg: 82 } };
  delete older.bagPlanner;
  await page.getByLabel('Choose a saved Wayfinch file').setInputFiles({
    name: 'older-wayfinch-backup.json',
    mimeType: 'application/json',
    buffer: Buffer.from(JSON.stringify(older)),
  });
  await page.getByRole('button', { name: 'Import this file' }).click();
  await expect(page.locator('[data-imported]')).toContainText('Imported.');
  await expect(page.locator('#you-weight')).toHaveValue('82');
  const afterOlderDownload = page.waitForEvent('download');
  await page.getByRole('button', { name: 'Export my data' }).click();
  const afterOlderFile = testInfo.outputPath('after-older-backup.json');
  await (await afterOlderDownload).saveAs(afterOlderFile);
  const afterOlder = JSON.parse(readFileSync(afterOlderFile, 'utf8'));
  const { bikeProfiles, setups, draft } = backup.bagPlanner;
  expect(afterOlder.bagPlanner).toMatchObject({ bikeProfiles, setups, draft });

  await page.getByRole('button', { name: 'Delete Wayfinch data from this phone' }).click();
  await page.getByRole('checkbox', { name: 'Also delete bag planner data' }).check();
  await page.getByRole('button', { name: 'Delete now', exact: true }).click();
  await expect(page.getByText('Deleted from this device.')).toBeVisible();
  await expect(page).toHaveURL(/#\/you$/);
  expect(await page.evaluate(() => localStorage.getItem('loadcheck:bikeProfiles'))).toBeNull();
  expect(await page.evaluate(() => localStorage.getItem('loadcheck:draft'))).toBeNull();

  await page.getByLabel('Choose a saved Wayfinch file').setInputFiles(file);
  await page.getByRole('button', { name: 'Import this file' }).click();
  await expect(page.locator('[data-imported]')).toContainText('Imported.');
  await expect(page.getByText('Tourer', { exact: true }).first()).toBeVisible();
  await openFresh(page, '/tools/bags/');
  await ready(page);
  const restored = await page.evaluate('({bike:S.bikeProfile,bags:S.bags,setups:SETUPS.map(({name})=>name)})');
  expect(restored).toMatchObject({ bike: { name: 'Tourer', brakes: 'hydraulic-disc', frontTyre: '42-622', look: { colour: '#123456' } }, setups: ['Weekend'], bags: backup.bagPlanner.draft.bags });
});

/** What the emergency switch leaves behind (tools/emergency-worker.js): no registration and none of the site's caches. Data stays. */
async function switchedOff(page: Page): Promise<void> {
  await page.evaluate(async () => {
    for (const r of await navigator.serviceWorker.getRegistrations()) await r.unregister();
    for (const name of await caches.keys()) if (name.startsWith('wayfinch-precache-')) await caches.delete(name);
  });
}
const registrations = (page: Page) => page.evaluate(async () => (await navigator.serviceWorker.getRegistrations()).map((r) => [r.scope, (r.active ?? r.waiting ?? r.installing)?.scriptURL ?? '']));

test('[LC-OFFLINE-SITE] Make available offline at /tools/bags/ registers the site\'s /offline-worker.js at scope /, and the panel reports that copy', async ({ page }) => {
  app = await loadApp(page, { launch: true, path: '/tools/bags/' });
  await ready(page);
  expect(await registrations(page)).toEqual([]);
  await page.evaluate('prepareOfflinePacking()');
  await page.waitForFunction('OFFLINE_PACKING.cacheReady === true && OFFLINE_PACKING.busy === false', undefined, { timeout: 30_000 });
  expect(await registrations(page)).toEqual([[`${app.origin}/`, `${app.origin}/offline-worker.js`]]);
  expect(await page.evaluate('OFFLINE_PACKING.error')).toBe('');
  await expect(page.locator('#offlinePackingPanel')).toContainText('Ready on this device');
});

test('[LC-OFFLINE-AGAIN] after the switch took the copy: one line, its tap brings the copy back and the line goes; Not now ends it for good; a rider who never had it never sees it', async ({ page }) => {
  app = await loadApp(page, { launch: true, path: '/tools/bags/' });
  await ready(page);
  await page.waitForFunction('OFFLINE_PACKING.checked === true');
  await expect(page.locator('#offlineAgainBar')).toBeHidden();   // never had it
  await page.evaluate('prepareOfflinePacking()');
  await page.waitForFunction('OFFLINE_PACKING.cacheReady === true && OFFLINE_PACKING.busy === false', undefined, { timeout: 30_000 });
  await expect.poll(() => page.evaluate(() => localStorage.getItem('loadcheck:offline-had'))).not.toBeNull();

  await switchedOff(page);
  await openFresh(page, '/tools/bags/');
  await ready(page);
  await expect(page.locator('#offlineAgainBar')).toBeVisible();
  await expect(page.locator('#offlineAgainText')).toContainText('Make available offline');
  await page.locator('#offlineAgainSave').click();
  await expect(page.locator('#offlineAgainBar')).toBeHidden({ timeout: 30_000 });
  expect(await registrations(page)).toEqual([[`${app.origin}/`, `${app.origin}/offline-worker.js`]]);

  await switchedOff(page);
  await openFresh(page, '/tools/bags/');
  await ready(page);
  await expect(page.locator('#offlineAgainBar')).toBeVisible();
  await page.locator('#offlineAgainLater').click();
  await expect(page.locator('#offlineAgainBar')).toBeHidden();
  await openFresh(page, '/tools/bags/');
  await ready(page);
  await page.waitForFunction('OFFLINE_PACKING.checked === true');
  await page.waitForTimeout(300);
  await expect(page.locator('#offlineAgainBar')).toBeHidden();
});

/** The home-screen app: no browser bar, so no Back button but the page's own. Chromium can't be put in an installed window here,
 *  so the page is told it is one before any script, as app-flight's FLOW-INSTALL-OFFLINE does. */
async function standalone(page: Page): Promise<void> {
  await page.addInitScript(() => {
    const real = window.matchMedia.bind(window);
    window.matchMedia = (q: string) => (/display-mode:\s*standalone/.test(q)
      ? ({ matches: true, media: q, onchange: null, addEventListener() {}, removeEventListener() {}, addListener() {}, removeListener() {}, dispatchEvent: () => false } as MediaQueryList)
      : real(q));
  });
}

test('[LC-BACK] in the home-screen app, Back to Wayfinch is always at the top and goes to Tools; after Bike details from You, back to You', async ({ page }) => {
  await standalone(page);
  app = await loadApp(page, { launch: true, path: '/tools/bags/' });
  await ready(page);
  expect(await page.evaluate(() => matchMedia('(display-mode: standalone)').matches)).toBe(true);
  const back = page.locator('#backToWayfinch');
  await expect(back).toBeVisible();
  await expect(back).toHaveText(/Back to Wayfinch/);
  await expect(back).toHaveAttribute('href', '/#/tools');
  // still there, at the top, far down the page
  await page.evaluate(() => window.scrollTo(0, document.body.scrollHeight));
  await expect(back).toBeInViewport();
  // after Bike details opened from You, it goes back to You
  await openFresh(page, '/tools/bags/#bike-details=new&back=you');
  await ready(page);
  expect(await page.evaluate(() => matchMedia('(display-mode: standalone)').matches)).toBe(true);
  await expect(page.locator('#bikeDetailsBox')).toBeVisible();
  await expect(back).toHaveAttribute('href', '/#/you');
  // Bike details is open over the page: its own Back to You, at its top, goes there
  await expect(page.locator('#bikeDetailsBack')).toHaveAttribute('href', '/#/you');
  await page.locator('#bikeDetailsBack').click();
  await page.waitForURL(`${app.origin}/#/you`);
  expect(new URL(page.url()).pathname).toBe('/');
  // and closing Bike details itself goes back to You too (owner's try-out, 5 Nov 2026, BK-RETURN)
  await openFresh(page, '/tools/bags/#bike-details=new&back=you');
  await ready(page);
  await expect(page.locator('#bikeDetailsBox')).toBeVisible();
  await backToBikeTiles(page, 'bikeQuickGroup');
  await page.locator('#bikeDetailsClose').click();
  await page.waitForURL(`${app.origin}/#/you`);
  expect(new URL(page.url()).pathname).toBe('/');
});

test('[LC-BACK] returns to Wayfinch when Back first lands on another planner history entry', async ({ page }) => {
  app = await loadApp(page, { launch: true, path: '/#/tools' });
  await Promise.all([
    page.waitForURL(`${app.origin}/tools/bags/`),
    page.evaluate(() => location.assign('/tools/bags/')),
  ]);
  await ready(page);
  expect(new URL(await page.evaluate(() => document.referrer)).pathname).toBe('/');
  await page.evaluate(() => history.pushState(null, '', '#planner-entry'));
  await page.locator('#backToWayfinch').click();
  await expect(page).toHaveURL(`${app.origin}/#/tools`);
});

test('the kit lists distinct food durations and updates the carried volume', async ({ page }) => {
  app = await loadApp(page, { launch: true, path: '/tools/bags/' });
  await ready(page);
  await page.evaluate("S.nights=0; S.foodMode=2; chooseKitItem('food',true); go(3)");
  const food = page.locator('#kitList [data-k="food"]');
  const choices = food.locator('.foodsel button');
  await expect(food).toContainText('(1 day)');
  await expect(choices).toHaveCount(0);
  const oneDayVolume = await food.locator('.kv').innerText();

  await page.evaluate('S.nights=1; renderKit()');
  await expect(choices).toHaveText(['1 day', 'whole trip']);
  await expect(food.getByRole('button', { name: 'whole trip' })).toHaveAttribute('aria-pressed', 'true');
  await food.getByRole('button', { name: '1 day' }).click();
  await expect(food.locator('.kv')).toHaveText(oneDayVolume);

  await page.evaluate('S.nights=2; renderKit()');
  await expect(choices).toHaveText(['1 day', '2 days', 'whole trip']);
  const wholeTrip = food.getByRole('button', { name: 'whole trip' });
  await wholeTrip.click();
  await expect(wholeTrip).toBeFocused();
  await expect(food).toContainText('(3 days)');
  await expect(food.locator('.kv')).not.toHaveText(oneDayVolume);
});

test('[C-HANDOFF] Trip offers the planner on its own and passes the current route offline', async ({ page }) => {
  app = await loadApp(page, { launch: true, path: '/#/trip' });
  const trip = await preparedTrip(page, 'heidelberg-strasbourg');
  await page.reload();
  const bags = page.locator('[data-step="bags"]');
  const openBags = bags.getByRole('button', { name: 'Bags', exact: true });

  await openBags.click();
  await bags.getByRole('button', { name: 'Bag details & kit' }).waitFor();
  await bags.locator('[data-planner-options] > summary').click();
  await bags.getByRole('link', { name: 'Open without this trip' }).click();
  await ready(page);
  await expect(page.locator('#s1')).toBeVisible();
  expect(await page.evaluate('S.gpx === null')).toBe(true);
  await expect(page.locator('#handoffBar')).toBeHidden();
  await page.locator('#backToWayfinch').click();
  await expect(page).toHaveURL(`${app.origin}/#/trip`);
  await page.evaluate(async () => {
    await navigator.serviceWorker.ready;
    if (!navigator.serviceWorker.controller) {
      await new Promise<void>((resolve) => navigator.serviceWorker.addEventListener('controllerchange', () => resolve(), { once: true }));
    }
  });
  await goOffline(page);
  await page.reload({ waitUntil: 'domcontentloaded' });

  await openBags.click();
  await bags.locator('[data-planner-options] > summary').click();
  await bags.getByRole('button', { name: 'Pack for this trip' }).click();
  await ready(page);
  await expect(page.locator('#handoffUndo')).toBeVisible({ timeout: 20_000 });
  await expect(page).toHaveURL(`${app.origin}/tools/bags/`);
  expect(await page.evaluate('S.gpx?.name')).toBe(trip.route.name);
});

test('[C-HANDOFF] a trip from Wayfinch in a real browser: the bar asks, Apply loads the route and its settings, Undo brings the plan back, Back goes to Trip', async ({ page }) => {
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(String(e)));
  await plannerWithPlan(page);
  const gpx = readFileSync(join(process.cwd(), 'contracts', 'handoff', 'heidelberg-strasbourg.gpx'), 'utf8');
  // the co-pilot's database as it makes it (src/store/db.ts), with the handoff the co-pilot wrote
  await page.evaluate(async ({ gpx, id }) => {
    await new Promise<void>((resolve, reject) => {
      const req = indexedDB.open('copilot', 1);
      req.onupgradeneeded = () => { req.result.createObjectStore('handoffs'); };
      req.onsuccess = () => {
        const db = req.result;
        const tx = db.transaction('handoffs', 'readwrite');
        tx.objectStore('handoffs').put({ id, gpx, createdAt: new Date().toISOString() }, id);
        tx.oncomplete = () => { db.close(); resolve(); };
        tx.onerror = () => reject(tx.error);
      };
      req.onerror = () => reject(req.error);
    });
    localStorage.setItem('copilot:handoff:v1', JSON.stringify({ app: 'copilot', kind: 'handoff', v: 1, id, createdAt: new Date().toISOString() }));
  }, { gpx, id: ID });
  const before = await page.evaluate('JSON.stringify(captureDraft())');
  await openFresh(page, `/tools/bags/#copilot-handoff=${ID}`);
  await ready(page);
  await expect(page.locator('#handoffBar')).toBeVisible();
  await expect(page.locator('#handoffText')).toContainText('A trip from Wayfinch');
  await expect(page.locator('#handoffUndo')).toBeHidden();
  await page.locator('#handoffApply').click();
  await expect(page.locator('#handoffUndo')).toBeVisible({ timeout: 20_000 });
  await expect(page.locator('#handoffCancel')).toBeHidden();
  await expect(page.locator('#handoffApply')).toBeHidden();
  expect(await page.evaluate('[S.nights, S.pace, S.sleep, S.flatKph, S.departureDate, S.place && S.place.name]')).toEqual([2, 'hard', 'mixed', 22, '2026-06-12', 'Heidelberg']);
  expect(await page.evaluate('S.bags.length')).toBe(3);
  expect(await page.evaluate(() => location.hash)).toBe('');
  expect(await page.evaluate(() => JSON.parse(localStorage.getItem('loadcheck:handoff-done')!).outcome)).toBe('applied');
  await expect(page.locator('#backToWayfinch')).toHaveAttribute('href', '/#/trip');
  await page.locator('#handoffUndo').click();
  expect(await page.evaluate('JSON.stringify(captureDraft())')).toBe(before);
  expect(errors).toEqual([]);
});

/** The co-pilot's handoff as it writes it (src/store/db.ts and src/ui/trip/handoff.ts): the GPX in its database, the envelope. */
async function handOver(page: Page, gpx: string): Promise<void> {
  await page.evaluate(async ({ gpx, id }) => {
    await new Promise<void>((resolve, reject) => {
      const req = indexedDB.open('copilot', 1);
      req.onupgradeneeded = () => { req.result.createObjectStore('handoffs'); };
      req.onsuccess = () => {
        const tx = req.result.transaction('handoffs', 'readwrite');
        tx.objectStore('handoffs').put({ id, gpx, createdAt: new Date().toISOString() }, id);
        tx.oncomplete = () => { req.result.close(); resolve(); };
        tx.onerror = () => reject(tx.error);
      };
      req.onerror = () => reject(req.error);
    });
    localStorage.setItem('copilot:handoff:v1', JSON.stringify({ app: 'copilot', kind: 'handoff', v: 1, id, createdAt: new Date().toISOString() }));
  }, { gpx, id: ID });
}
const handoffFixture = () => readFileSync(join(process.cwd(), 'contracts', 'handoff', 'heidelberg-strasbourg.gpx'), 'utf8');

test('[TRIP-BAGS-LONG] a 2-night trip from Wayfinch in a real browser: Plan bags for this trip opens Bags with a new trip setup and the plan before kept; Undo brings it all back', async ({ page }) => {
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(String(e)));
  await plannerWithPlan(page);
  await handOver(page, handoffFixture());
  const before = await page.evaluate('JSON.stringify(captureDraft())');
  const setupsBefore = await page.evaluate('JSON.stringify(storedSetupsLocal())');   // the setups as the page reads its two lists
  await openFresh(page, `/tools/bags/#copilot-handoff=${ID}`);
  await ready(page);
  await expect(page.locator('#handoffText')).toContainText('Plan bags for this trip?');
  await expect(page.locator('#handoffApply')).toHaveText('Use only the route');
  await page.locator('#handoffPlan').click();
  await expect(page.locator('#handoffUndo')).toBeVisible({ timeout: 20_000 });
  await expect(page.locator('#handoffText')).toContainText('Planned for Heidelberg → Strasbourg');
  await expect(page.locator('#handoffPlan')).toBeHidden();
  await expect(page.locator('#s2')).toBeVisible();
  expect(await page.evaluate('[S.step, S.nights, S.place && S.place.name]')).toEqual([2, 2, 'Heidelberg']);
  const stored = await page.evaluate('storedSetupsLocal()') as Array<{ name: string; forRoute?: { hash: string } }>;
  const [made, kept] = stored;
  expect(made!.name).toBe('Heidelberg → Strasbourg, 12 Jun');
  expect(made!.forRoute!.hash).toMatch(/^[0-9a-f]{64}$/);
  expect(kept!.name).toMatch(/^Before Heidelberg → Strasbourg, /);
  expect(await page.evaluate(() => JSON.parse(localStorage.getItem('loadcheck:handoff-done')!).outcome)).toBe('applied');
  await expect(page.locator('#backToWayfinch')).toHaveAttribute('href', '/#/trip');
  await page.locator('#handoffUndo').click();
  await expect(page.locator('#handoffText')).toContainText('Undone');
  expect(await page.evaluate('JSON.stringify(captureDraft())')).toBe(before);
  expect(await page.evaluate('JSON.stringify(storedSetupsLocal())')).toBe(setupsBefore);
  expect(errors).toEqual([]);
});

test('[TRIP-BAGS-LONG] in a real browser, Undo never deletes a setup the rider changed and never drops later work (review of PR 80, I2)', async ({ page }) => {
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(String(e)));
  await plannerWithPlan(page);
  await handOver(page, handoffFixture());
  await openFresh(page, `/tools/bags/#copilot-handoff=${ID}`);
  await ready(page);
  await page.locator('#handoffPlan').click();
  await expect(page.locator('#handoffUndo')).toBeVisible({ timeout: 20_000 });
  // the rider goes on: a bag made bigger at Bags, the new trip setup marked general with a note of the rider's own
  await page.evaluate(`(async () => {
    S.bags[0].L = 20; S.bags[0].userL = true; renderBags(); queueDraftSave();
    await setSetupKind(SETUPS[0].id, 'general'); await saveSetupNote(SETUPS[0].id, 'Our own note');
  })()`);
  const work = await page.evaluate('JSON.stringify(captureDraft())');
  const made = await page.evaluate('SETUPS[0].id');
  await page.locator('#handoffUndo').click();
  await expect(page.locator('#handoffText')).toContainText('Nothing is undone');
  await expect(page.locator('#handoffUndo')).toBeHidden();
  expect(await page.evaluate('JSON.stringify(captureDraft())')).toBe(work);
  const stored = await page.evaluate('storedSetupsLocal()') as Array<{ id: string; kind?: string; note: string }>;
  expect(stored.find((s) => s.id === made)).toMatchObject({ kind: 'general', note: 'Our own note' });
  expect(errors).toEqual([]);
});

test('[TRIP-SMALL] a day ride from Wayfinch in a real browser: the small view shows the bike with its bags and what is in each bag, nothing else; the full planner is one tap away', async ({ page }) => {
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(String(e)));
  await plannerWithPlan(page);
  await handOver(page, handoffFixture().replace('nights="2"', 'nights="0"'));
  await openFresh(page, `/tools/bags/#copilot-handoff=${ID}`);
  await ready(page);
  await expect(page.locator('#handoffText')).toContainText('a day ride');
  await page.locator('#handoffPlan').click();
  await expect(page.locator('#handoffUndo')).toBeVisible({ timeout: 20_000 });
  await expect(page.locator('#smallHead')).toBeVisible();
  await expect(page.locator('#smallTripLine')).toContainText('day ride');
  await expect(page.locator('#rigSvg')).toBeVisible();
  // owner, 9 Nov 2026: per bag a plain list of what goes in it, and water in one line (it was the packing checklist's groups)
  await expect(page.locator('#smallBags .small-bag').first()).toBeVisible();
  await expect(page.locator('#smallWater')).toContainText('Water');
  for (const hidden of ['header.mast', '#crumbs', '#resultBox', '#modeBar', '#verdictBox', '.nightsbar', '#rigTools', '#rigFoot', '#packingChecklist', '#walkthroughOpen', '#draftBar'])
    await expect(page.locator(hidden).first()).toBeHidden();
  await expect(page.locator('.wf-bar')).toBeVisible();   // the one top bar stays, and reads as part of Trip
  await expect(page.locator('#backToWayfinch')).toHaveText('← Back to Trip');
  expect(await page.evaluate('[S.step, S.nights]')).toEqual([4, 0]);
  // the balancing runs in slices since the owner's choice of 9 Nov 2026 (wider balancing): once it has answered, with its line in the
  // small view when it moved things, the tap below changes nothing of the plan
  await page.waitForFunction('!BALANCE.run && !BALANCE.loading', null, { timeout: 30_000 });
  await page.evaluate(() => new Promise((r) => setTimeout(r, 50)));   // the packing check drawn after the landing
  const plan = await page.evaluate('JSON.stringify(currentPlan())');
  await page.locator('#smallFull').click();
  await expect(page.locator('#smallHead')).toBeHidden();
  await expect(page.locator('#crumbs')).toBeVisible();
  await expect(page.locator('#resultBox')).toBeVisible();
  await expect(page.locator('#backToWayfinch')).toHaveText('← Back to Wayfinch');
  expect(await page.evaluate('JSON.stringify(currentPlan())')).toBe(plan);
  expect(errors).toEqual([]);
});

/** The owner's kind of day ride (9 Nov 2026): the fixture's first 40 km or so, a few hundred metres of climbing, 0 nights, in November. */
function ownersDayRide(): string {
  const src = handoffFixture();
  const pts = [...src.matchAll(/<trkpt lat="([\d.]+)" lon="([\d.]+)"><ele>([\d.]+)<\/ele><\/trkpt>/g)].slice(0, 400);
  const body = pts.map(([, la, lo, e], i) => `<trkpt lat="${la}" lon="${lo}"><ele>${(+e! + 90 * Math.sin((i / 400) * Math.PI * 3) ** 2).toFixed(1)}</ele></trkpt>`).join('\n');
  return src.replace(/<trkseg>[\s\S]*<\/trkseg>/, `<trkseg>\n${body}\n</trkseg>`)
    .replace('nights="2" departureDate="2026-06-12" month="6" sleep="mixed" pace="hard" flatKph="22" startName="Heidelberg" endName="Strasbourg"',
      'nights="0" departureDate="2026-11-15" month="11" sleep="indoor" pace="sporting" flatKph="22" startName="Heidelberg" endName="Bruchsal"');
}

/** How many of a grid of points over the drawn bottle lie inside the drawn frame bag (0: side by side, no overlap). */
async function bagOverBottle(page: Page): Promise<number> {
  return page.evaluate(() => {
    const shell = document.querySelector('#bagLayer .bagg[aria-label="Open Frame bag contents"] .bag-shell') as SVGGeometryElement | null;
    const bottle = document.querySelector('#bottleLayer rect.bottle') as SVGRectElement | null;
    if (!shell || !bottle) return -1;
    const toShell = shell.getScreenCTM()!.inverse().multiply(bottle.getScreenCTM()!);
    const [x, y, w, h] = ['x', 'y', 'width', 'height'].map((a) => +bottle.getAttribute(a)!);
    let n = 0;
    for (let i = 0; i <= 8; i++) for (let j = 0; j <= 16; j++) if (shell.isPointInFill(new DOMPoint(x! + (w! * i) / 8, y! + (h! * j) / 16).matrixTransform(toShell))) n++;
    return n;
  });
}

test('[TRIP-DAY-BAGS] the owner\'s day ride in a real browser: no bike, no bags and an empty general setup still give bags that hold the day\'s essentials, nothing over; the empty setup stays as it was', async ({ page }) => {
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(String(e)));
  app = await loadApp(page, { launch: true, path: '/tools/bags/' });
  await ready(page);
  await page.evaluate(`(async () => {
    S.bags = []; S.nights = 0; S.month = new Date().getMonth(); S.bikeProfile = null; applyTripKitDefaults();   // a fresh plan with nothing of the rider's in it, in any month
    SETUPS.unshift({ ...snapshotSetup('November · 0 nights', ''), thumb: '', kind: 'general' }); await store.set(SETUP_KEY, SETUPS);
    await flushDraft();
  })()`);
  const setupsBefore = await page.evaluate('JSON.stringify(storedSetupsLocal())');
  await handOver(page, ownersDayRide());
  await openFresh(page, `/tools/bags/#copilot-handoff=${ID}`);
  await ready(page);
  // nothing of the rider's to replace: planned at once, with Undo (the owner's ruling of 14 Nov 2026, sweep #29)
  await expect(page.locator('#handoffUndo')).toBeVisible({ timeout: 20_000 });
  await expect(page.locator('#handoffText')).toContainText('November · 0 nights has no bags, so it is not used');
  // a short ride (owner, 10 Nov 2026: no first aid kit, the sunscreen put on and the long gloves worn): the 1.2 L top tube bag alone
  await expect(page.locator('#handoffText')).toContainText('a bottle cage and a top tube bag');
  // an afternoon ride: one bottle, the top tube bag, no seat pack; the jacket a cold November day calls for is worn
  // and one spare tube rides (owner, 9 Nov 2026: "Worn, one spare tube"); the phone in the bib shorts pocket, the pockets counted as
  // carried room (owner, 9 Nov 2026), so in no bag
  const state = await page.evaluate(`(() => { const A = currentPlan(); return { pos: S.bags.map(b => b.pos), spill: A.spill.length, out: A.reach.outOfReach.length,
    kit: ['docs','cash','phone','snacks','lock','bank'].map(id => carrying(id)), km: Math.round(planRoute().distanceKm),
    phone: A.items.phone ? A.units[A.items.phone[0][0]].pos : pocketPlaces().phone }; })()`);
  expect(state).toEqual({ pos: ['bottle', 'top'], spill: 0, out: 0, kit: [true, true, true, true, false, false], km: 40, phone: 'bib' });
  // the typical 1.2 L top tube bag, never grown; the half frame bag beside the bottle for what is still over, up to 4.5 L (owner, 9 Nov 2026:
  // a top tube bag is usually 1.2 L, the extra goes into the frame bag, the frame bag only when really necessary)
  expect(await page.evaluate(`S.bags.filter(b => b.pos === 'top').map(b => b.L)`)).toEqual([1.2]);
  // and no frame bag: the top tube bag holds what is left once the pockets are counted (owner, 10 Nov 2026)
  expect(await page.evaluate(`S.bags.some(b => b.pos === 'frame')`)).toBe(false);
  // the pockets: one plain line, and two switches of 44 px, on, that the keyboard reaches
  await expect(page.locator('#smallPockets')).toContainText('In your bib shorts pocket: phone');
  for (const name of ['Jersey pockets', 'Bib shorts pockets']) {
    const sw = page.getByRole('switch', { name });
    await expect(sw).toBeChecked();
    expect((await page.locator('#smallPockets .pocket-switch', { hasText: name }).boundingBox())!.height).toBeGreaterThanOrEqual(44);
  }
  await page.getByRole('switch', { name: 'Jersey pockets' }).focus();
  await page.keyboard.press('Space');
  await expect(page.getByRole('switch', { name: 'Jersey pockets' })).not.toBeChecked();
  await expect(page.getByRole('switch', { name: 'Jersey pockets' })).toBeFocused();
  await expect(page.locator('#smallPockets')).not.toContainText('In your jersey pockets');
  expect(await page.evaluate('captureDraft().pockets')).toMatchObject({ jersey: false, bib: true });
  await expect(page.locator('#smallPockets')).toContainText('Bags planned again for your pockets:');
  await page.keyboard.press('Space');
  await expect(page.getByRole('switch', { name: 'Jersey pockets' })).toBeChecked();
  await expect(page.locator('#smallOver')).toBeHidden();
  // nothing over the bottle in the drawing (owner, 9 Nov 2026); since 10 Nov 2026 there is no frame bag on this ride at all
  expect(await page.evaluate(`S.bags.some(b => b.pos === 'frame')`)).toBe(false);
  expect(await bagOverBottle(page)).toBe(-1);   // no frame bag drawn, so none over the bottle
  await expect(page.locator('#smallLeft')).toBeHidden();
  await expect(page.locator('#smallBags h3')).toHaveText(['Top tube bag']);
  await expect(page.locator('#smallWater')).toHaveText('Water: one bottle (0.75 L) in the frame cage. Refill on the way.');
  await expect(page.locator('#smallWear')).toHaveText('Wear: insulated jacket and long gloves.');
  await expect(page.locator('#smallBags li', { hasText: 'Spare tube' })).toHaveText('Spare tube');
  // the footer: the legal link stays reachable, in plain type; no Load Check tagline (review of PR 92, M6)
  await expect(page.locator('.sitefoot>span')).toBeHidden();
  await expect(page.locator('#legalBtn')).toBeVisible();
  expect(await page.locator('#legalBtn').evaluate((b) => { const s = getComputedStyle(b); return [s.textTransform, s.fontFamily === getComputedStyle(document.body).fontFamily, b.getBoundingClientRect().height >= 44]; }))
    .toEqual(['none', true, true]);
  // "← Back to Trip" starts where the column starts, on a wide window too (M7)
  const left = await page.evaluate(() => [document.getElementById('backToWayfinch')!.getBoundingClientRect().left, document.getElementById('smallTitle')!.getBoundingClientRect().left]);
  expect(Math.abs(left[0]! - left[1]!)).toBeLessThanOrEqual(1);
  await expect(page.locator('#smallTripLine')).toHaveText('Heidelberg → Bruchsal · 15 Nov · 40 km · day ride');
  // the full planner is a secondary button at the end, and Undo is reachable by keyboard
  await expect(page.locator('#smallFull')).not.toHaveClass(/\bgo\b/);
  await page.locator('#handoffUndo').focus();
  await expect(page.locator('#handoffUndo')).toBeFocused();
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
  // the rider's setups: the empty general setup byte for byte; the two new ones are the plan before and the trip setup
  const after = await page.evaluate('storedSetupsLocal()') as Array<{ name: string }>;
  expect(after.map((s) => s.name)).toEqual([expect.stringMatching(/^Heidelberg → Bruchsal, 15 Nov$/), 'November · 0 nights']);
  expect(JSON.stringify(after.slice(1))).toBe(setupsBefore);
  await page.locator('#handoffUndo').click();
  await expect(page.locator('#handoffText')).toContainText('Undone');
  expect(await page.evaluate('JSON.stringify(storedSetupsLocal())')).toBe(setupsBefore);
  expect(errors).toEqual([]);
});

test('[TRIP-DAY-BAGS] in the full planner the day ride\'s tube reads as one tube for a day ride, never "×2" or "yours" (review of PR 95, I1)', async ({ page }) => {
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(String(e)));
  app = await loadApp(page, { launch: true, path: '/tools/bags/' });
  await ready(page);
  await page.evaluate(`(async () => { S.bags = []; S.nights = 0; S.month = new Date().getMonth(); S.bikeProfile = null; S.custom = {}; applyTripKitDefaults(); await flushDraft(); })()`);
  await handOver(page, ownersDayRide());
  await openFresh(page, `/tools/bags/#copilot-handoff=${ID}`);
  await ready(page);   // nothing of the rider's to replace: planned at once (sweep #29)
  await expect(page.locator('#handoffUndo')).toBeVisible({ timeout: 20_000 });
  await page.locator('#smallFull').click();
  await page.evaluate('S.adv = true; go(3); renderKit();');
  await expect(page.locator('.kititem[data-k="tubes"] .kn')).toHaveText('Spare tube (one, for a day ride)');
  await expect(page.locator('.reset[data-reset="tubes"]')).toHaveText('Reset to two tubes, 0.7 L');
  // nowhere a rider can read or hear does the one-tube day kit say "×2" (review of PR 100, B1): the Kit and Check steps, the per-bag
  // lists, the move and reach lists, the quantity buttons and the bag popover, read as text and as accessible names
  const seen = async () => page.evaluate(() => [document.body.innerText, ...[...document.querySelectorAll('[aria-label]')].map((e) => e.getAttribute('aria-label'))].join(' | '));
  const texts = [await seen()];
  await page.evaluate('go(4); renderResult();');
  texts.push(await seen());
  await page.evaluate('openBagPop((P => P.items.tubes[0][0])(currentPlan()))');
  texts.push(await seen());
  const all = texts.join(' | ');
  expect(all).toContain('Spare tube (one, for a day ride)');
  expect(all).not.toMatch(/Spare tubes ×2/);
  // what rides in the pockets is in the packing checklist and is ticked like any row (re-check of PR 106, R2)
  await page.evaluate('closeBagPop(); go(4); renderResult(); document.querySelectorAll(".packing-disclosure").forEach(d => { d.open = true; });');
  const rain = page.locator('[data-checklist-item="rain"]');
  await expect(rain).toHaveCount(1);
  if (await page.locator('#maxWeightBox').isVisible()) await page.locator('#mwClose').click();   // the full planner's own question first
  await rain.check();
  await expect(page.locator('[data-checklist-item="rain"]')).toBeChecked();
  expect(await page.evaluate('S.packed.rain === true')).toBe(true);
  expect(errors).toEqual([]);
});

test('[BK-FORK-SAVE] the trip handoff leaves the bike alone: a fork\'s own two colours stay in the plan\'s bike, its saved copy and the draft', async ({ page }) => {
  await plannerWithPlan(page);
  const FORK = { kind: 'pattern', pattern: 'camo', pair: 2, colours: ['#2f7d4f', '#f1c232'] };
  await page.evaluate(`(async () => {
    S.bikeProfile = normaliseBikeProfile({ id: 'bike_e2e', name: 'Tourer', look: { colour: '#2563b8', paint: { fork: ${JSON.stringify(FORK)} } } });
    await store.set('loadcheck:bikeProfile', S.bikeProfile);
    await bikeStoreSet(BIKE_PROFILE_KEY, [S.bikeProfile]);
    await flushDraft();
  })()`);
  const gpx = readFileSync(join(process.cwd(), 'contracts', 'handoff', 'heidelberg-strasbourg.gpx'), 'utf8');
  await page.evaluate(async ({ gpx, id }) => {
    await new Promise<void>((resolve, reject) => {
      const req = indexedDB.open('copilot', 1);
      req.onupgradeneeded = () => { req.result.createObjectStore('handoffs'); };
      req.onsuccess = () => {
        const tx = req.result.transaction('handoffs', 'readwrite');
        tx.objectStore('handoffs').put({ id, gpx, createdAt: new Date().toISOString() }, id);
        tx.oncomplete = () => { req.result.close(); resolve(); };
        tx.onerror = () => reject(tx.error);
      };
      req.onerror = () => reject(req.error);
    });
    localStorage.setItem('copilot:handoff:v1', JSON.stringify({ app: 'copilot', kind: 'handoff', v: 1, id, createdAt: new Date().toISOString() }));
  }, { gpx, id: ID });
  const stored = () => page.evaluate(() => ['loadcheck:bikeProfile', 'loadcheck:bikeProfiles', 'loadcheck:draft'].map((k) => localStorage.getItem(k)));
  const [bike, list] = await stored();
  expect(JSON.parse(bike!).look.paint.fork).toEqual(FORK);
  await openFresh(page, `/tools/bags/#copilot-handoff=${ID}`);
  await ready(page);
  await page.locator('#handoffApply').click();
  await expect(page.locator('#handoffUndo')).toBeVisible({ timeout: 20_000 });
  expect(await page.evaluate('S.place && S.place.name')).toBe('Heidelberg');   // the trip came in
  expect(await page.evaluate('JSON.stringify(S.bikeProfile.look.paint.fork)')).toBe(JSON.stringify(FORK));
  await page.evaluate('flushDraft()');
  expect(JSON.parse((await stored())[2]!).bikeProfile.look.paint.fork).toEqual(FORK);
  const [bikeAfter, listAfter] = await stored();
  expect(bikeAfter).toBe(bike);
  expect(listAfter).toBe(list);
});

test('[LC-OFFLINE-AGAIN] after the switch took the copy, opening Wayfinch at / brings it back by itself; the bag planner then has nothing to say (review M8)', async ({ page }) => {
  app = await loadApp(page, { launch: true, path: '/' });
  await expect.poll(async () => (await registrations(page)).length, { timeout: 30_000 }).toBe(1);
  await expect.poll(() => page.evaluate(async () => (await caches.keys()).some((n) => n.startsWith('wayfinch-precache-'))), { timeout: 30_000 }).toBe(true);
  await page.evaluate(() => localStorage.setItem('loadcheck:offline-had', JSON.stringify({ app: 'load-check', kind: 'offline-had', v: 1 })));
  await switchedOff(page);
  expect(await registrations(page)).toEqual([]);
  // the co-pilot registers the site's worker at every start, with no tap (src/ui/register.ts, APP-REGISTER)
  await openFresh(page, '/');
  await expect.poll(async () => (await registrations(page)).map((r) => r[1]), { timeout: 30_000 }).toEqual([`${app.origin}/offline-worker.js`]);
  await expect.poll(() => page.evaluate(async () => (await caches.keys()).some((n) => n.startsWith('wayfinch-precache-'))), { timeout: 30_000 }).toBe(true);
  await openFresh(page, '/tools/bags/');
  await ready(page);
  await page.waitForFunction('OFFLINE_PACKING.checked === true', undefined, { timeout: 30_000 });
  await page.waitForTimeout(300);
  await expect(page.locator('#offlineAgainBar')).toBeHidden();
});
