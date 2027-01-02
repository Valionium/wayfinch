// @vitest-environment jsdom
// The guided Trip (design of 8 Nov 2026, part 1): four steps, the trip line, the folded trip details and the message after a route
// is added. On the real store (fake IndexedDB), with a fixed clock and a stand-in for Prepare this route's network work.
import 'fake-indexeddb/auto';
import { IDBFactory } from 'fake-indexeddb';
import { render } from 'preact';
import { act } from 'preact/test-utils';
import { afterEach, beforeEach, describe, expect, test } from 'vitest';
import type { RouteStop } from '../../../src/core/screen/route-stops.ts';
import type { TripBeds } from '../../../src/ui/trip/stops.ts';
import { BD } from '../../../src/core/wording/en-beds.ts';
import { pointAtRouteKm } from '../../../src/core/geo/project.ts';
import { placeAt } from '../../fixtures/places.ts';
import { showKm } from '../../../src/core/wording/en.ts';
import { HO } from '../../../src/core/wording/en-handoff.ts';
import { appTripProgress, appTripStepPlaces } from '../../../src/core/wording/en-trip.ts';
import { W } from '../../../src/core/wording/en.ts';
import { TF } from '../../../src/core/wording/en-trip-fields.ts';
import type { StepName, StepReport } from '../../../src/data/prepare.ts';
import { clearCopies } from '../../../src/store/changed.ts';
import { closeDb, openDb } from '../../../src/store/db.ts';
import { savePrepared } from '../../../src/store/prepared.ts';
import { readTrip, saveTrip } from '../../../src/store/trip.ts';
import { refreshBikeSource } from '../../../src/ui/bike/live.ts';
import { installOffer } from '../../../src/ui/install.ts';
import { buildRoute } from '../../../src/core/route/profile.ts';
import { lineKey, planned, routeDoneLine, suggestedNights } from '../../../src/ui/trip/model.ts';
import { routeFromGpx } from '../../../src/ui/trip/read-gpx.ts';
import { browserTripServices } from '../../../src/ui/trip/services.ts';
import type { TripServices } from '../../../src/ui/trip/services.ts';
import { TripScreen } from '../../../src/ui/trip/trip.tsx';
import { DayPlan } from '../../../src/ui/trip/day-plan.tsx';
import { TripCheck } from '../../../src/ui/trip/tour-check.tsx';
import { fillText } from '../../../src/ui/language.ts';
import { testTrip } from '../../fixtures/build.ts';
import { fixtureGpx } from '../../fixtures/gpx.ts';

const host = document.createElement('div');
document.body.append(host);
const NOW = new Date('2026-10-10T09:00:00Z');

beforeEach(() => {
  render(null, host);
  closeDb();
  clearCopies();
  globalThis.indexedDB = new IDBFactory();
  localStorage.clear();
  refreshBikeSource();
  installOffer.value = null;
});
afterEach(() => { act(() => render(null, host)); });

const settle = async (ms = 0) => { await act(async () => { await new Promise((r) => setTimeout(r, ms)); }); };
async function until(check: () => boolean, what: string, ms = 8000): Promise<void> {
  const end = Date.now() + ms;
  while (!check()) {
    if (Date.now() > end) throw new Error(`waited for ${what}`);
    await settle(10);
  }
}
const text = () => host.textContent ?? '';
const step = (name: string) => host.querySelector<HTMLElement>(`[data-step="${name}"]`)!;
const openSteps = () => [...host.querySelectorAll<HTMLElement>('[data-step][data-open]')].map((e) => e.dataset.step);
const click = async (el: Element) => { await act(async () => { (el as HTMLElement).click(); }); };
const buttonIn = (root: ParentNode, name: string): HTMLButtonElement => {
  const found = [...root.querySelectorAll('button')].find((b) => b.textContent?.trim() === name);
  if (!found) throw new Error(`no button ${name}`);
  return found;
};

const stepNames: StepName[] = ['heights', 'places', 'hours', 'weather', 'baseline', 'save'];
const allOk = (): StepReport[] => stepNames.map((s) => ({ step: s, ok: true, note: null }));

/** A Prepare this route that ends well and leaves what the real one would: places, a forecast and the steps' record. */
function preparing(seen: string[] = []): Partial<TripServices> {
  return {
    prepare: async (onProgress) => {
      const trip = (await readTrip())!;
      for (const s of stepNames) { onProgress(s, 1, 2); await settle(20); seen.push(text()); }
      const db = await openDb();
      for (let i = 0; i < 12; i++) await db.put('places', { id: `node/${i}`, kind: 'water' });
      await db.put('forecast', { fetchedAt: NOW, runs: [], grid: [{ km: 0, lat: 49, lon: 8, hours: [{ at: new Date('2026-10-16T12:00:00Z') }] }], has15: false }, 'current');
      // Production preparation settles the saved matches before its result is shown.
      if (await db.count('matches')) await (await import('../../../src/data/day-stops.ts')).settleStops(NOW, undefined, { announce: false });
      await savePrepared(trip.route.id, { at: NOW, steps: allOk(), build: { id: 'b', builtAt: '2026-10-28', countries: {} }, forecastFetchedAt: null, baselineYears: null });
      return allOk();
    },
  };
}

const services = (over: Partial<TripServices> = {}): TripServices => ({ ...browserTripServices(() => NOW), ...over });

test('[TRIP-DAY-PLAN] a private night needs its own opt-in and a late first-day read cannot reach day two', async () => {
  const trip = testTrip({ departureDate: '2026-12-31', startTime: '10:15' });
  const basis = trip.route.stages.slice(0, -1).map((s) => s.endKm);
  trip.stops = { routeId: trip.route.id, basis,
    days: basis.map((km, i) => ({ km, placeId: String(i), name: 'Private hotel ' + i, town: null, by: 'rider', closed: true })) };
  const snap = { ...await services().load(), trip };
  let finish!: () => void;
  const stops: TripServices['stops'] = async (report, stage) => {
    if (stage?.day === 1) {
      await new Promise<void>((resolve) => { finish = resolve; });
      return [{ km: 89, kind: 'food', opens: 'food', label: null, spot: { lat: 49, lon: 8, name: 'Old day' } }];
    }
    report?.({ day: 2, kind: 'food', partial: true, time: '09:45',
      later: { start: '11:00', arrival: '14:00', laterArrival: '14:45', stops: [], marginMinutes: -30 },
      at: { lat: 49, lon: 8, km: basis[0]! + 5, name: 'Market', closes: '12:00', word: 'shop' } });
    return [];
  };
  await act(async () => render(<DayPlan snap={snap} stops={stops} tick="a" say={fillText} km={showKm} german={false} />, host));
  const input = () => host.querySelector<HTMLInputElement>('input[type=checkbox]')!;
  await click(input());
  const day = host.querySelector('select')!;
  await act(async () => { day.value = '2'; day.dispatchEvent(new Event('change', { bubbles: true })); });
  await act(async () => finish());
  const preview = () => host.querySelector('[data-day-preview]')!.textContent!;
  expect(preview()).toContain('1 January 2027');
  expect(preview()).toContain('30 min too late');
  expect(preview()).toContain('Market at km 5 closes at 12:00');
  expect(preview()).toContain('Incomplete data');
  expect(preview()).not.toContain('Old day');
  expect(preview()).not.toContain('Private hotel');
  expect(input().checked).toBe(false);
  await click(input());
  expect(preview()).toContain('Overnight stop closed · Private hotel 1');
  await click(input());
  expect(preview()).not.toContain('Private hotel');
});

test('[TRIP-FIRST] waits for the saved route before showing the Trip steps', async () => {
  const svc = services();
  const route = await routeFromGpx(await fixtureGpx('loop'), 'loop.gpx', svc.parseXml);
  await svc.addRoute(route, null);
  const snapshot = await svc.load();
  expect(snapshot.trip).not.toBeNull();
  let finish!: (value: typeof snapshot) => void;
  const loading = new Promise<typeof snapshot>((resolve) => { finish = resolve; });
  act(() => render(<TripScreen services={{ ...svc, load: () => loading }} />, host));
  expect(host.querySelector('.trip')?.getAttribute('aria-busy')).toBe('true');
  expect(openSteps()).toEqual([]);
  await act(async () => finish(snapshot));
  expect(host.querySelector('[data-step="route"]')?.getAttribute('data-state')).toBe('done');
  expect(openSteps()).toEqual(['getready']);
});

async function show(svc: TripServices = services()): Promise<TripServices> {
  act(() => render(null, host));
  await act(async () => { render(<TripScreen services={svc} />, host); });
  await until(() => host.querySelector('[data-trip-loaded]') !== null, 'Trip to load');
  // Add a route is a chunk of its own, in the open Route step.
  await until(() => host.querySelector('[data-step="route"][data-open]') === null || host.querySelector('[data-add-route]') !== null, 'Add a route');
  return svc;
}

async function pick(content: string): Promise<void> {
  await until(() => host.querySelector('[data-add-route] input[type=file]') !== null, 'the file picker');
  const input = host.querySelector<HTMLInputElement>('[data-add-route] input[type=file]')!;
  Object.defineProperty(input, 'files', { value: [new File([content], 'ride.gpx', { type: 'application/gpx+xml' })], configurable: true });
  await act(async () => { input.dispatchEvent(new Event('change', { bubbles: true })); });
}

async function withRoute(svc?: TripServices): Promise<TripServices> {
  const s = await show(svc);
  await pick(await fixtureGpx('heidelberg-strasbourg'));
  await until(() => host.querySelector('[data-summary]') !== null, 'the summary');
  // Prepare this route's body is a chunk of its own: it opens with its step.
  await until(() => host.querySelector('[data-getready]') !== null, 'Prepare this route');
  return s;
}

describe('Trip as four steps (guided Trip design §2.2)', () => {
  test('[TRIP-STEPS] with no route: Route, Prepare this route, Bags, Go in this order; only Route is open, the others are one grey line each', async () => {
    await show();
    const names = [...host.querySelectorAll<HTMLElement>('[data-step]')].map((e) => e.dataset.step);
    expect(names).toEqual(['route', 'getready', 'bags', 'go']);
    expect(openSteps()).toEqual(['route']);
    expect(step('route').querySelector('[data-add-route] input[type=file]')).not.toBeNull();
    expect(step('getready').dataset.state).toBe('later');
    expect(step('getready').textContent).toContain(W.appTripGetReadyLater);
    expect(step('bags').textContent).toContain(W.appTripBagsLater);
    expect(step('go').textContent).toContain(W.appTripGoLater);
    // Only Get ready and Bags need a route: without one they offer no button.
    expect(step('getready').querySelector('button')).toBeNull();
    expect(step('bags').querySelector('button')).toBeNull();
    expect(host.querySelector('ol[aria-label]')!.getAttribute('aria-label')).toBe(W.appTripStepsLabel);
  });

  test('[TRIP-STEPS] with a route the Route step folds to its line and Change, and the next step opens; tapping a folded step opens it and folds the others', async () => {
    await withRoute();
    const trip = (await readTrip())!;
    expect(step('route').dataset.state).toBe('done');
    expect(step('route').textContent).toContain(routeDoneLine(trip));
    expect(openSteps()).toEqual(['getready']);
    // The order is a suggestion: Bags opens before Prepare this route.
    await click(buttonIn(step('bags'), W.appTripStepBags));
    expect(openSteps()).toEqual(['bags']);
    await until(() => step('bags').textContent?.includes(HO.appHandoffButton) === true, 'the packing action');
    expect(step('bags').textContent).toContain(HO.appHandoffButton);
    const full = [...step('bags').querySelectorAll('a')].find((a) => a.textContent === W.appTripOpenBagPlanner)!;
    expect(full.getAttribute('href')).toBe('/tools/bags/#ride');
    expect(step('getready').querySelector('[data-getready]')).toBeNull();
    // Change on Route opens it again, with the route that is kept and the form for another (TRIP-ROUTE-KEPT); the departure date and
    // the nights are in Trip details since the owner's ruling A of 15 Nov 2026 (TRIP-DETAILS-ALL; before, they were here).
    await click(buttonIn(step('route'), W.appTripStepChange));
    expect(openSteps()).toEqual(['route']);
    await until(() => step('route').querySelector('[data-add-route] input[type=file]') !== null, 'the file picker in the Route step');
    expect(step('route').querySelector('[data-route-kept]')!.textContent).toBe(TF.appTripRouteKept(trip.route.name));
    expect(host.querySelector('#trip-date')).toBeNull();
    expect(host.querySelector('#trip-nights')).toBeNull();
    // Go is one tap away too, with the flight-mode line and Open Ahead.
    await click(buttonIn(step('go'), W.appTripStepGo));
    expect(openSteps()).toEqual(['go']);
    expect(step('go').textContent).toContain(W.appTripFlightMode);
    expect([...step('go').querySelectorAll('a')].find((a) => a.textContent === W.appTripOpenAhead)!.getAttribute('href')).toBe('#/ahead');
  });

  test('[TRIP-STEPS] once Prepare this route has run, it folds to what was saved with Update, and Bags is the step that opens', async () => {
    const svc = await withRoute(services(preparing()));
    await click(buttonIn(step('getready'), W.appTripGetReadyButton));
    await until(() => text().includes('12 places'), 'the result');
    // Right after the run the result stays in sight: the step the rider is in does not fold under them.
    expect(openSteps()).toEqual(['getready']);
    // A trip leaving today would be running, and open on Go: this one leaves in ten days.
    await svc.setDeparture('2026-10-20');
    await show(svc);
    expect(step('getready').dataset.state).toBe('done');
    expect(step('getready').textContent).toContain('12 places');
    expect(openSteps()).toEqual(['bags']);
    await click(buttonIn(step('getready'), W.appTripUpdateButton));
    expect(openSteps()).toEqual(['getready']);
    expect(step('getready').querySelector('[data-getready]')).not.toBeNull();
  });

  test('[TRIP-STEPS] during the trip every step is folded and Go is open', async () => {
    const real = services(preparing());
    await withRoute(real);
    await show({ ...real, load: async () => ({ ...(await real.load()), running: true }) });
    expect(openSteps()).toEqual(['go']);
    expect(step('route').dataset.state).toBe('done');
  });
});

describe('The trip line and the trip details (guided Trip design §2.1, §2.2)', () => {
  test('[TRIP-LINE] Trip starts with the trip itself: "No trip yet", then the route and "Starts today"', async () => {
    await show();
    expect(host.querySelector('[data-trip-line]')!.textContent).toContain(W.appTripNoTrip);
    await pick(await fixtureGpx('heidelberg-strasbourg'));
    await until(() => host.querySelector('[data-summary]') !== null, 'the summary');
    const line = host.querySelector('[data-trip-line]')!.textContent!;
    expect(line).toContain((await readTrip())!.route.name);
    expect(line).toContain('Starts today');
    const top = host.querySelector('.trip-main')!.firstElementChild!;
    expect(top.classList.contains('trip-line')).toBe(true);
    expect(top.nextElementSibling!.querySelector('[data-resume]')).not.toBeNull();
    expect(top.nextElementSibling!.nextElementSibling!.classList.contains('trip-bike')).toBe(true);
  });

  // The owner's ruling A of 15 Nov 2026 puts the date and the nights among them (TRIP-DETAILS-ALL); this test said they were not.
  test('[TRIP-DETAILS] the trip details are one folded line under the Route step until Trip details opens them', async () => {
    await withRoute();
    const details = host.querySelector<HTMLElement>('[data-trip-details]')!;
    expect(step('route').contains(details)).toBe(true);
    expect(details.textContent).toContain(W.appTripDetailsLine(W.appTripPaceSporting, '25', W.appTripStayCamping, '08:30'));
    expect(host.querySelector('#trip-start')).toBeNull();
    const toggle = buttonIn(details, W.appTripDetails);
    expect(toggle.getAttribute('aria-expanded')).toBe('false');
    await click(toggle);
    await until(() => host.querySelector('#trip-start') !== null, 'the details');
    expect(toggle.getAttribute('aria-expanded')).toBe('true');
    for (const id of ['#trip-start', '#trip-kph', '#trip-camp', 'input[name=pace]', 'input[name=stay]']) expect(details.querySelector(id), id).not.toBeNull();
    // A change saves as before, and the folded line follows it.
    await click(details.querySelector<HTMLInputElement>('input[name=pace][value=steady]')!);
    await until(() => details.textContent!.includes(W.appTripDetailsLine(W.appTripPaceSteady, '25', W.appTripStayCamping, '08:30')), 'the line to follow');
    expect((await readTrip())!.pace).toBe('steady');
  });
});

describe("Trip details holds the trip's details (the owner's ruling A of 15 Nov 2026)", () => {
  const detailsLine = () => host.querySelector<HTMLDialogElement>('[data-trip-details] dialog')!.querySelector('p')!.textContent;
  const nightsWord = (n: number) => `${n} ${n === 1 ? 'night' : 'nights'}`;

  test('[TRIP-DETAILS-ALL] the folded line names the date, the nights, pace, speed, stay and start; open, the date and the nights come first, with their own lines', async () => {
    await withRoute();
    const n = suggestedNights((await readTrip())!);
    expect(n).toBeGreaterThan(0);
    // Added today, Saturday 10 October: the date starts as today.
    expect(detailsLine()).toBe(`Sat 10 Oct · ${nightsWord(n)} · Sporting · 25 km/h · Camping · start 08:30`);
    const details = host.querySelector<HTMLElement>('[data-trip-details]')!;
    await click(buttonIn(details, W.appTripDetails));
    await until(() => details.querySelector('#trip-date') !== null && details.querySelector('#trip-start') !== null, 'the details with the date');
    // In this order, which is the order the keyboard reaches them in.
    expect([...details.querySelectorAll('input[id]')].map((i) => i.id)).toEqual(['trip-date', 'trip-nights', 'trip-start', 'trip-kph', 'trip-camp']);
    expect(details.textContent).toContain(TF.appTripNightsSuggested(n));
    expect(details.querySelector('[data-nights-stops]')!.getAttribute('role')).toBe('status');
    // The nights' own line sits beside the nights, before the next field.
    const nights = details.querySelector('#trip-nights')!;
    const said = details.querySelector('[data-nights-stops]')!;
    const start = details.querySelector('#trip-start')!;
    expect(nights.compareDocumentPosition(said) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    expect(said.compareDocumentPosition(start) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    // The Route step's own body holds neither.
    expect([...step('route').querySelectorAll('#trip-date, #trip-nights')].filter((el) => !details.contains(el))).toEqual([]);
  });

  test('[TRIP-DETAILS-ALL] the folded line follows the date and the nights, and says "No date yet" without a date; each saves as before', async () => {
    await withRoute();
    const details = host.querySelector<HTMLElement>('[data-trip-details]')!;
    await click(buttonIn(details, W.appTripDetails));
    await until(() => details.querySelector('#trip-nights') !== null, 'the nights');
    const nights = details.querySelector<HTMLInputElement>('#trip-nights')!;
    await act(async () => { nights.value = '3'; nights.dispatchEvent(new Event('input', { bubbles: true })); nights.dispatchEvent(new Event('change', { bubbles: true })); });
    await until(() => detailsLine()!.startsWith('Sat 10 Oct · 3 nights · '), 'the nights in the line');
    expect((await readTrip())!.route.stages).toHaveLength(4);
    const date = details.querySelector<HTMLInputElement>('#trip-date')!;
    await act(async () => { date.value = '2026-10-17'; date.dispatchEvent(new Event('change', { bubbles: true })); });
    await settle(900);
    await until(() => detailsLine() === 'Sat 17 Oct · 3 nights · Sporting · 25 km/h · Camping · start 08:30', 'the date in the line');
    expect((await readTrip())!.departureDate).toBe('2026-10-17');
    await click(buttonIn(details, TF.appTripDateClear));
    await until(() => detailsLine() === `${W.appTripLineNoDate} · 3 nights · Sporting · 25 km/h · Camping · start 08:30`, 'no date in the line');
    expect((await readTrip())!.departureDate).toBeNull();
  });

  // Review of PR 177, I-1 and m-6: on main a replace folded the Route step and took the nights' line with it; Trip details stays open
  // through a replace, so it must not keep what it said about the old route. And a day ride says so (the coordinator's ruling on m-4).
  test('[TRIP-DETAILS-ALL] [TRIP-STOPS-KEEP] a route replaced with Trip details open leaves no line about the old route beside the nights or the fields; a day ride reads "day ride"', async () => {
    await withRoute();
    const trip = (await readTrip())!;
    const ends = trip.route.stages.slice(0, -1).map((x) => x.endKm);
    expect(ends.length).toBeGreaterThan(0);
    await saveTrip({ ...trip, stops: { routeId: trip.route.id, basis: ends, days: ends.map((km, i) => ({ placeId: `p-${i}`, km, name: `Camping ${i + 1}`, town: null, by: 'auto' as const })) } });
    await show();
    const details = host.querySelector<HTMLElement>('[data-trip-details]')!;
    await click(buttonIn(details, W.appTripDetails));
    await until(() => details.querySelector('#trip-nights') !== null && details.querySelector('#trip-kph') !== null, 'the details');
    const n = ends.length + 1;
    const nights = details.querySelector<HTMLInputElement>('#trip-nights')!;
    await act(async () => { nights.value = String(n); nights.dispatchEvent(new Event('input', { bubbles: true })); nights.dispatchEvent(new Event('change', { bubbles: true })); });
    const said = () => details.querySelector('[data-nights-stops]')?.textContent ?? '';
    await until(() => said().startsWith(`New stops for ${n} nights`), 'the nights line');
    const kph = details.querySelector<HTMLInputElement>('#trip-kph')!;
    await act(async () => { kph.value = '60'; kph.dispatchEvent(new Event('input', { bubbles: true })); kph.dispatchEvent(new Event('change', { bubbles: true })); });
    await until(() => details.textContent!.includes(W.appStoreFlatKphRange), 'the speed refused');
    // Another route, Trip details still open.
    await click(buttonIn(step('route'), W.appTripStepChange));
    await pick(await fixtureGpx('loop'));
    await until(() => host.querySelector('[data-replace]') !== null, 'the question');
    await click(buttonIn(host.querySelector('[data-replace]')!, TF.appTripReplaceYes));
    await until(() => host.querySelector('[data-trip-line]')!.textContent!.includes('Heilbronn loop'), 'the new route');
    await until(() => details.querySelector('#trip-nights') !== null, 'the nights of the new route');
    await settle(100);
    expect(buttonIn(details, W.appTripDetails).getAttribute('aria-expanded')).toBe('true');
    expect(said()).toBe('');
    expect(details.textContent).not.toContain(W.appStoreFlatKphRange);
    expect(document.activeElement?.id).not.toBe('trip-date');
    expect(suggestedNights((await readTrip())!)).toBe(0);
    expect(detailsLine()).toBe('Sat 10 Oct · day ride · Sporting · 25 km/h · Camping · start 08:30');
  });

  // Review of PR 177, re-check probes R1 and R2 (note n-1): checked by hand there, pinned here. A trip with stops, Trip details open,
  // and a change of nights that says its line.
  async function nightsSaid(open: 'date' | 'details'): Promise<{ details: HTMLElement; n: number; said: () => string; nights: () => HTMLInputElement }> {
    await withRoute();
    const trip = (await readTrip())!;
    const ends = trip.route.stages.slice(0, -1).map((x) => x.endKm);
    expect(ends.length).toBeGreaterThan(0);
    await saveTrip({ ...trip, stops: { routeId: trip.route.id, basis: ends, days: ends.map((km, i) => ({ placeId: `p-${i}`, km, name: `Camping ${i + 1}`, town: null, by: 'auto' as const })) } });
    await show();
    const details = host.querySelector<HTMLElement>('[data-trip-details]')!;
    if (open === 'date') {
      await click(buttonIn(host.querySelector('[data-trip-line]')!, W.appTripChangeDate));
      await until(() => document.activeElement?.id === 'trip-date', 'the focus on the date');
    } else {
      await click(buttonIn(details, W.appTripDetails));
    }
    await until(() => details.querySelector('#trip-nights') !== null, 'the nights');
    const n = ends.length + 1;
    const nights = () => details.querySelector<HTMLInputElement>('#trip-nights')!;
    nights().focus();
    await act(async () => { nights().value = String(n); nights().dispatchEvent(new Event('input', { bubbles: true })); nights().dispatchEvent(new Event('change', { bubbles: true })); });
    const said = () => details.querySelector('[data-nights-stops]')?.textContent ?? '';
    await until(() => said().startsWith(`New stops for ${n} nights`), 'the nights line');
    return { details, n, said, nights };
  }
  /** What this window hears when another one has written the trip. */
  const tripChangedElsewhere = async () => {
    await act(async () => { window.dispatchEvent(new StorageEvent('storage', { key: 'copilot:changed', newValue: JSON.stringify({ at: Date.now() + 1, section: 'trip' }) })); });
  };

  test('[TRIP-DETAILS-ALL] [TRIP-STOPS-KEEP] a route replaced in another window, with Trip details opened by Change date, clears the line beside the nights and leaves the focus off the date', async () => {
    const { details, said } = await nightsSaid('date');
    expect(document.activeElement?.id).toBe('trip-nights');
    // Another window replaces the route with the loop, through the store, and tells this one.
    const other = services();
    const old = (await readTrip())!.route;
    expect((await other.addRoute(await routeFromGpx(await fixtureGpx('loop'), 'loop.gpx', other.parseXml), old)).kind).toBe('replaced');
    await tripChangedElsewhere();
    await until(() => host.querySelector('[data-trip-line]')!.textContent!.includes('Heilbronn loop'), 'the new route');
    await until(() => details.querySelector('#trip-nights') !== null, 'the nights of the new route');
    await settle(100);
    expect(buttonIn(details, W.appTripDetails).getAttribute('aria-expanded')).toBe('true');
    expect(said()).toBe('');
    expect(document.activeElement?.id).not.toBe('trip-date');
    // Change date still answers its next tap.
    await click(buttonIn(host.querySelector('[data-trip-line]')!, W.appTripChangeDate));
    await until(() => document.activeElement?.id === 'trip-date', 'the focus on the date again');
  });

  test('[TRIP-REPLACE-ASKS] a GPX section boundary at the same place resets route-specific controls', async () => {
    const point = (lat: number) => ({ lat, lon: 8, ele: 100 });
    const points = [point(49), point(49.1), point(49.1), point(49.2)];
    const continuous = await buildRoute(points, 'Continuous', 'gpx');
    const split = await buildRoute(points.map((p, i) => i === 2 ? { ...p, break: true as const } : p), 'Split', 'gpx');
    expect(continuous.lengthKm).toBe(split.lengthKm);
    expect(lineKey(split)).not.toBe(lineKey(continuous));
  });

  test("[TRIP-DETAILS-ALL] [TRIP-STOPS-KEEP] Prepare this route's heights step (a new route id, the same points) keeps the line beside the nights and the nights", async () => {
    const { details, n, said, nights } = await nightsSaid('details');
    const before = said();
    const climbing = () => host.querySelector('[data-summary]')!.textContent!.match(/[\d,]+ m up/)?.[0];
    const climbed = climbing();
    expect(climbed).toBeTruthy();
    // The heights step's write: the same points with the looked-up heights, so a new id, the days planned for the nights set.
    const trip = (await readTrip())!;
    const looked = await buildRoute(trip.route.points.map((p) => ({ lat: p.lat, lon: p.lon, ele: (p.ele ?? 100) * 1.5 })), trip.route.name, trip.route.source);
    expect(looked.id).not.toBe(trip.route.id);
    expect(lineKey(looked)).toBe(lineKey(trip.route));
    await saveTrip({ ...trip, route: planned(looked, { flatKph: trip.flatKph, pace: trip.pace ?? 'sporting', nights: n }) });
    await tripChangedElsewhere();
    await until(() => climbing() !== climbed, 'the new heights');
    await settle(100);
    expect((await readTrip())!.route.id).toBe(looked.id);
    expect(buttonIn(details, W.appTripDetails).getAttribute('aria-expanded')).toBe('true');
    expect(said()).toBe(before);
    expect(nights().value).toBe(String(n));
    expect(detailsLine()).toBe(`Sat 10 Oct · ${nightsWord(n)} · Sporting · 25 km/h · Camping · start 08:30`);
  });

  test('[TRIP-DETAILS-ALL] without a trip Trip details is as before: its line names pace, speed, stay and start, and it holds no date or nights', async () => {
    await show();
    expect(detailsLine()).toBe('Sporting · 25 km/h · Camping · start 08:30');
    const details = host.querySelector<HTMLElement>('[data-trip-details]')!;
    await click(buttonIn(details, 'Pace and overnight stay'));
    await until(() => details.querySelector('#trip-start') !== null, 'the details');
    expect(details.querySelector('#trip-date')).toBeNull();
    expect(details.querySelector('#trip-nights')).toBeNull();
  });
});

describe('The message after a route is added (owner\'s item 2)', () => {
  test('[TRIP-ADDED-NEXT] the message names Prepare this route, says Ahead needs it, and its button runs Prepare this route with its progress', async () => {
    const seen: string[] = [];
    await withRoute(services(preparing(seen)));
    const name = (await readTrip())!.route.name;
    const said = host.querySelector<HTMLElement>('[data-added]')!;
    expect(said.textContent).toContain(TF.appTripAdded(name));
    expect(said.textContent).toContain(TF.appTripNextGetReady);
    expect(step('getready').contains(said)).toBe(true);
    // The message's button is the step's one Prepare this route button, not a second one.
    expect([...step('getready').querySelectorAll('button')].filter((b) => b.textContent === W.appTripGetReadyButton)).toHaveLength(1);
    await click(buttonIn(said, W.appTripGetReadyButton));
    await until(() => text().includes('12 places'), 'the result');
    expect(seen.some((t) => t.includes(appTripProgress(2, 6, appTripStepPlaces)))).toBe(true);
  });

  test('[TRIP-ADDED-NEXT] a replaced route says so with the same next step', async () => {
    await withRoute();
    await click(buttonIn(step('route'), W.appTripStepChange));
    await pick(await fixtureGpx('loop'));
    await until(() => host.querySelector('[data-replace]') !== null, 'the question');
    await click(buttonIn(host.querySelector('[data-replace]')!, TF.appTripReplaceYes));
    await until(() => host.querySelector('[data-added]') !== null, 'the message');
    const name = (await readTrip())!.route.name;
    expect(host.querySelector('[data-added]')!.textContent).toContain(`${TF.appTripReplaced(name)} ${TF.appTripNextGetReady}`);
    expect(openSteps()).toEqual(['getready']);
  });
});

test('[TRIP-TOUR-CHECK] arrival and rest days change the date but never renumber the riding stages', async () => {
  const trip = testTrip({ departureDate: '2026-12-31' });
  const snap = { ...await services().load(), trip, zone: 'Europe/Berlin' };
  const show = async (now: string, day: number) => {
    await act(async () => render(<TripCheck ready snap={{ ...snap, now: new Date(now + 'T09:00:00Z') }}
      check={{ day, kind: 'daylight', time: '10:15', partial: false }} say={fillText} km={showKm} />, host));
  };
  const today = () => host.querySelector('[data-today-stage]')?.textContent;
  const limit = () => host.querySelector('[data-limiting-stage]');
  await show('2026-12-31', 2);
  expect(today()).toBe('Today · Stage 1');
  expect(limit()?.querySelector('time')?.dateTime).toBe('2027-01-01');
  trip.journey = { id: 'travel', days: [false, true, false, ...trip.route.stages.slice(1).map(() => true)]
    .map((ride, i) => ({ id: 'd' + i, ride })) };
  await show('2027-01-01', 4);
  expect(today()).toBe('Today · No riding stage');
  expect(limit()?.textContent).toContain('Least time to spare · Stage 2');
  expect(limit()?.querySelector('time')?.dateTime).toBe('2027-01-02');
  await show('2027-01-02', 4);
  expect(today()).toBe('Today · Stage 2');
  expect(limit()?.querySelector('time')).toBeNull();
});

test('[TRIP-TOUR-CHECK] a check appears with the route, then highlights a closing shop and opens the start time without changing it', async () => {
  const svc = await withRoute(services({ ...preparing(), stops: async (report) => {
    report?.({ day: 1, kind: 'food', time: '09:45', at: { word: 'supermarket', name: 'Markt', km: 30, lat: 49, lon: 8, closes: '12:00' }, partial: false });
    return [];
  } }));
  const check = () => host.querySelector<HTMLElement>('[data-tour-check]')!;
  expect(check().textContent).toContain('Prepare');
  await click(buttonIn(check(), 'Review preparation'));
  expect(document.activeElement).toBe(step('getready').querySelector('h2'));
  await click(buttonIn(step('getready'), W.appTripGetReadyButton));
  await until(() => !!check()?.textContent?.includes('09:45'), 'automatic check');
  expect(check().textContent).toContain('Markt');
  expect(check().textContent).toContain('km 30');
  expect(check().textContent).toContain('12:00');
  await click(buttonIn(check(), 'Check detour'));
  await until(() => !!host.querySelector('.nav-detour'), 'detour details');
  expect(host.querySelector<HTMLDetailsElement>('[data-nav-export]')!.open).toBe(true);
  expect(host.querySelector('.nav-plan bdi')?.textContent).toBe('Markt');
  expect(host.querySelector('.nav-detour')?.textContent).toContain('straight line');
  const before = (await svc.load()).trip!.startTime;
  await click(buttonIn(check(), 'Review start time'));
  await until(() => document.activeElement?.id === 'trip-start', 'start field');
  expect((await svc.load()).trip!.startTime).toBe(before);
});

test('[TRIP-START-COMPARE] a preview keeps the warning and shows a changed shop and a daylight margin together', async () => {
  const svc = await withRoute(services({ ...preparing(), stops: async (report) => {
    report?.({ day: 1, kind: 'daylight', time: '09:00', sunset: '17:00', partial: true,
      later: { start: '09:15', arrival: '16:00', laterArrival: '16:45', light: 'margin',
        stops: [{ id: 'm', name: 'Riverside', word: 'shop', km: 30, lat: 49, lon: 8, arrival: '11:45', closes: '12:00', gained: false, water: true, food: true }] },
    });
    return [];
  } }));
  await click(buttonIn(step('getready'), W.appTripGetReadyButton));
  const check = () => host.querySelector<HTMLElement>('[data-tour-check]')!;
  await until(() => !!check()?.querySelector('summary'), 'start preview');
  const before = (await svc.load()).trip!.startTime;
  await click(check().querySelector('summary')!);
  const text = check().querySelector('[data-preview]')!.textContent!;
  for (const word of ['09:15', '16:00', '16:45', 'Riverside', 'km 30', '11:45', '12:00', 'daylight margin']) expect(text).toContain(word);
  expect(text).toContain('30 min');
  expect(text).toContain('Finish');
  expect(text.match(/Riverside/g)).toHaveLength(1);
  expect(check().textContent).toContain('Incomplete data');
  expect((await svc.load()).trip!.startTime).toBe(before);
});

describe('The stops on the height profile (guided Trip design §6)', () => {
  const STOPS: RouteStop[] = [
    { kind: 'water', km: 20, opens: 'water', label: 'Brunnen Wiesloch' },
    { kind: 'food', km: 20.5, opens: 'food', label: 'Café Sonne' },
    { kind: 'sleep', km: 80, opens: 'sleep', label: null },
  ];

  test('[TRIP-STOPS] before Prepare this route the profile has no icons and says when they come', async () => {
    let asked = 0;
    await withRoute(services({ stops: async () => { asked += 1; return STOPS; } }));
    const summary = host.querySelector('[data-summary]')!;
    expect(summary.querySelectorAll('[data-profile-stops] button')).toHaveLength(0);
    expect(summary.textContent).toContain(W.appAheadStopsAfter);
    expect(asked).toBe(0);
  });

  test('[TRIP-STOPS] after it, each stop sits on the profile at its km; close ones share a "+N" button; a tap lists them under the profile and opens no card', async () => {
    const svc = await withRoute(services({ ...preparing(), stops: async () => STOPS }));
    await click(buttonIn(step('getready'), W.appTripGetReadyButton));
    await until(() => text().includes('12 places'), 'the result');
    await until(() => host.querySelectorAll('[data-profile-stops] button').length > 0, 'the icons');
    const length = (await readTrip())!.route.lengthKm;
    const buttons = [...host.querySelectorAll<HTMLButtonElement>('[data-profile-stops] button')];
    expect(buttons).toHaveLength(2);
    const [pair, sleep] = buttons as [HTMLButtonElement, HTMLButtonElement];
    expect(pair.textContent).toContain(W.appAheadIconMore(1));
    expect(pair.className).toContain('ah-icon-water');
    expect(sleep.className).toContain('ah-icon-sleep');
    expect(parseFloat(sleep.style.left)).toBeCloseTo((80 / length) * 100, 1);
    expect(host.querySelector('[data-stop-list]')).toBeNull();
    const hash = location.hash;
    await click(pair);
    const list = host.querySelector('[data-stop-list]')!;
    expect([...list.querySelectorAll('li')].map((li) => li.textContent)).toEqual([
      `${W.appAheadIconWater('20')} · Brunnen Wiesloch`, `${W.appAheadIconFood('20.5')} · Café Sonne`,
    ]);
    expect(location.hash).toBe(hash);
    // For screen readers, one list of every stop after the profile, in the strip's own words.
    const all = host.querySelector('[data-stops-all]')!;
    expect([...all.querySelectorAll('li')].map((li) => li.textContent)).toEqual([W.appAheadIconWater('20'), W.appAheadIconFood('20.5'), W.appAheadIconSleep('80')].map((w, n) => (STOPS[n]!.label ? `${w} · ${STOPS[n]!.label}` : w)));
    void svc;
  });

  test('[TRIP-STOPS] the real services read the stops from the store: none for a route with nothing saved, and nothing throws', async () => {
    const svc = await withRoute();
    await expect(svc.stops()).resolves.toEqual([]);
  });

  test('[TRIP-DAY-BEDS] before Get ready offline the days say they will name a place to sleep; after it each day but the last names one, or plainly none', async () => {
    let asked = 0;
    const beds = async (): Promise<TripBeds> => {
      asked += 1;
      const stages = (await readTrip())!.route.stages;
      const days = stages.map((s, i) => ({
        day: s.day, endKm: s.endKm, last: i === stages.length - 1, town: i === 1 ? { name: 'Bingen', km: s.endKm + 2 } : null,
        bed: i === 0 ? { placeId: 'hotel', name: 'Hotel Krone', km: s.endKm + 2.4, offRouteM: 120, kind: 'lodging' as const, town: 'Mainz' } : null,
      }));
      return { days, websites: new Map([['hotel', 'https://krone.example/']]) };
    };
    await withRoute(services({ ...preparing(), dayBeds: beds }));
    const days = (await readTrip())!.route.stages;
    expect(days.length).toBeGreaterThan(1);
    const summary = (): Element => host.querySelector('[data-summary]')!;
    expect(summary().textContent).toContain(BD.appTripBedsAfter);
    expect(summary().querySelectorAll('[data-day-bed]')).toHaveLength(0);
    expect(asked).toBe(0);
    await click(buttonIn(step('getready'), W.appTripGetReadyButton));
    await until(() => text().includes('12 places'), 'the result');
    await until(() => summary().querySelectorAll('[data-day-bed]').length > 0, 'the day lines');
    expect(summary().textContent).not.toContain(BD.appTripBedsAfter);
    const lines = [...summary().querySelectorAll('.trip-days li')].map((li) => li.querySelector('[data-day-bed]')?.textContent ?? null);
    expect(lines[0]).toBe(BD.appTripBedNear('Hotel Krone', showKm(days[0]!.endKm + 2.4), 'Mainz'));
    expect(summary().querySelector('.trip-days a')?.getAttribute('href')).toBe('https://krone.example/');
    expect(summary().querySelector('.trip-days a')?.getAttribute('aria-label')).toBe('Website · krone.example · Hotel Krone');
    expect(lines.at(-1)).toBeNull(); // the last day ends at the route's end
    if (days.length > 2) expect(lines[1]).toContain('Nearest town Bingen');
  });
});

describe('Days that end where you can sleep (owner, 9 Nov 2026)', () => {
  /** Two sleep places near day 1's planned end, matched to the route, as Prepare this route saves them. */
  async function bedsNearDay1(): Promise<{ end: number }> {
    const trip = (await readTrip())!;
    const end = trip.route.stages[0]!.endKm;
    const db = await openDb();
    for (const [id, kind, name, km] of [['b1', 'lodging', 'Gasthof Adler', end + 1.5], ['b2', 'campsite', 'Camping Rheinaue', end - 2]] as const) {
      const p = pointAtRouteKm(trip.route, km);
      await db.put('places', placeAt(kind, p.lat, p.lon, { id, name, contact: { phones: [], website: id === 'b1' ? 'https://adler.example/rooms' : 'javascript:alert(1)' } }));
      await db.add('matches', { placeId: id, km, offRouteM: 0 });
    }
    return { end };
  }
  const lines = (): string[] => [...host.querySelectorAll('[data-summary] .trip-days li')].map((li) => li.querySelector('span')!.textContent ?? '');

  test('[TRIP-DAY-STOPS] after Prepare this route a day reads "Day 1 · 91.4 km to …"; Change stop offers the places near and No stop; a pick moves the day, Undo brings it back', async () => {
    await withRoute(services({ ...preparing() }));
    expect(host.querySelector('[data-summary]')!.textContent).toContain(BD.appTripBedsAfter);
    await bedsNearDay1();
    await click(buttonIn(step('getready'), W.appTripGetReadyButton));
    await until(() => text().includes('14 places'), 'the result'); // the 12 of the stand-in and the two beds
    await until(() => lines()[0]!.includes(' to '), 'day 1 to a place');
    const t = (await readTrip())!;
    expect(lines()[0]).toBe(BD.appTripDayTo(1, showKm(t.route.stages[0]!.endKm - t.route.stages[0]!.startKm), 'Camping Rheinaue'));
    expect(t.stops!.days[0]!.name).toBe('Camping Rheinaue'); // a camping trip: the campsite first
    const firstDay = host.querySelector('.trip-days li')!;
    expect(firstDay.querySelector('a')).toBeNull();
    const change = host.querySelector<HTMLButtonElement>('[data-stop-change="1"]')!;
    expect(change.getAttribute('aria-expanded')).toBe('false');
    await click(change);
    await until(() => host.querySelector('[data-stop-choices] button') !== null, 'the choices');
    const offered = [...host.querySelectorAll<HTMLButtonElement>('[data-stop-choices] button')].map((b) => b.textContent);
    expect(offered).toEqual([expect.stringContaining('Camping Rheinaue'), expect.stringContaining('Gasthof Adler'), BD.appTripStopNo]);
    await click(buttonIn(host.querySelector('[data-stop-choices]')!, offered[1]!));
    await until(() => lines()[0]!.includes('Gasthof Adler'), 'day 1 to the guest house');
    expect((await readTrip())!.stops!.days[0]).toMatchObject({ name: 'Gasthof Adler', by: 'rider' });
    await until(() => firstDay.querySelector('a') !== null, 'the selected accommodation website');
    const website = firstDay.querySelector('a')!;
    expect(website.getAttribute('href')).toBe('https://adler.example/rooms');
    expect(website.getAttribute('aria-label')).toContain('Gasthof Adler');
    expect(website.target).toBe('_blank');
    expect(website.rel).toBe('noopener noreferrer');
    await click(buttonIn(host.querySelector('[data-summary]')!, BD.appTripStopUndo));
    await until(() => lines()[0]!.includes('Camping Rheinaue'), 'day 1 back');
    expect(firstDay.querySelector('a')).toBeNull();
    await click(host.querySelector<HTMLButtonElement>('[data-stop-change="1"]')!);
    await until(() => host.querySelector('[data-stop-choices] button') !== null, 'the choices again');
    await click(buttonIn(host.querySelector('[data-stop-choices]')!, BD.appTripStopNo));
    await until(() => !lines()[0]!.includes(' to '), 'day 1 split by effort');
    expect(host.querySelector('[data-summary]')!.textContent).toContain(BD.appTripStopSplit);
  }, 30_000);
});

describe('Review of PR 101: the day lines and Change stop', () => {
  async function placesNearDay1(list: [string, 'lodging' | 'campsite' | 'settlement', string, number][]): Promise<number> {
    const trip = (await readTrip())!;
    const end = trip.route.stages[0]!.endKm;
    const db = await openDb();
    for (const [id, kind, name, off] of list) {
      const p = pointAtRouteKm(trip.route, end + off);
      await db.put('places', placeAt(kind, p.lat, p.lon, { id, name }));
      await db.add('matches', { placeId: id, km: end + off, offRouteM: 0 });
    }
    return end;
  }
  const dayLine = (): Element => host.querySelector('[data-summary] .trip-days li')!;
  /** The day's first line, such as "Day 1 · 80.2 km to Camping Rheinaue". */
  const dayText = (): string => dayLine().querySelector('span')?.textContent ?? '';
  async function prepared(): Promise<void> {
    await click(buttonIn(step('getready'), W.appTripGetReadyButton));
    await until(() => text().includes(' places'), 'the result');
  }

  test('[TRIP-DAY-STOPS] a day with no place to sleep near its end keeps the nearest town line (M1)', async () => {
    await withRoute(services({ ...preparing() }));
    await placesNearDay1([['t1', 'settlement', 'Bingen', 2]]);
    await prepared();
    await until(() => (dayLine().textContent ?? '').includes('Nearest town Bingen'), 'the town line');
  }, 30_000);

  test("[TRIP-DAY-STOPS] Change stop says which day and stop it changes, marks the current one, keeps the focus, says the change; another window's change ends its Undo (M3, M7)", async () => {
    await withRoute(services({ ...preparing() }));
    await placesNearDay1([['b1', 'lodging', 'Gasthof Adler', 1.5], ['b2', 'campsite', 'Camping Rheinaue', -2]]);
    await prepared();
    await until(() => dayText().includes(' to ') && host.querySelector('[data-stop-change="1"]') !== null, 'day 1 to a place, with its Change stop');
    const change = (): HTMLButtonElement => host.querySelector<HTMLButtonElement>('[data-stop-change="1"]')!;
    expect(change().getAttribute('aria-label')).toBe(BD.appTripStopChangeLabel(1, 'Camping Rheinaue'));
    await click(change());
    await until(() => host.querySelector('[data-stop-choices] button') !== null, 'the choices');
    const list = host.querySelector('[data-stop-choices]')!;
    expect(change().getAttribute('aria-controls')).toBe(list.id);
    const current = list.querySelector('[aria-current="true"]')!;
    expect(current.textContent).toContain('Camping Rheinaue');
    await click(buttonIn(list, [...list.querySelectorAll('button')].find((b) => b.textContent!.includes('Gasthof Adler'))!.textContent!));
    await until(() => dayText().includes('Gasthof Adler'), 'day 1 to the guest house');
    expect(document.activeElement).toBe(change());
    expect(host.querySelector('[data-stop-said]')!.textContent).toBe(BD.appTripStopChanged(1));
    expect(host.querySelector('[data-summary]')!.textContent).toContain(BD.appTripStopUndo);
    // Another window picks "No stop" for day 1: this window's Undo would bring back what that window replaced, so it goes.
    await (await import('../../../src/data/day-stops.ts')).settleStops(NOW, { day: 1, to: null });
    await until(() => !dayText().includes(' to '), "the other window's change");
    expect([...host.querySelectorAll('[data-summary] button')].some((b) => b.textContent === BD.appTripStopUndo)).toBe(false);
  }, 30_000);
});

describe('What the review of PR 73 found', () => {
  /** A Prepare this route held at its places step until `release`, counting its calls. */
  function gated(): { svc: Partial<TripServices>; calls: () => number; release: () => void } {
    let n = 0;
    let open: () => void = () => undefined;
    const held = new Promise<void>((r) => { open = r; });
    const done = preparing();
    return {
      calls: () => n,
      release: () => open(),
      svc: {
        prepare: async (onProgress, onNotice) => {
          n += 1;
          onProgress('places', 3, 14);
          await held;
          return done.prepare!(onProgress, onNotice);
        },
      },
    };
  }

  test('[TRIP-GETREADY] one run at a time: folding the step mid-run, reopening it and tapping again shows the running progress and starts nothing new', async () => {
    const g = gated();
    await withRoute(services(g.svc));
    await click(buttonIn(step('getready'), W.appTripGetReadyButton));
    await until(() => text().includes(appTripProgress(2, 6, appTripStepPlaces)), 'the progress');
    await click(buttonIn(step('bags'), W.appTripStepBags));
    expect(openSteps()).toEqual(['bags']);
    // Folded, the step says it is working, not what it will do.
    expect(step('getready').textContent).toContain(W.appTripWorking);
    await click(buttonIn(step('getready'), W.appTripGetReadyTitle));
    await until(() => step('getready').querySelector('[data-getready]') !== null, 'the step again');
    expect(step('getready').textContent).toContain(appTripProgress(2, 6, appTripStepPlaces));
    for (const b of [...step('getready').querySelectorAll('button')].filter((x) => x.getAttribute('aria-busy') === 'true')) await click(b);
    g.release();
    await until(() => text().includes('12 places'), 'the result');
    expect(g.calls()).toBe(1);
  });

  test('[AH-BEFORE-READY] Trip and Ahead share the one run: started on Trip, Ahead\'s card shows its progress and its button starts nothing new', async () => {
    const g = gated();
    const svc = await withRoute(services(g.svc));
    await click(buttonIn(step('getready'), W.appTripGetReadyButton));
    await until(() => text().includes(appTripProgress(2, 6, appTripStepPlaces)), 'the progress');
    const { NeedReady } = await import('../../../src/ui/ahead/need-ready.tsx');
    const other = document.createElement('div');
    document.body.append(other);
    let retried = 0;
    const actions = { getReady: svc.prepare, retry: async () => { retried += 1; } } as unknown as Parameters<typeof NeedReady>[0]['actions'];
    await act(async () => { render(<NeedReady actions={actions} failed={[]} />, other); });
    expect(other.textContent).toContain(appTripProgress(2, 6, appTripStepPlaces));
    await click(other.querySelector('button')!);
    g.release();
    await until(() => text().includes('12 places'), 'the result');
    expect(g.calls()).toBe(1);
    await until(() => retried > 0, 'Ahead reads again');
    act(() => render(null, other));
    other.remove();
  });

  test('[WIDE-DROP] a GPX dropped on Trip goes to the Route step whatever step is open, and asks before it replaces the route', async () => {
    await withRoute();
    expect(openSteps()).toEqual(['getready']);
    const before = (await readTrip())!.route.id;
    // What src/ui/wide/drop.ts does with a file dropped on Trip.
    const zone = host.querySelector<HTMLElement>('[data-trip-drop]')!;
    const file = new File([await fixtureGpx('loop')], 'loop.gpx');
    await act(async () => { zone.dispatchEvent(new CustomEvent('filedrop', { detail: file })); });
    await until(() => host.querySelector('[data-replace]') !== null, 'the question');
    expect(openSteps()).toEqual(['route']);
    expect(step('route').contains(host.querySelector('[data-replace]'))).toBe(true);
    expect((await readTrip())!.route.id).toBe(before);
  });

  test('[WIDE-DROP] a dropped GPX whose replace was cancelled is let go: Change on Route later does not ask again', async () => {
    await withRoute();
    const zone = host.querySelector<HTMLElement>('[data-trip-drop]')!;
    const file = new File([await fixtureGpx('loop')], 'loop.gpx');
    await act(async () => { zone.dispatchEvent(new CustomEvent('filedrop', { detail: file })); });
    await until(() => host.querySelector('[data-replace]') !== null, 'the question');
    await click(buttonIn(host.querySelector('[data-replace]')!, TF.appTripReplaceCancel));
    await click(buttonIn(step('bags'), W.appTripStepBags));
    await click(buttonIn(step('route'), W.appTripStepChange));
    await until(() => step('route').querySelector('[data-add-route]') !== null, 'Add a route');
    await settle(100);
    expect(host.querySelector('[data-replace]')).toBeNull();
  });

  test('[TRIP-STEPS] a step opened from the keyboard takes the focus to its heading, for Bags\' title and for Change on Route', async () => {
    await withRoute();
    const bags = buttonIn(step('bags'), W.appTripStepBags);
    bags.focus();
    await click(bags);
    await settle(10);
    expect(step('bags').contains(document.activeElement)).toBe(true);
    expect(document.activeElement!.tagName).toBe('H2');
    const change = buttonIn(step('route'), W.appTripStepChange);
    change.focus();
    await click(change);
    await settle(10);
    expect(step('route').contains(document.activeElement)).toBe(true);
  });

  test('[TRIP-STOPS] the stops are read again after Update weather: a newer forecast can move the cover icons', async () => {
    const svc = await withRoute(services(preparing()));
    await click(buttonIn(step('getready'), W.appTripGetReadyButton));
    await until(() => text().includes('12 places'), 'the result');
    const { RouteSummary } = await import('../../../src/ui/trip/summary.tsx');
    const snap = await svc.load();
    let asked = 0;
    const stops = async (): Promise<RouteStop[]> => { asked += 1; return []; };
    const other = document.createElement('div');
    document.body.append(other);
    await act(async () => { render(<RouteSummary snap={snap} stops={stops} />, other); });
    await settle(10);
    expect(asked).toBe(1);
    await act(async () => { render(<RouteSummary snap={{ ...snap, forecastFetchedAt: new Date(NOW.getTime() + 3_600_000) }} stops={stops} />, other); });
    await settle(10);
    expect(asked).toBe(2);
    act(() => render(null, other));
    other.remove();
  });
});

describe('After the launch, part 4 (the owner\'s preview check of 8 Nov 2026)', () => {
  const goLink = () => [...step('go').querySelectorAll('a')].find((a) => a.textContent === W.appTripOpenAhead) ?? null;

  test('[TRIP-NEED-STEP] the Prepare this route step says En route needs it for as long as it is not done: open, folded, after a reload; then it goes', async () => {
    expect(W.appAheadNeedTitle).toBe('En route needs Prepare this route');
    const svc = await withRoute(services(preparing()));
    expect(step('getready').textContent).toContain(W.appAheadNeedTitle);
    // Not only in the message after the route was added: Trip shown again, without it, still says so.
    await show(svc);
    await until(() => host.querySelector('[data-getready]') !== null, 'Prepare this route');
    expect(host.querySelector('[data-added]')).toBeNull();
    expect(step('getready').textContent).toContain(W.appAheadNeedTitle);
    // Folded under another open step too.
    await click(buttonIn(step('bags'), W.appTripStepBags));
    expect(openSteps()).toEqual(['bags']);
    expect(step('getready').textContent).toContain(W.appAheadNeedTitle);
    await click(buttonIn(step('getready'), W.appTripGetReadyTitle));
    await until(() => step('getready').querySelector('[data-getready]') !== null, 'the step again');
    await click(buttonIn(step('getready'), W.appTripGetReadyButton));
    await until(() => text().includes('12 places'), 'the result');
    await until(() => !step('getready').textContent!.includes(W.appAheadNeedTitle), 'the note to go');
    await show(svc);
    expect(step('getready').textContent).not.toContain(W.appAheadNeedTitle);
  });

  test('[TRIP-NEED-STEP] with no route the step stays one grey line of what it will do', async () => {
    await show();
    expect(step('getready').textContent).toContain(W.appTripGetReadyLater);
    expect(step('getready').textContent).not.toContain(W.appAheadNeedTitle);
  });

  test('[TRIP-GO-LINK] Open En route shows on Go as soon as Prepare this route is done, in the same visit, with Get ready\'s result still open', async () => {
    expect(W.appTripOpenAhead).toBe('Open En route');
    await withRoute(services(preparing()));
    expect(goLink()).toBeNull();
    await click(buttonIn(step('getready'), W.appTripGetReadyButton));
    await until(() => text().includes('12 places'), 'the result');
    expect(openSteps()).toEqual(['getready']);
    await until(() => goLink() !== null, 'Open En route');
    expect(goLink()!.getAttribute('href')).toBe('#/ahead');
    expect(goLink()!.classList.contains('btn')).toBe(true);
    // Only one, also once Go is opened.
    await click(buttonIn(step('go'), W.appTripStepGo));
    expect([...step('go').querySelectorAll('a')].filter((a) => a.textContent === W.appTripOpenAhead)).toHaveLength(1);
  });
});

describe('What the review of PR 82 found', () => {
  test('[TRIP-NEED-STEP] after a Prepare this route that saved places but not the weather, Trip and En route agree that it is no longer needed first', async () => {
    const { browserAhead } = await import('../../../src/ui/shell-actions.ts');
    const steps = (): StepReport[] => stepNames.map((s) => ({ step: s, ok: s !== 'weather', note: s === 'weather' ? W.appPrepNoConnection : null }));
    const partial: Partial<TripServices> = {
      prepare: async () => {
        const trip = (await readTrip())!;
        const db = await openDb();
        for (let i = 0; i < 3; i++) await db.put('places', { id: `node/${i}`, kind: 'water' });
        await savePrepared(trip.route.id, { at: NOW, steps: steps(), build: { id: 'b', builtAt: '2026-10-28', countries: {} }, forecastFetchedAt: null, baselineYears: null });
        return steps();
      },
    };
    const enRoute = async (): Promise<boolean> => {
      const shell = browserAhead({ now: () => NOW, geolocation: () => undefined, online: () => false, fetch: () => Promise.reject(new Error('no network')), share: null, writeClipboard: null });
      const stop = shell.start();
      await until(() => shell.view.value.kind === 'trip', 'En route');
      const v = shell.view.value;
      stop();
      return v.kind === 'trip' && v.beforeReady;
    };
    const tripSays = (): boolean => step('getready').textContent!.includes(W.appAheadNeedTitle);
    await withRoute(services(partial));
    expect([tripSays(), await enRoute()]).toEqual([true, true]);
    await click(buttonIn(step('getready'), W.appTripGetReadyButton));
    await until(() => text().includes(W.appTripMissingHeading), 'what was not saved');
    await until(() => !tripSays(), 'Trip to follow');
    expect([tripSays(), await enRoute()]).toEqual([false, false]);
    // The step is not done: what is missing is named, with Try again.
    expect(step('getready').dataset.state).not.toBe('done');
    expect(buttonIn(step('getready'), W.appTripRetryButton)).toBeDefined();
  });
});
