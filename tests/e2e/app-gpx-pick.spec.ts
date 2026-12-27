// The GPX pickers on an iPhone (owner's check, 6 November 2026): iOS turns a file input's accept list into its own file types and
// has none for .gpx, so with ".gpx,application/gpx+xml,…" every GPX file was greyed out. Both pickers (Trip's and the bag planner's)
// now take any file, and the reading itself refuses what is not a GPX, with the same words as before. WebKit walks the Trip path in
// the smoke set (app-smoke.spec.ts). Nothing here prints the page: failures compare booleans, counts and short values.
import { expect, test } from '@playwright/test';
import type { Page } from '@playwright/test';
import { fixtureGpx, gpxText } from '../fixtures/gpx.ts';
import { loadApp, removeBuilds } from './helpers.ts';
import type { LoadedApp } from './helpers.ts';

let app: LoadedApp | undefined;
test.afterEach(async () => { await app?.close(); app = undefined; });
test.afterAll(() => removeBuilds());

const UNREADABLE = 'That did not read as a GPX track or route with valid coordinates.';
// A 1 x 1 PNG, as a photo from the camera roll would be.
const PNG = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==', 'base64');
const notGpx = [
  { name: 'export.json', mimeType: 'application/json', buffer: Buffer.from('{"app":"loadcheck","v":1}') },
  { name: 'IMG_0001.png', mimeType: 'image/png', buffer: PNG },
  { name: 'empty.gpx', mimeType: 'application/gpx+xml', buffer: Buffer.alloc(0) },
];
const asGpx = async (name: string, mimeType: string) => ({ name, mimeType, buffer: Buffer.from(await fixtureGpx('loop')) });
const draftReady = (page: Page) => page.waitForFunction('typeof DRAFT_READY !== "undefined" && DRAFT_READY === true', undefined, { timeout: 30_000 });

const uphill = (name: string) => gpxText([{ lat: 49, lon: 8, ele: 100 }, { lat: 49.1, lon: 8, ele: 300 }], name);
const gpxFile = (text: string, name = 'route.gpx') => ({ name, mimeType: 'application/gpx+xml', buffer: Buffer.from(text) });

test('[TRIP-GPX-IOS] the bag planner refuses lookalike XML and reads only GPX points and heights, even with extensions', async ({ page }) => {
  app = await loadApp(page, { launch: true, path: '/tools/bags/' });
  await draftReady(page);
  const input = page.locator('#gpxFile');
  for (const xml of [
    uphill('wrong root').replaceAll('gpx>', 'other>').replace('<gpx ', '<other '),
    uphill('hex').replace('lat="49"', 'lat="0x31"'),
    '<gpx><extensions><trkpt lat="49" lon="8"/><trkpt lat="50" lon="8"/></extensions></gpx>',
  ]) {
    await input.setInputFiles(gpxFile(xml));
    await expect(page.locator('#gpxMsg')).toHaveText(UNREADABLE);
    await expect(page.locator('.routehead')).toHaveCount(0);
  }
  const route = '<g:gpx xmlns:g="http://www.topografix.com/GPX/1/1" xmlns:ex="urn:other"><g:rte><ex:name>Wrong</ex:name><g:name>Äußere Route</g:name>'
    + '<g:rtept lat="49" lon="8"><ex:ele>900</ex:ele><g:ele>100</g:ele></g:rtept><g:rtept lat="49.1" lon="8"><g:ele>300</g:ele></g:rtept></g:rte>'
    + '<g:extensions><ex:trkpt lat="53" lon="9"/><ex:trkpt lat="54" lon="10"/></g:extensions></g:gpx>';
  await input.setInputFiles(gpxFile(route));
  await expect(page.locator('#gpxMsg')).toContainText('Äußere Route');
  await expect(page.locator('.routehead')).toContainText('11.1 km');
  await expect(page.locator('.routehead')).toContainText('200 m');
});

test('[LC-WIDE-DROP] a rejected drop cancels the previous GPX lookup and identifies the route that remains', async ({ page }) => {
  app = await loadApp(page, { launch: true, path: '/tools/bags/' });
  await draftReady(page);
  const input = page.locator('#gpxFile');
  await input.setInputFiles(gpxFile(uphill('Original')));
  await expect(page.locator('#gpxMsg')).toContainText('Original');
  let release!: () => void;
  const hold = new Promise<void>((resolve) => { release = resolve; });
  const pending = page.waitForRequest('https://nominatim.openstreetmap.org/reverse?**');
  await page.route('https://nominatim.openstreetmap.org/reverse?**', async (route) => {
    await hold;
    await route.abort();
  });
  try {
    await input.setInputFiles(gpxFile(uphill('Late')));
    await pending;
    await page.locator('.gpxbar').evaluate((bar) => {
      const dataTransfer = new DataTransfer();
      dataTransfer.items.add(new File(['hello'], 'notes.txt', { type: 'text/plain' }));
      bar.dispatchEvent(new DragEvent('drop', { bubbles: true, cancelable: true, dataTransfer }));
    });
  } finally { release(); }
  await expect(page.locator('#gpxPick')).toHaveText('Remove this track');
  await expect(page.locator('#gpxMsg')).toContainText('not a GPX');
  await expect(page.locator('#gpxMsg')).toContainText('Original');
  const replace = page.getByRole('button', { name: 'Replace track' });
  await expect(replace).toBeVisible();
  for (const xml of ['<gpx>', uphill('Retry')]) {
    const chooser = page.waitForEvent('filechooser');
    await replace.click();
    await (await chooser).setFiles(gpxFile(xml));
    if (xml === '<gpx>') {
      await expect(page.locator('#gpxMsg')).toContainText(UNREADABLE);
      await expect(page.locator('#gpxMsg')).toContainText('Original');
      await expect(page.locator('.routehead')).toContainText('Original');
    }
  }
  await expect(page.locator('.routehead')).toContainText('Retry');
});

test('[TRIP-GPX-IOS] German bag planner wraps long GPX names and shows the result above the fold after keyboard upload', async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 640 });
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.addInitScript(() => localStorage.setItem('copilot:language:v1', 'de'));
  app = await loadApp(page, { launch: true, path: '/tools/bags/' });
  await draftReady(page);
  const picker = page.locator('#gpxPick');
  await picker.focus();
  const chooser = page.waitForEvent('filechooser');
  await picker.press('Enter');
  const name = `Schwarzwald_Å_日本-${'LangerStreckenname'.repeat(7)}.gpx`;
  await (await chooser).setFiles(gpxFile(uphill(''), name));
  await expect(page.locator('#gpxMsg')).toContainText(name);
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= document.documentElement.clientWidth)).toBe(true);
  await expect(picker).toHaveText('Track entfernen');
  const result = page.locator('.routehead');
  await expect(result).toContainText('11,1 km');
  await expect(result).toContainText('200 m');
  await expect(result).toBeInViewport({ ratio: 1 });
  await expect(page.locator('#routeVisuals summary')).toBeFocused();
  await page.locator('[data-stage="1"]').press('Enter');
  await expect(page.locator('#profileDistance')).toBeFocused();
  await expect(page.locator('#profileDistance')).toBeInViewport({ ratio: 1 });
});

test('[TRIP-GPX-IOS] Trip: the picker names no file types, so iOS lets the rider choose a .gpx; a JSON file, a photo and an empty file are refused in words; a GPX named .xml or with no extension is read', async ({ page }) => {
  app = await loadApp(page);
  const input = page.locator('[data-add-route] input[type=file]');
  expect(await input.getAttribute('accept')).toBeNull();
  for (const file of notGpx) {
    await input.setInputFiles(file);
    await expect(page.getByRole('alert').filter({ hasText: UNREADABLE }), file.name).toBeVisible();
    await expect(page.locator('[data-summary]')).toHaveCount(0);
  }
  await input.setInputFiles(await asGpx('route.xml', 'application/xml'));
  await expect(page.locator('[data-summary]')).toContainText('Heilbronn loop');
  // a second one with no extension and no type, as some apps hand files over, reads too (it asks before it replaces)
  await app.close();
  app = await loadApp(page);
  await page.locator('[data-add-route] input[type=file]').setInputFiles(await asGpx('route', ''));
  await expect(page.locator('[data-summary]')).toContainText('Heilbronn loop');
});

test('[TRIP-GPX-IOS] the bag planner: its GPX picker names no file types either; the same files are refused or read; its JSON import keeps its own types', async ({ page }) => {
  app = await loadApp(page, { launch: true, path: '/tools/bags/' });
  await draftReady(page);
  const input = page.locator('#gpxFile');
  expect(await input.getAttribute('accept')).toBeNull();
  // the JSON import: iOS knows .json (public.json), so its list stays and its files are not greyed out
  const source = await page.evaluate(() => fetch('/tools/bags/').then((r) => r.text()));   // only tested, never printed
  expect(/<input type="file" id="impFile"[^>]* accept="application\/json,\.json"/.test(source)).toBe(true);
  for (const file of notGpx) {
    await input.setInputFiles(file);
    await expect(page.locator('#gpxMsg'), file.name).toHaveText(UNREADABLE);
    expect(await page.evaluate('S.gpx === null || S.gpx === undefined'), file.name).toBe(true);
  }
  for (const file of [await asGpx('route.xml', 'text/xml'), await asGpx('route', '')]) {
    await page.evaluate('S.gpx && clearGPX()');
    await input.setInputFiles(file);
    await expect(page.locator('#gpxMsg'), file.name).toContainText('points');
    expect(await page.evaluate('Boolean(S.gpx)'), file.name).toBe(true);
  }
});
