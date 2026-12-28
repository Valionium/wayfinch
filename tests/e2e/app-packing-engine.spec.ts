import { expect, test } from '@playwright/test';
import type { previewPacking } from '../../src/ui/trip/packing-preview.ts';
import { goOffline, loadApp, preparedTrip, removeBuilds } from './helpers.ts';

declare const __wf: { previewPacking: typeof previewPacking };
test.afterAll(() => removeBuilds());

test('[TRIP-PACK-RULES] offline, load only the calculation, leave the draft alone and reproduce the plan in Bags', async ({ page }) => {
  const errors: string[] = [];
  page.on('pageerror', e => errors.push(e.message));
  const app = await loadApp(page, { launch: true, testHooks: true, path: '/#/trip' });
  try {
    const trip = await preparedTrip(page, 'heidelberg-strasbourg', { nights: 2, departureDate: '2026-07-12' });
    await page.evaluate(async () => { await navigator.serviceWorker.ready; });
    await expect.poll(() => page.evaluate(() => !!navigator.serviceWorker.controller && typeof __wf !== 'undefined')).toBe(true);
    await goOffline(page);
    expect(await page.evaluate(() => 'WayfinchPacking' in globalThis)).toBe(false);
    const requested: string[] = [];
    page.on('request', r => requested.push(r.url()));
    const preview = await page.evaluate(async t => {
      const storage = () => Object.keys(localStorage).filter(k => k.startsWith('loadcheck:')).sort().map(k => [k, localStorage.getItem(k)]);
      const before = storage();
      const request: Parameters<typeof previewPacking>[0] = {
        ctx: { trip: t, now: new Date('2026-07-01T10:00:00Z'), forecast: null, routeZones: [] },
        checklist: { checked: [], skipped: [], extra: [], cook: true, cold: false },
        setup: { bags: [{ uid: 1, pos: 'frame', L: 5 }, { uid: 2, pos: 'bottle', slot: 'dt', L: 0.75 },
          { uid: 3, pos: 'seat', L: 10 }], custom: { tent: { L: 4.25, kg: 1.14, rigid: 40 } } },
      };
      const [a, b] = await Promise.all([__wf.previewPacking(request), __wf.previewPacking(request)]);
      return { before, after: storage(), same: JSON.stringify(a) === JSON.stringify(b), state: a.input.state,
        kit: a.result.kit, plan: JSON.stringify(a.result.plan), bottles: a.result.bottles.length };
    }, trip);
    expect(preview.after).toEqual(preview.before);
    expect(preview.same).toBe(true);
    expect(preview.bottles).toBe(1);
    expect(requested.filter(url => url.endsWith('/tools/bags/packing.js'))).toHaveLength(1);
    expect(requested.filter(url => /\/tools\/bags\/(?:index\.html)?$|open-meteo|\/weather\b|\/forecast\b/.test(url))).toEqual([]);
    expect(page.frames()).toHaveLength(1);
    await page.goto(app.origin + '/tools/bags/');
    await page.waitForFunction('typeof DRAFT_READY !== "undefined" && DRAFT_READY === true');
    const live = await page.evaluate(`(() => {
      Object.assign(S, ${JSON.stringify(preview.state)}, { kit: ${JSON.stringify(preview.kit)} });
      keepPlan({load:null});
      return JSON.stringify(currentPlan());
    })()`);
    expect(JSON.parse(String(live))).toEqual(JSON.parse(preview.plan));
    expect(errors).toEqual([]);
  } finally { await app.close(); }
});
