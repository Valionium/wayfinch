import { beforeEach, expect, test } from 'vitest';
import { freshStore } from '../store/helpers.ts';
import { fixtureBuild, fixtureTrip, PackServer } from './pack-server.ts';
import { previewPlaces } from '../../../src/data/packs/download.ts';
import { journeyPreview } from '../../../src/core/finch/journey.ts';
import { readBudget } from '../../../src/store/trip-budget.ts';
import { readTrip, saveTrip } from '../../../src/store/trip.ts';
import { readPackRun } from '../../../src/store/packs.ts';
import { DEFAULT_SETTINGS } from '../../../src/store/rules.ts';
import { acceptRoute } from '../../../src/ui/trip/route-edits.ts';

beforeEach(freshStore);
const source = 'heidelberg-strasbourg';
const now = () => new Date('2027-01-02T09:00:00Z');
const ride = { towns: ['Heidelberg', 'Strasbourg'] as [string, string], date: '2027-08-03', back: 'rail', plan: { days: 3 } };

test('[FINCH-PLAN] verified place lookup and full preview leave no active route or pack until approved', async () => {
  const { route } = await fixtureTrip(source);
  const server = new PackServer(fixtureBuild(source));
  const places = await previewPlaces(route, server.fetch, () => true);
  expect(places.length).toBeGreaterThan(0);
  expect(new Set(places.map(p => p.id)).size).toBe(places.length);
  expect(server.requests.every(url => url.includes('/packs/') && !url.includes('?'))).toBe(true);
  const draft = journeyPreview(route, DEFAULT_SETTINGS, { ...ride, ...ride.plan }, places);
  expect(draft.days.some(d => d.water || d.shop)).toBe(true);
  draft.budget.plan.travel = 1050;
  expect(await readTrip()).toBeNull();
  expect(await readPackRun()).toBeNull();
  await acceptRoute({ route, hadHeights: true, draft, ride }, null, now);
  const trip = (await readTrip())!;
  expect(trip.route.stages).toEqual(draft.trip.route.stages);
  expect(trip.departureDate).toBe(ride.date);
  expect(trip.journey?.id).not.toBe('preview');
  expect(trip.journey?.days?.at(-1)?.returnBy).toBe('train');
  expect(await readBudget(trip)).toEqual(draft.budget);
  expect((await readBudget(trip)).plan.travel).toBe(1050);
  expect(await readPackRun()).toBeNull();
});

test('[FINCH-PLAN] a broken pack or a stale preview can never overwrite the existing trip', async () => {
  const { route } = await fixtureTrip(source);
  const server = new PackServer(fixtureBuild(source));
  const fetchBroken: typeof fetch = (url, opts) => String(url).includes('/t/') ?
    Promise.resolve(new Response('bad tile')) : server.fetch(url, opts);
  await expect(previewPlaces(route, fetchBroken, () => true)).rejects.toThrow();
  const draft = journeyPreview(route, DEFAULT_SETTINGS, { ...ride, ...ride.plan }, []);
  const other = await fixtureTrip('heidelberg-strasbourg');
  await readTrip();
  await saveTrip(other);
  const original = await readTrip();
  await expect(acceptRoute({ route, hadHeights: true, draft, ride }, null, now)).rejects.toThrow();
  expect(await readTrip()).toEqual(original);
  expect((await readBudget(original!)).plan.food).toBeNull();
});

test('[FINCH-PLAN] only a confirmed replacement at the current pace saves a long trip and its budget', async () => {
  const first = await fixtureTrip(source);
  await readTrip();
  await saveTrip(first);
  const original = (await readTrip())!;
  const id = 'multi-day-800';
  const { route } = await fixtureTrip(id);
  const request = { ...ride, days: 14, cheap: true, arrive: true };
  const places = await previewPlaces(route, new PackServer(fixtureBuild(id)).fetch, () => true);
  const preferences = { ...original, pace: original.pace ?? DEFAULT_SETTINGS.pace };
  const stale = journeyPreview(route, { ...preferences, flatKph: first.flatKph - 1 }, request, places);
  await expect(acceptRoute({ route, hadHeights: true, draft: stale, ride }, original.route, now)).rejects.toThrow();
  expect(await readTrip()).toEqual(original);
  const draft = journeyPreview(route, preferences, request, places);
  expect(draft.days).toHaveLength(14);
  expect(draft.days.at(-1)?.date).toBe('2027-08-16');
  expect(draft.days.at(-1)?.stage.endKm).toBeCloseTo(route.lengthKm);
  expect(draft.days.every(d => d.stage.endKm > d.stage.startKm)).toBe(true);
  expect(draft.days.some(d => d.beds.length)).toBe(true);
  expect(draft.days.filter(d => d.beds.length).every(d => d.beds[0]!.km === d.stage.endKm)).toBe(true);
  await expect(acceptRoute({ route, hadHeights: true, draft, ride }, original.route, now)).resolves.toMatchObject({ kind: 'replaced' });
  const stored = (await readTrip())!;
  expect(stored.journey?.days).toEqual(draft.trip.journey?.days);
  expect(stored.route.stages).toEqual(draft.trip.route.stages);
  expect(await readBudget(stored)).toEqual(draft.budget);
});
