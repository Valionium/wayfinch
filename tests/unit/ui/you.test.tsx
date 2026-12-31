// @vitest-environment jsdom
// The You screen on the real store (fake IndexedDB), with a fixed clock (spec sections 3.5, 6.3 and 7.1).
import 'fake-indexeddb/auto';
import { IDBFactory } from 'fake-indexeddb';
import { render } from 'preact';
import { act } from 'preact/test-utils';
import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';
import full from '../../../contracts/load-summary/full.json';
import sample from '../../../contracts/bike-library/sample.json';
import { W } from '../../../src/core/wording/en.ts';
import { keepFreshLabel } from '../../../src/core/wording/en-trip-fields.ts';
import { YR } from '../../../src/core/wording/en-ride-refuse.ts';
import { IR } from '../../../src/core/wording/en-import-refuse.ts';
import { overDrinkCaution, Y } from '../../../src/core/wording/en-you.ts';
import { clearCopies } from '../../../src/store/changed.ts';
import { closeDb, openDb } from '../../../src/store/db.ts';
import { readProfile } from '../../../src/store/profile.ts';
import { readSettings } from '../../../src/store/settings.ts';
import { readTrip, saveTrip } from '../../../src/store/trip.ts';
import { exportAll } from '../../../src/store/export.ts';
import { logRide, readRides } from '../../../src/store/you.ts';
import { markPrepared } from '../../../src/store/weather.ts';
import { browserServices } from '../../../src/tools/tyre/services.ts';
import { refreshBikeSource } from '../../../src/ui/bike/live.ts';
import { loadRiderKg, riderKg } from '../../../src/ui/rider-kg.ts';
import { browserTripServices } from '../../../src/ui/trip/services.ts';
import { TripScreen } from '../../../src/ui/trip/trip.tsx';
import { browserYouServices } from '../../../src/ui/you/services.ts';
import type { BagBackup } from '../../../src/ui/you/bag-backup.ts';
import type { YouServices } from '../../../src/ui/you/services.ts';
import { YouScreen } from '../../../src/ui/you/you.tsx';
import { flatRoute, pointAtKm, testTrip } from '../../fixtures/build.ts';
import { placeAt } from '../../fixtures/places.ts';
import { planStages } from '../../../src/core/route/stages.ts';

vi.setConfig({ testTimeout: 30_000 });
const host = document.createElement('div');
document.body.append(host);
const NOW = new Date('2026-10-10T09:00:00Z');
const bikes = sample.slice(0, 2);

beforeEach(async () => {
  render(null, host);
  closeDb();
  clearCopies();
  globalThis.indexedDB = new IDBFactory();
  localStorage.clear();
  refreshBikeSource();
  await loadRiderKg();
});
afterEach(() => { act(() => render(null, host)); });

const settle = async (ms = 0) => { await act(async () => { await new Promise((r) => setTimeout(r, ms)); }); };
async function until(check: () => boolean, what: string, ms = 20_000): Promise<void> {
  const end = Date.now() + ms;
  while (!check()) {
    if (Date.now() > end) throw new Error(`waited for ${what}`);
    await settle(10);
  }
}
const text = () => host.textContent ?? '';
const deleteRequests: string[] = [];
const saved: { name: string; text: string }[] = [];

const bagPlanner: BagBackup = {
  exportData: async () => JSON.stringify({ app: 'load-check', version: 2, bikeProfiles: JSON.parse(localStorage.getItem('loadcheck:bikeProfiles') ?? '[]') }),
  importData: async () => ({ complete: true }),
  deleteData: (id) => { deleteRequests.push(id); return false; },
};

function services(over: Partial<YouServices> = {}): YouServices {
  return { ...browserYouServices(() => NOW, async (use) => use(bagPlanner)), save: (name, content) => { saved.push({ name, text: content }); }, ...over };
}

async function show(svc: YouServices = services()): Promise<YouServices> {
  act(() => render(null, host));
  await act(async () => { render(<YouScreen services={svc} />, host); });
  await until(() => host.querySelector('[data-you-loaded]') !== null, 'You to load');
  return svc;
}

const field = (id: string) => host.querySelector<HTMLInputElement>(`#${id}`)!;
async function type(el: HTMLInputElement, value: string): Promise<void> {
  await act(async () => {
    el.value = value;
    el.dispatchEvent(new Event('input', { bubbles: true }));
    el.dispatchEvent(new Event('change', { bubbles: true }));
  });
  await settle(30);
}
const click = async (el: Element) => { await act(async () => { (el as HTMLElement).click(); }); await settle(10); };
const button = (name: string | RegExp): HTMLButtonElement => {
  const found = [...host.querySelectorAll('button')].find((b) => (typeof name === 'string' ? b.textContent?.trim() === name : name.test(b.textContent ?? '')));
  if (!found) throw new Error(`no button ${String(name)}`);
  return found;
};
const radio = (name: string, value: string) => host.querySelector<HTMLInputElement>(`input[name="${name}"][value="${value}"]`)!;

function putBikes(planId: string | null): void {
  localStorage.setItem('loadcheck:bikeProfiles', JSON.stringify(bikes));
  if (planId) localStorage.setItem('loadcheck:bikeProfile', JSON.stringify(bikes.find((b) => b.id === planId) ?? { ...bikes[0], id: planId, name: 'Unsaved tourer' }));
  localStorage.setItem('loadcheck:summary:v1', JSON.stringify({ ...full, bikeId: planId }));
  refreshBikeSource();
}

describe('Rider and water you can carry (spec section 3.5)', () => {
  test('[YOU-RIDER] weight, flat speed, thirst, e-bike and units are saved as they change', async () => {
    await show();
    await type(field('you-weight'), '82');
    await type(field('you-kph'), '28');
    await click(radio('thirst', 'more'));
    await click(host.querySelector<HTMLInputElement>('input[name="ebike"]')!);
    await click(radio('units', 'imperial'));
    // Clicks start asynchronous saves. Read persisted values once those saves are visible.
    await vi.waitFor(async () => {
      const profile = await readProfile();
      expect(profile.weightKg).toBe(82);
      expect(profile.thirst).toBe('more');
      expect(profile.k).toBeCloseTo(1.2, 5); // the prior moves with the answer (6.3)
      expect(profile.ebike).toBe(true);
      const settings = await readSettings();
      expect(settings.flatKph).toBe(28);
      expect(settings.units).toBe('imperial');
    });
    // The screen shows what is kept, also from a fresh start.
    await show();
    expect(field('you-weight').value).toBe('82');
    expect(field('you-kph').value).toBe('28');
    expect(radio('thirst', 'more').checked).toBe(true);
    expect(radio('units', 'imperial').checked).toBe(true);
  });

  test('[YOU-RIDER] a weight typed the moment You appears, before the screen\'s effects have run, stays in the field and is kept on leaving it', async () => {
    // CI found it (YOU-EXPORT-UI, three times): the field was typed into, then emptied before it was left, so no change fired and
    // nothing was saved. Each field followed what was read with an effect that also ran once after the first paint, and that run
    // put the read value back over what was typed before it. Here the typing comes in the same task as the first paint, as it can
    // on a busy phone where input goes before the effects.
    act(() => render(null, host));
    let loaded!: () => void;
    const gate = new Promise<void>((r) => { loaded = r; });
    const svc = services();
    render(<YouScreen services={{ ...svc, load: async () => { await gate; return svc.load(); } }} />, host);
    loaded();
    for (let i = 0; i < 5000 && !host.querySelector('#you-weight'); i++) await new Promise<void>((r) => setTimeout(r, 0));
    const weight = field('you-weight');
    weight.focus();
    weight.value = '82';
    weight.dispatchEvent(new Event('input', { bubbles: true }));
    await settle(150); // the effects after the first paint have run
    expect(field('you-weight')).toBe(weight);
    expect(weight.value).toBe('82');
    await act(async () => { weight.dispatchEvent(new Event('change', { bubbles: true })); });
    await until(() => localStorage.getItem('copilot:changed') !== null, 'the write to be reported');
    expect((await readProfile()).weightKg).toBe(82);
  });

  test('[YOU-RIDER] a weight changed elsewhere (another tab, the bag planner) shows in the field at each step while it is not being typed in, also after a refused value', async () => {
    // Review M3 of PR 47: the fields follow a stored value only when it changes; nothing else pinned that half.
    await show();
    const elsewhere = services(); // another window's own services, on the same store
    const tellOthers = (): void => { window.dispatchEvent(new StorageEvent('storage', { key: 'copilot:changed', newValue: localStorage.getItem('copilot:changed') })); };
    for (const kg of [70, 71, 70]) {
      await elsewhere.writeProfile({ weightKg: kg });
      tellOthers();
      await until(() => field('you-weight').value === String(kg), `the field to show ${kg}`);
    }
    await type(field('you-weight'), '900');
    await until(() => text().includes(W.appStoreWeightRange), 'the refusal');
    expect(field('you-weight').value).toBe('70');
    await elsewhere.writeProfile({ weightKg: 72 });
    tellOthers();
    await until(() => field('you-weight').value === '72', 'the field to show 72 after the refusal');
  });

  test('[YOU-RIDER] a profile reload cannot erase a second draft before the rider leaves the field', async () => {
    await show();
    const weight = field('you-weight');
    weight.focus();
    await act(() => { weight.value = '900'; weight.dispatchEvent(new Event('input', { bubbles: true })); });

    await services().writeProfile({ weightKg: 73, capacityL: 3 });
    window.dispatchEvent(new StorageEvent('storage', { key: 'copilot:changed', newValue: localStorage.getItem('copilot:changed') }));
    await until(() => field('you-capacity').value === '3', 'the other field to display the profile reload');
    expect(weight.value).toBe('900');

    await act(async () => { weight.dispatchEvent(new Event('change', { bubbles: true })); });
    // The error appears while saveProfile is still reloading the saved value.
    await until(() => text().includes(W.appStoreWeightRange) && weight.value === '73',
      'the range error and restored weight');
    expect((await readProfile()).weightKg).toBe(73);
  });

  test('[YOU-RIDER] empty is allowed everywhere: a cleared weight is none, a cleared speed is the default, and nothing is required', async () => {
    await show();
    expect(field('you-weight').value).toBe('');
    await type(field('you-weight'), '82');
    await type(field('you-weight'), '');
    await vi.waitFor(async () => expect((await readProfile()).weightKg).toBeNull(), { timeout: 20_000 });
    await type(field('you-kph'), '31');
    await type(field('you-kph'), '');
    await vi.waitFor(async () => expect((await readSettings()).flatKph).toBe(25), { timeout: 20_000 });
    await type(field('you-capacity'), '2');
    await type(field('you-capacity'), '');
    await vi.waitFor(async () => expect((await readProfile()).capacityL).toBeNull(), { timeout: 20_000 });
    expect(host.querySelector('[role=alert]')).toBeNull();
  });

  // Re-review 2 of PR 163, m-6 (the coordinator's ruling): a flat speed changed in You, with the nights left to the suggestion, plans the
  // nights again around the rider's own stops as a change on Trip does; You says which are kept and which not, nothing goes unnamed.
  test('[TRIP-STOPS-KEEP] a faster flat speed in You (2 → 1 suggested nights) names the own stop kept and the one not kept', async () => {
    const route = { ...flatRoute(270), id: 'route-flat270', hash: 'f'.repeat(64) };
    const stages = [...planStages(route, { flatKph: 25, pace: 'sporting', nights: 2 })];
    const own = (km: number) => ({ placeId: `campsite-${km}`, km, name: `Camping ${km}`, town: null, by: 'rider' as const });
    await readTrip();
    await saveTrip({ ...testTrip(), route: { ...route, stages }, flatKph: 25, pace: 'sporting', stops: { routeId: route.id, basis: stages.slice(0, -1).map((x) => x.endKm), days: [own(92), own(177)] } });
    // the places Prepare this route saved for the trip
    const db = await openDb();
    for (const km of [92, 177]) {
      const at = pointAtKm(km);
      await db.put('places', placeAt('campsite', at.lat, at.lon, { id: `campsite-${km}`, name: `Camping ${km}` }));
      await db.add('matches', { placeId: `campsite-${km}`, km, offRouteM: 0 });
    }
    await show();
    await type(field('you-kph'), '40');
    await until(() => (host.querySelector('[data-you-stops]')?.textContent ?? '') !== '', 'the line');
    expect(host.querySelector('[data-you-stops]')!.textContent).toBe('New stops for 1 night, keeping yours: Camping 177 (night 1). Not kept: Camping 92 (was night 1). To change a stop, use Change stop under its day in Your route.');
    expect(host.querySelector('[data-you-stops]')!.getAttribute('role')).toBe('status');
    // and the trip holds what the line said
    expect((await readTrip())!.stops!.days.map((d) => [d.name, d.by])).toEqual([['Camping 177', 'rider']]);
  });

  test('[YOU-RIDER] a value out of range is refused with the range named, and the last good value stays', async () => {
    await show();
    await type(field('you-weight'), '82');
    await type(field('you-weight'), '900');
    await until(() => text().includes(W.appStoreWeightRange), 'the refusal');
    expect((await readProfile()).weightKg).toBe(82);
    expect(field('you-weight').value).toBe('82');
    await type(field('you-kph'), '90');
    await until(() => text().includes(W.appStoreFlatKphRange), 'the speed refusal');
    expect((await readSettings()).flatKph).toBe(25);
  });

  test('[YOU-CAPACITY] with a bag plan, its bottle capacity is shown beside the field; without one, it is not', async () => {
    await show();
    expect(host.querySelector('[data-plan-bottles]')).toBeNull();
    await type(field('you-capacity'), '3');
    expect((await readProfile()).capacityL).toBe(3);
    putBikes(bikes[0]!.id);
    await show();
    const note = host.querySelector('[data-plan-bottles]')!;
    expect(note.textContent).toBe(Y.youCapacityPlan('1.25'));
    expect(note.closest('[data-capacity]')!.contains(field('you-capacity'))).toBe(true);
    expect(field('you-capacity').value).toBe('3'); // the rider's own value stays; the engine takes the plan's when it has one
  });

  test('[TY-UI-FROM-YOU] the weight entered in You is what the tyre tool starts from, and a cleared weight goes back to none', async () => {
    const tyre = browserServices(riderKg);
    expect(tyre.host().riderKg).toBeNull();
    await show();
    await type(field('you-weight'), '82');
    expect(tyre.host().riderKg).toBe(82);
    await type(field('you-weight'), '');
    expect(tyre.host().riderKg).toBeNull();
  });
});

describe('Water learning (spec sections 3.5 and 6.3)', () => {
  const report = async (hours: string, drank: string): Promise<void> => {
    if (!host.querySelector('[data-ride-form]')) await click(button(Y.youRideOpen));
    await type(field('ride-hours'), hours);
    await type(field('ride-drank'), drank);
  };

  test('[YOU-WATER-LEARN] confirmation waits for the updated count even on a slow read', async () => {
    const svc = services();
    let release!: () => void;
    const gate = new Promise<void>(resolve => { release = resolve; });
    let refreshing = false;
    await show({ ...svc, load: async () => {
      const snap = await svc.load();
      if (snap.rides) {
        refreshing = true;
        await gate;
      }
      return snap;
    } });
    await report('5', '2.5');
    await click(button(Y.youRideAdd));
    await until(() => refreshing, 'the saved ride to be read back');
    try {
      expect(await readRides()).toHaveLength(1);
      expect(text()).toContain(Y.youLearnNoRides);
      expect(host.querySelector('[data-ride-result]')).toBeNull();
    } finally { release(); }
    await until(() => host.querySelector('[data-ride-result]') !== null, 'the updated result');
    expect(text()).toContain(Y.youLearnRides(1));
  });

  test('[YOU-WATER-LEARN] the status starts "not calibrated" and rises as rides are logged; the report keeps nothing it cannot read', async () => {
    await show();
    expect(host.querySelector('[data-calibration]')!.textContent).toBe(W.waterNotCalibrated);
    expect(text()).toContain(Y.youLearnNoRides);
    await report('5', '2.5');
    await click(radio('ride-feel', 'B'));
    await click(button(Y.youRideAdd));
    await until(() => host.querySelector('[data-ride-result]') !== null, 'the result');
    expect((await readRides())).toHaveLength(1);
    expect(text()).toContain(Y.youLearnRides(1));
    expect((await readProfile()).sumW).toBeGreaterThan(0);
    // A ride under one hour, or a drink beyond 20 L, is not taken in.
    await report('0.5', '1');
    await click(button(Y.youRideAdd));
    await until(() => text().includes(YR.appStoreRideShort), 'the refusal');
    expect(await readRides()).toHaveLength(1);
    await report('4', '30');
    await click(button(Y.youRideAdd));
    await until(() => text().includes(YR.appStoreRideIntake), 'the intake refusal');
    expect(await readRides()).toHaveLength(1);
  });

  test('[YOU-WATER-LEARN] the drinking advice reaches the screen: drink to thirst, and a schedule only in heat on a long ride', async () => {
    await show();
    await report('5', '2');
    await click(radio('ride-temp', 'mild'));
    await click(button(Y.youRideAdd));
    await until(() => host.querySelector('[data-ride-result]') !== null, 'the mild result');
    expect(host.querySelector('[data-ride-result]')!.textContent).toContain(W.waterDrinkToThirst);
    expect(host.querySelector('[data-ride-result]')!.textContent).not.toContain('schedule');
    await report('5', '2');
    await click(radio('ride-temp', 'hot'));
    await click(button(Y.youRideAdd));
    await until(() => host.querySelector('[data-ride-result]')?.textContent?.includes(W.waterSaltyFood) === true, 'the hot result');
    expect(host.querySelector('[data-ride-result]')!.textContent).toContain(W.waterGentleSchedule(1).replace('1', '').trim().slice(0, 8));
  });

  test('[YOU-WATER-LEARN] over-drinking is checked in the report: a lot more than the likely loss over a long ride shows the fixed caution; a gain on the scale does too', async () => {
    await show();
    await report('6', '9');
    await click(radio('ride-temp', 'cool'));
    await click(button(Y.youRideAdd));
    await until(() => host.querySelector('[data-ride-result]') !== null, 'the result');
    expect(host.querySelector('[data-over-drinking]')!.textContent).toBe(overDrinkCaution);
    await report('6', '1.5');
    await type(field('ride-loss'), '-0.8');
    await click(button(Y.youRideAdd));
    await until(() => host.querySelector('[data-over-drinking]') !== null && text().includes(Y.youLearnRides(2)), 'the gain result');
    expect(host.querySelector('[data-over-drinking]')!.textContent).toBe(overDrinkCaution);
    // A modest report shows no caution.
    await report('6', '1.5');
    await click(button(Y.youRideAdd));
    await until(() => text().includes(Y.youLearnRides(3)), 'the third ride');
    expect(host.querySelector('[data-over-drinking]')).toBeNull();
  });
});

describe('Bikes (spec sections 3.5 and 3.7)', () => {
  test('[BK-WHERE-SCREENS] each bike has a small drawing without bags, the plan\'s bike first and marked, Edit and Add go to Bike details with back=you', async () => {
    putBikes(bikes[1]!.id);
    await show();
    const rows = [...host.querySelectorAll('.you-bike')];
    expect(rows).toHaveLength(2);
    expect(rows[0]!.textContent).toContain(Y.youBikeInPlan);
    expect(rows[0]!.textContent).toContain(bikes[1]!.name);
    expect(rows[1]!.textContent).not.toContain(Y.youBikeInPlan);
    for (const row of rows) {
      expect(row.querySelector('svg.bk')).not.toBeNull();
      expect(row.querySelectorAll('.bk-bag')).toHaveLength(0);
      expect(row.querySelector('.bike-small')).not.toBeNull();
    }
    const edit = rows[0]!.querySelector<HTMLAnchorElement>('a.btn')!;
    expect(edit.getAttribute('href')).toBe(`/tools/bags/#bike-details=${bikes[1]!.id}&back=you`);
    const add = [...host.querySelectorAll('a')].find((a) => a.textContent === Y.youBikeAdd)!;
    expect(add.getAttribute('href')).toBe('/tools/bags/#bike-details=new&back=you');
  });

  test('[BK-WHERE-SCREENS] a plan bike the library does not hold reads "in your plan, not saved"; with no bike at all the list says so and still offers Add', async () => {
    putBikes('bike_unsaved');
    await show();
    expect(host.querySelector('.you-bike')!.textContent).toContain(Y.youBikeInPlanNotSaved);
    localStorage.clear();
    refreshBikeSource();
    await show();
    expect(host.querySelector('[data-bikes]')!.textContent).toContain(Y.youBikesNone);
    expect([...host.querySelectorAll('a')].some((a) => a.textContent === Y.youBikeAdd)).toBe(true);
  });
});

describe('Settings (spec sections 3.5 and 6.6)', () => {
  test('[WXR-TAP-HIDDEN] the shipped (automatic) build shows "Keep trip data fresh when online" on You and it saves; the tap-only build still hides it', async () => {
    const auto = services();
    expect(auto.weatherMode).toBe('auto');
    await show(auto);
    expect(text()).toContain(keepFreshLabel);
    const box = host.querySelector<HTMLInputElement>('input[name="keep-fresh"]')!;
    expect(box.checked).toBe(true);
    await click(box);
    await settle(30);
    expect((await readSettings()).keepFresh).toBe(false);
    await show(services({ weatherMode: 'tap' }));
    expect(text()).not.toContain(keepFreshLabel);
  });

  test("[YOU-INSTALL-ANDROID] You's settings say how to install on Android: with Chrome, since other browsers' installed apps may be blocked by Play Protect (owner, 7 Nov 2026)", async () => {
    const ua = Object.getOwnPropertyDescriptor(navigator, 'userAgent');
    Object.defineProperty(navigator, 'userAgent', { configurable: true, value: 'Mozilla/5.0 (Linux; Android 14; Pixel 8) Chrome/130.0 Mobile Safari/537.36' });
    await show(services());
    const settings = host.querySelector('[data-you-settings]')!;
    expect(settings.textContent).toContain(Y.youInstallAndroid);
    // Chrome names it either way, by version and site (re-check of PR 65, R4)
    expect(Y.youInstallAndroid).toBe('On Android, install with Chrome (⋮ → Install app, or Add to home screen); other browsers may be blocked by Play Protect.');
    if (ua) Object.defineProperty(navigator, 'userAgent', ua); else delete (navigator as unknown as Record<string, unknown>).userAgent;
  });

  test('[YOU-INSTALL-ANDROID] the Android hint shows on Android only: a desktop browser or an iPhone is not told about Chrome on Android (sweep 14 Nov, 54)', async () => {
    await show(services());
    expect(host.querySelector('[data-you-install]')).toBeNull();
    expect(host.querySelector('[data-you-settings]')!.textContent).not.toContain('On Android');
  });

  test('[YOU-RIDER] the theme is kept and put on the page at once', async () => {
    await show();
    await click(radio('theme', 'light'));
    await until(() => document.documentElement.getAttribute('data-theme') === 'light', 'the page to turn light');
    expect((await readSettings()).theme).toBe('light');
    await click(radio('theme', 'auto'));
    await until(() => document.documentElement.getAttribute('data-theme') === null, 'the page to follow the phone again');
  });
});

describe('Export and import (spec sections 3.5 and 4.4)', () => {
  async function fullPhone(): Promise<void> {
    await saveTrip(testTrip());
    await markPrepared(testTrip().route.id);
    await show();
    await type(field('you-weight'), '82');
    await click(radio('thirst', 'more'));
    // Both are kept before anything is compared with them.
    await vi.waitFor(async () => { expect((await readProfile()).thirst).toBe('more'); expect((await readProfile()).weightKg).toBe(82); }, { timeout: 20_000 });
  }

  test('[YOU-EXPORT-UI] export hands a file with rider details and the Bag planner backup to the browser', async () => {
    saved.length = 0;
    putBikes(bikes[0]!.id);
    await fullPhone();
    await click(button(Y.youExport));
    await until(() => host.querySelector('[data-exported]') !== null, 'the export');
    expect(saved).toHaveLength(1);
    expect(saved[0]!.name).toBe('wayfinch-data-2026-10-10.json');
    const file = JSON.parse(saved[0]!.text) as { app: string; kind: string; profile: { weightKg: number }; trip: { route: { name: string } } };
    expect(file).toMatchObject({ app: 'copilot', kind: 'export', profile: { weightKg: 82 } });
    expect(saved[0]!.text).not.toContain('loadcheck');
    expect(file).toMatchObject({ bagPlanner: { bikeProfiles: bikes } });
  });

  test('[YOU-EXPORT-UI] import shows what arrives first; Import brings it in, and a route new to this device asks Trip for Get ready', async () => {
    saved.length = 0;
    await fullPhone();
    await click(button(Y.youExport));
    await until(() => saved.length === 1, 'the file');
    const file = saved[0]!.text;
    // A clean phone.
    closeDb();
    clearCopies();
    globalThis.indexedDB = new IDBFactory();
    localStorage.clear();
    await loadRiderKg();
    await show();
    expect(field('you-weight').value).toBe('');
    const input = field('you-import');
    Object.defineProperty(input, 'files', { value: [new File([file], 'wayfinch.json', { type: 'application/json' })], configurable: true });
    await act(async () => { input.dispatchEvent(new Event('change', { bubbles: true })); });
    await until(() => host.querySelector('[data-import-preview]') !== null, 'the preview');
    const preview = host.querySelector('[data-import-preview]')!.textContent!;
    expect(preview).toContain(Y.youImportArrives);
    expect(preview).toContain(Y.youImportRider);
    expect(preview).toContain('km');
    expect(await readTrip()).toBeNull(); // nothing written yet
    expect((await readProfile()).weightKg).toBeNull();
    await click(button(Y.youImportGo));
    await until(() => host.querySelector('[data-imported]') !== null, 'the import');
    expect(host.querySelector('[data-imported]')!.textContent).toContain(Y.youImportNewRoute);
    expect((await readProfile()).weightKg).toBe(82);
    expect((await readTrip())!.route.id).toBe(testTrip().route.id);
    await until(() => field('you-weight').value === '82', 'the screen to show the imported weight');
    // Trip then asks for Get ready on the new route: nothing is marked ready.
    act(() => render(null, host));
    await act(async () => { render(<TripScreen services={browserTripServices(() => NOW)} />, host); });
    await until(() => host.querySelector('[data-getready]') !== null, 'Get ready on Trip');
    expect((await (await openDb()).get('meta', 'route:prepared'))).toBeUndefined();
  });

  test('[YOU-EXPORT-UI] a bad file writes nothing and says why: not JSON, not ours, newer, or damaged inside', async () => {
    await fullPhone();
    const before = JSON.stringify([await readProfile(), await readSettings(), await readTrip()]);
    const attempt = async (content: string, expected: string): Promise<string> => {
      if (host.querySelector('[data-import-preview]')) {
        await click(button(Y.youImportCancel));
        await until(() => host.querySelector('[data-import-preview]') === null, 'the old preview to go');
      }
      const input = field('you-import');
      Object.defineProperty(input, 'files', { value: [new File([content], 'x.json')], configurable: true });
      await act(async () => { input.dispatchEvent(new Event('change', { bubbles: true })); });
      await until(() => host.querySelector('[data-import-preview]') !== null, 'the preview');
      if (host.querySelector('[data-import-preview] .btn-primary')) await click(button(Y.youImportGo));
      await until(() => text().includes(expected), `"${expected}"`);
      return text();
    };
    await attempt('this is not json', Y.youImportUnreadable);
    await attempt(JSON.stringify({ hello: 'world' }), IR.appStoreImportNotOurs);
    await attempt(JSON.stringify({ app: 'copilot', kind: 'export', v: 2 }), IR.appStoreImportNewer);
    // Right shape, damaged inside: the preview offers it, the store refuses it whole.
    const good = JSON.parse((await (async () => { saved.length = 0; await click(button(Y.youExport)); await until(() => saved.length === 1, 'the file'); return saved[0]!.text; })())) as { profile: Record<string, unknown> };
    good.profile.weightKg = 'heavy';
    await attempt(JSON.stringify(good), IR.appStoreImportProfile);
    expect(JSON.stringify([await readProfile(), await readSettings(), await readTrip()])).toBe(before);
  });
});

describe('Delete (spec section 3.5, Contract 3)', () => {
  test('[YOU-DELETE-UI] it asks first and names what goes; Keep my data changes nothing', async () => {
    await saveTrip(testTrip());
    await show();
    await type(field('you-weight'), '82');
    await click(button(Y.youDelete));
    const ask = host.querySelector('[data-delete-ask]')!;
    expect(ask.textContent).toContain(Y.youDeleteGoes);
    expect(ask.textContent).not.toContain(Y.youDeleteBagsGoes); // named only once ticked
    await click(button(Y.youDeleteCancel));
    expect(host.querySelector('[data-delete-ask]')).toBeNull();
    expect((await readProfile()).weightKg).toBe(82);
    expect(await readTrip()).not.toBeNull();
  });

  test('[YOU-DELETE-UI] Delete now removes the co-pilot\'s data and leaves the bag planner\'s, and sends no request', async () => {
    deleteRequests.length = 0;
    putBikes(bikes[0]!.id);
    await saveTrip(testTrip());
    await show();
    await type(field('you-weight'), '82');
    await click(button(Y.youDelete));
    await click(button(Y.youDeleteConfirm));
    await until(() => text().includes(Y.youDeleted), 'the deletion');
    const notice = host.querySelector('[data-delete] .action-notice');
    expect(notice?.getAttribute('data-notice')).toBe(Y.youDeleted);
    expect(notice?.hasAttribute('data-error')).toBe(false);
    expect(localStorage.getItem('copilot:delete-request:v1')).toBeNull();
    expect(deleteRequests).toEqual([]);
    expect(localStorage.getItem('loadcheck:bikeProfiles')).not.toBeNull();
    await until(() => field('you-weight').value === '', 'the screen to show the deleted weight');
    expect(riderKg()).toBeNull();
    expect(await readTrip()).toBeNull();
    expect((await readProfile()).weightKg).toBeNull();
  });

  test('[YOU-DELETE-UI] a background deletion that could not finish leaves a pending request and a fallback link in You', async () => {
    deleteRequests.length = 0;
    putBikes(bikes[0]!.id);
    await show();
    await click(button(Y.youDelete));
    await click(host.querySelector('input[name="also-bags"]')!);
    expect(host.querySelector('[data-delete-ask]')!.textContent).toContain(Y.youDeleteBagsGoes);
    await click(button(Y.youDeleteConfirm));
    await until(() => host.querySelector('[data-bags-pending]') !== null, 'the pending line');
    const request = JSON.parse(localStorage.getItem('copilot:delete-request:v1')!) as { app: string; kind: string; v: number; id: string; createdAt: string };
    expect(request).toMatchObject({ app: 'copilot', kind: 'delete-request', v: 1 });
    expect(request.id).toMatch(/^[0-9a-f]{32}$/);
    expect(Number.isFinite(Date.parse(request.createdAt))).toBe(true);
    expect(deleteRequests).toEqual([request.id]);
    expect(text()).not.toContain(Y.youDeleted);
    const notice = host.querySelector('[data-delete] .action-notice');
    expect(notice?.getAttribute('data-notice')).toBe(Y.youBagsPending);
    expect(notice?.hasAttribute('data-error')).toBe(false);
    expect(host.querySelector('[data-bags-pending]')!.textContent).toContain(Y.youBagsPending);
    expect(host.querySelector<HTMLAnchorElement>('[data-bags-pending] a')!.getAttribute('href')).toBe(`/tools/bags/#copilot-delete=${request.id}`);
    // The bag planner has not applied it yet, so its data is still here (this app never writes a loadcheck key).
    expect(localStorage.getItem('loadcheck:bikeProfiles')).not.toBeNull();
    // Once the bag planner has written the id, the request goes and the line with it.
    localStorage.setItem('loadcheck:delete-applied', JSON.stringify({ app: 'load-check', kind: 'delete-applied', v: 1, id: request.id, at: NOW.toISOString() }));
    await show();
    expect(host.querySelector('[data-bags-pending]')).toBeNull();
    expect(localStorage.getItem('copilot:delete-request:v1')).toBeNull();
  });
});

describe('What an import says before it replaces (review of PR 37)', () => {
  const ride = (day: number) => ({ at: new Date(Date.UTC(2026, 9, day, 18)), predictedL: 2, intakeL: 2.5, feel: 'B' as const });
  async function logged(days: number[]): Promise<void> {
    await readProfile();
    await readRides();
    for (const d of days) await logRide(ride(d), NOW);
  }
  async function pickFile(content: string): Promise<void> {
    if (host.querySelector('[data-import-preview]')) {
      await click(button(Y.youImportCancel));
      await until(() => host.querySelector('[data-import-preview]') === null, 'the old preview to go');
    }
    const input = field('you-import');
    Object.defineProperty(input, 'files', { value: [new File([content], 'x.json')], configurable: true });
    await act(async () => { input.dispatchEvent(new Event('change', { bubbles: true })); });
    await until(() => host.querySelector('[data-import-preview]') !== null, 'the preview');
  }
  const exported = async (): Promise<string> => JSON.stringify(await exportAll());

  test('[YOU-EXPORT-UI] an older file over more rides says so plainly and needs a second, explicit confirm; nothing is written before it', async () => {
    await logged([1]);
    const older = await exported();
    await logged([2]);
    expect(await readRides()).toHaveLength(2);
    await show();
    await pickFile(older);
    const warn = host.querySelector('[data-import-warnings]')!;
    expect(warn.textContent).toContain(Y.youImportRidesLose(2, 1));
    expect(warn.textContent).toContain('newer ride will be lost');
    expect(host.querySelector('[data-import-preview]')!.textContent).not.toContain('Nothing else is touched');
    await click(button(Y.youImportGo)); // the first tap only asks again
    expect(host.querySelector('[data-import-warnings]')!.textContent).toContain(Y.youImportSure);
    expect(await readRides()).toHaveLength(2);
    await click(button(Y.youImportReplaceAnyway));
    await until(() => host.querySelector('[data-imported]') !== null, 'the import');
    expect(await readRides()).toHaveLength(1);
  });

  test('[YOU-EXPORT-UI] a file with a dated section older than the phone\'s, or none, is called older or undated; the same data needs no confirm', async () => {
    await show();
    await type(field('you-weight'), '82');
    await vi.waitFor(async () => { expect((await readProfile()).weightKg).toBe(82); }, { timeout: 20_000 });
    const mine = JSON.parse(await exported()) as { profile: { updatedAt: string | null } };
    const older = JSON.parse(JSON.stringify(mine)) as typeof mine;
    older.profile.updatedAt = '2026-06-03T10:00:00.000Z';
    await pickFile(JSON.stringify(older));
    expect(host.querySelector('[data-import-warnings]')!.textContent).toContain(Y.youImportOlder(Y.youImportPartRider, '3 Jun'));
    const undated = JSON.parse(JSON.stringify(mine)) as typeof mine;
    undated.profile.updatedAt = null;
    await pickFile(JSON.stringify(undated));
    expect(host.querySelector('[data-import-warnings]')!.textContent).toContain(Y.youImportUndated(Y.youImportPartRider));
    await pickFile(JSON.stringify(mine));
    expect(host.querySelector('[data-import-warnings]')).toBeNull();
    await click(button(Y.youImportGo));
    await until(() => host.querySelector('[data-imported]') !== null, 'the import');
  });

  test('[YOU-EXPORT-UI] another route says its prepared places and forecast go, naming the trip that is replaced', async () => {
    await saveTrip(testTrip());
    await show();
    const file = JSON.parse(await exported()) as { trip: { route: { hash: string; name: string } } };
    file.trip.route = { ...file.trip.route, hash: 'another', name: 'Another loop' };
    await pickFile(JSON.stringify(file));
    const warn = host.querySelector('[data-import-warnings]')!.textContent!;
    expect(warn).toContain(Y.youImportRouteClears(testTrip().route.name));
    expect(warn).toContain('prepared places and forecast');
  });

  test('[YOU-EXPORT-UI] sections without a date and a dated empty list of rides are listed, so the preview never says "nothing" over what it writes', async () => {
    await show();
    const file = JSON.parse(await exported()) as Record<string, Record<string, unknown>>;
    file.profile = { ...file.profile, updatedAt: null, weightKg: 91 };
    file.calibration = { updatedAt: '2026-10-01T00:00:00.000Z', rides: [] };
    await pickFile(JSON.stringify(file));
    const text = host.querySelector('[data-import-preview]')!.textContent!;
    expect(text).toContain(Y.youImportRider);
    expect(text).toContain(Y.youImportRides(0));
    expect(text).not.toContain(Y.youImportNothing);
  });

  test('[YOU-EXPORT-UI] an import whose tyre section is empty clears the tyre details on the phone', async () => {
    localStorage.setItem('copilot:tyre:v1', JSON.stringify({ v: 1, updatedAt: '2026-10-01T00:00:00.000Z', entries: { bike_a: { details: { tyreMax: { value: 6, unit: 'bar' } } } } }));
    await show();
    const file = JSON.parse(await exported()) as Record<string, Record<string, unknown>>;
    file.tyres = { updatedAt: '2026-10-02T00:00:00.000Z', byBike: {} };
    await pickFile(JSON.stringify(file));
    expect(host.querySelector('[data-import-warnings]')!.textContent).toContain(Y.youImportTyresLose(1, 0));
    await click(button(Y.youImportGo));
    await click(button(Y.youImportReplaceAnyway));
    await until(() => host.querySelector('[data-imported]') !== null, 'the import');
    expect(Object.keys(JSON.parse(localStorage.getItem('copilot:tyre:v1')!).entries)).toEqual([]);
  });

  test('[YOU-EXPORT-UI] a failed export says it could not export, not that something could not be deleted', async () => {
    await show(services({ exportFile: async () => { throw new Error('no'); } }));
    await click(button(Y.youExport));
    await until(() => text().includes(Y.youExportFailed), 'the sentence');
    expect(text()).not.toContain(Y.youDeleteFailed);
  });
});


describe('Delete and the theme after it (review of PR 37)', () => {
  test('[YOU-DELETE-UI] an unsuccessful deletion keeps its alert and shows a red notice', async () => {
    await show(services({ deleteAll: async () => ({ ok: false }) }));
    await click(button(Y.youDelete));
    await click(button(Y.youDeleteConfirm));
    await until(() => text().includes(Y.youDeleteFailed), 'the deletion alert');
    const notice = host.querySelector('[data-delete] .action-notice');
    expect(notice?.getAttribute('data-notice')).toBe(Y.youDeleteFailed);
    expect(notice?.getAttribute('data-error')).toBe('true');
    expect(notice?.getAttribute('aria-hidden')).toBe('true');
    expect(host.querySelector('[data-delete] [role=alert]')?.textContent).toBe(Y.youDeleteFailed);
  });

  test('[YOU-DELETE-UI] after Delete now the screen shows the empty state without making the database again, and a slow delete shows a busy state', async () => {
    await saveTrip(testTrip());
    await show();
    await type(field('you-weight'), '82');
    await click(button(Y.youDelete));
    await click(button(Y.youDeleteConfirm));
    await until(() => text().includes(Y.youDeleted), 'the deletion');
    await until(() => field('you-weight').value === '', 'the empty screen');
    await settle(100);
    expect((await indexedDB.databases()).map((d) => d.name)).not.toContain('copilot');
    // A delete that takes a long time says so and cannot be tapped twice.
    let release: () => void = () => undefined;
    await show(services({ deleteAll: () => new Promise((r) => { release = () => r({ ok: true }); }) }));
    await click(button(Y.youDelete));
    await click(button(Y.youDeleteConfirm));
    expect(button(Y.youDeleting).disabled).toBe(true);
    release();
    await until(() => text().includes(Y.youDeleted), 'the end of the wait');
  });

  test('[YOU-RIDER] the theme is put on the page again after an import and after a delete', async () => {
    await show();
    await click(radio('theme', 'dark'));
    await until(() => document.documentElement.getAttribute('data-theme') === 'dark', 'dark');
    const file = JSON.parse(JSON.stringify(await exportAll())) as { settings: { theme: string } };
    file.settings.theme = 'light';
    const input = field('you-import');
    Object.defineProperty(input, 'files', { value: [new File([JSON.stringify(file)], 'x.json')], configurable: true });
    await act(async () => { input.dispatchEvent(new Event('change', { bubbles: true })); });
    await until(() => host.querySelector('[data-import-preview]') !== null, 'the preview');
    await click(button(Y.youImportGo));
    if (host.querySelector('[data-import-warnings]')) await click(button(Y.youImportReplaceAnyway));
    await until(() => document.documentElement.getAttribute('data-theme') === 'light', 'light after the import');
    await click(button(Y.youDelete));
    await click(button(Y.youDeleteConfirm));
    await until(() => document.documentElement.getAttribute('data-theme') === null, 'the phone own theme after the delete');
  });
});

describe("Flat or hilly? on the post-ride report (owner ruling small)", () => {
  async function addRide(terrain: 'flat' | 'hilly', feel: 'A' | 'B' | 'C' = 'C'): Promise<void> {
    if (!host.querySelector('[data-ride-form]')) await click(button(Y.youRideOpen));
    await type(field('ride-hours'), '5');
    await type(field('ride-drank'), '3');
    await click(radio('ride-feel', feel));
    await click(radio('ride-terrain', terrain));
    await click(button(Y.youRideAdd));
    await until(() => host.querySelector('[data-ride-result]') !== null, 'the result');
  }

  test("[YOU-TERRAIN] each report carries one tap, Flat or hilly?, flat by default; a hilly report is kept apart, says so, and leaves the status and the count alone", async () => {
    await show();
    await click(button(Y.youRideOpen));
    expect(host.querySelector('legend')!.textContent).toBeTruthy();
    expect(radio('ride-terrain', 'flat').checked).toBe(true);
    await addRide('hilly');
    expect(host.querySelector('[data-hilly-kept]')!.textContent).toBe(Y.youRideHillyKept);
    await until(() => host.querySelector('[data-hilly-count]') !== null, 'the hilly count');
    expect(host.querySelector('[data-hilly-count]')!.textContent).toBe(Y.youLearnHilly(1));
    expect(text()).toContain(Y.youLearnNoRides); // no flat ride counted
    expect(host.querySelector('[data-calibration]')!.textContent).toBe(W.waterNotCalibrated);
    const kept = await readProfile();
    expect(kept.sumW).toBe(0);
    expect(kept.k).toBe(1);
    expect(await readRides()).toHaveLength(1);
    // The tap resets to flat for the next report, and a flat one counts and moves the factor.
    expect(radio('ride-terrain', 'flat').checked).toBe(true);
    await addRide('flat');
    await until(() => text().includes(Y.youLearnRides(1)), 'one flat ride');
    expect((await readProfile()).sumW).toBeGreaterThan(0);
    expect(host.querySelector('[data-hilly-count]')!.textContent).toBe(Y.youLearnHilly(1));
  });

  test("[YOU-TERRAIN] the export note and the empty-rides line of the import preview both say that hilly reports stay on this device, and a hilly result shows no caution and no schedule", async () => {
    await show();
    expect(text()).toContain('hilly water reports stay on this device');
    expect(Y.youImportRides(0)).toContain('hilly reports stay on this device');
    await click(button(Y.youRideOpen));
    await type(field('ride-hours'), '5');
    await type(field('ride-drank'), '4.5');
    await click(radio('ride-temp', 'warm'));
    await click(radio('ride-terrain', 'hilly'));
    await type(field('ride-loss'), '1');
    await click(button(Y.youRideAdd));
    await until(() => host.querySelector('[data-ride-result]') !== null, 'the result');
    const result = host.querySelector('[data-ride-result]')!.textContent!;
    expect(result).toContain(Y.youRideHillyKept);
    expect(result).toContain(W.waterDrinkToThirst);
    expect(host.querySelector('[data-over-drinking]')).toBeNull();
    expect(result).not.toContain(W.waterSaltyFood);
    expect((await readProfile()).weighedRides).toBe(0);
  });
});
