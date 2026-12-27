import { beforeEach, expect, test } from 'vitest';
import { buildRoute } from '../../../src/core/route/profile.ts';
import { planStages } from '../../../src/core/route/stages.ts';
import type { Trip } from '../../../src/core/types.ts';
import { sameTripPlan } from '../../../src/data/replan.ts';
import { NewerDataError } from '../../../src/store/changed.ts';
import { exportAll, importAll } from '../../../src/store/export.ts';
import { writeDay } from '../../../src/store/journal.ts';
import { proposalText, readProposal } from '../../../src/store/proposal.ts';
import { DEFAULT_SETTINGS } from '../../../src/store/rules.ts';
import { listSavedRoutes, prepareSavedRoutes, readSavedRoute } from '../../../src/store/saved-routes.ts';
import { readTrip, RouteGoneError, sameLine, saveTrip } from '../../../src/store/trip.ts';
import {
  listTours, openTour, readBattery, readFood, readGroup, saveBattery, saveFood, saveGroup,
  saveProposedTour, saveTour, SectionConflictError,
} from '../../../src/store/trip-library.ts';
import { inTurn } from '../../../src/store/turn.ts';
import { applyReplan, saveVariant } from '../../../src/store/variants.ts';
import { describeImport } from '../../../src/ui/you/services.ts';
import { freshStore, trip } from './helpers.ts';

beforeEach(freshStore);

async function journey(split: boolean, lon = 8, ele = 100) {
  const points = [49, 49.05, 50, 50.05].map((lat, i) => ({ lat, lon, ele, ...(split && i === 2 ? { break: true as const } : {}) }));
  const route = await buildRoute(points, split ? 'Split' : 'Continuous', 'gpx');
  route.stages = planStages(route, { flatKph: 25, pace: 'sporting', nights: 0 });
  return trip({ route });
}

async function upload(t: Trip) {
  const before = await readTrip();
  await saveTrip(t, await prepareSavedRoutes(before?.route, t.route, undefined, new Date(5000)));
}

async function touching(split: boolean) {
  const raw = [49, 49.05, 49.05, 49.1].map((lat, i) => ({
    lat, lon: 8, ele: i < 2 ? 100 : 900, ...(split && i === 2 ? { break: true as const } : {}),
  }));
  const route = await buildRoute(raw, 'Touching', 'gpx');
  route.stages = planStages(route, { flatKph: 25, pace: 'sporting', nights: 0 });
  return trip({ route });
}

test('[LOC-HASH] a break at repeated coordinates distinguishes trips without changing the route hash', async () => {
  const split = await touching(true), single = await touching(false);
  expect(split.route.hash).toBe(single.route.hash);
  expect(sameLine(split.route, single.route)).toBe(false);
  expect(split.route.stages[0]?.ascentM).toBe(0);
  await upload(split);
  await saveTour(split, 'Split', null);
  const file = await exportAll(true);
  freshStore();
  expect((await importAll(JSON.parse(JSON.stringify(file)))).ok).toBe(true);
  expect((await readTrip())?.route.points).toEqual(split.route.points);
  expect((await readSavedRoute((await listSavedRoutes())[0]!.id)).points).toEqual(split.route.points);
  await upload(single);
  await expect(saveTour(single, 'Second', null)).rejects.toBeInstanceOf(SectionConflictError);
});

test('[YOU-TRANSFER] reject an invalid marker before restoring either active or archived GPX data', async () => {
  await upload(await touching(true));
  const file = await exportAll(true);
  for (const [i, flag] of [[0, true], [1, true], [2, 'true']] as const) {
    for (const archive of [false, true]) {
      const bad = structuredClone(file);
      const points = archive ? bad.library!.tracks[0]!.points : bad.trip!.route.points;
      Object.assign(points[i]!, { break: flag });
      freshStore();
      expect((await importAll(bad)).ok).toBe(false);
      expect(await readTrip()).toBeNull();
    }
  }
});

async function sameLength(gap: number) {
  const points = [0, 0.1, 0, 0.1].map((lat, i) => ({ lat, lon: 8, ele: 100, ...(i === gap ? { break: true as const } : {}) }));
  const route = await buildRoute(points, 'Out and back', 'gpx');
  route.stages = planStages(route, { flatKph: 25, pace: 'sporting', nights: 0 });
  return trip({ route });
}

test.each([true, false])('[TRIP-LIBRARY] retain the first GPX and a separately exportable active trip (first split %s)', async (split) => {
  const first = await journey(split), next = await journey(!split);
  expect(first.route.hash).toBe(next.route.hash);
  await upload(first);
  await upload(next);
  await expect(saveTour(next, 'Second', null)).rejects.toBeInstanceOf(SectionConflictError);
  expect(await listTours()).toEqual([]);
  const file = await exportAll(true);
  freshStore();
  expect((await importAll(file)).ok).toBe(true);
  expect((await readTrip())?.route.points).toEqual(next.route.points);
  expect((await readSavedRoute((await listSavedRoutes())[0]!.id)).points).toEqual(first.route.points);
  expect((await exportAll(true)).library).toEqual(file.library);
});

test('[TRIP-LIBRARY] waypoints never overwrite a GPX with different sections, but still update a matching line', async () => {
  const first = await journey(false), split = await journey(true), higher = await journey(false, 8, 200);
  await upload(first);
  await saveTour(first, 'First', null);
  const id = (await listSavedRoutes())[0]!.id;
  split.route.gpxStops = [{ name: 'Bench', lat: 49, lon: 8 }];
  await upload(split);
  expect((await readSavedRoute(id)).points).toEqual(first.route.points);
  expect((await exportAll(true)).library?.tracks).toHaveLength(1);
  higher.route.gpxStops = split.route.gpxStops;
  await upload(higher);
  expect(await readSavedRoute(id)).toMatchObject({ points: higher.route.points, gpxStops: higher.route.gpxStops });
  expect((await exportAll(true)).library?.tracks).toHaveLength(2);
});

test('[TRIP-PROPOSAL] receiving a proposal cannot make the saved GPX impossible to export', async () => {
  await upload(await journey(false));
  await expect(saveProposedTour(await journey(true), '')).rejects.toBeInstanceOf(SectionConflictError);
  expect(await listTours()).toEqual([]);
  expect((await exportAll(true)).library?.routes).toHaveLength(1);
});

test('[TRIP-PROPOSAL] a GPX uploaded after a conflicting proposal remains active without replacing the archived track', async () => {
  const split = await journey(true);
  await saveProposedTour(await journey(false), '');
  await upload(split);
  expect((await readTrip())?.route.points).toEqual(split.route.points);
  expect(await listSavedRoutes()).toEqual([]);
  expect((await exportAll(true)).library?.tours).toHaveLength(1);
});

test('[TRIP-LIBRARY] opening another trip stops if the outgoing plan would conflict with a saved GPX', async () => {
  const split = await journey(true);
  await upload(await journey(false));
  await upload(split);
  await saveProposedTour(await journey(true, 9), '');
  const [other] = await listTours();
  await expect(openTour(other!, split, null, null)).rejects.toBeInstanceOf(SectionConflictError);
  expect(await listTours()).toEqual([other]);
  expect((await readTrip())?.route.points).toEqual(split.route.points);
  expect((await exportAll(true)).library?.tracks).toHaveLength(2);
});

test('[TRIP-LIBRARY] hashing the outgoing journey does not let a later Trip action overtake the switch', async () => {
  const first = await journey(false), next = await journey(false, 9);
  await upload(first);
  await saveProposedTour(next, '');
  const [other] = await listTours();
  const switching = openTour(other!, first, null, null);
  const following = inTurn(() => readTrip());
  await switching;
  expect((await following)?.route.hash).toBe(next.route.hash);
});

test.each(['tour', 'route', 'both'])('[YOU-TRANSFER] preview and import preserve local sections on conflict with %s', async (kind) => {
  const first = await journey(false), split = await journey(true);
  if (kind !== 'tour') await upload(first);
  if (kind !== 'route') await saveProposedTour(first, '');
  await saveProposedTour(await journey(false, 9), 'Independent');
  const file = await exportAll(true);
  freshStore();
  if (kind === 'route') await saveProposedTour(split, '');
  else await upload(split);
  const kept = kind === 'both' ? 2 : 1;
  expect(await describeImport(JSON.stringify(file))).toMatchObject({
    ok: true, library: { changes: expect.stringContaining(`1 new · ${kept} already here`) },
  });
  expect(await importAll(file, true)).toMatchObject({ ok: true, library: { added: 1, kept } });
  const saved = (await exportAll(true)).library!;
  expect(saved.tracks).toHaveLength(2);
  expect(saved.tracks.find((t) => t.hash === split.route.hash)?.points).toEqual(split.route.points);
  expect(saved.tours.some((t) => t.proposalNote === 'Independent')).toBe(true);
});

test('[YOU-TRANSFER] a full restore keeps the local GPX and restores the active trip independently', async () => {
  const first = await journey(false), split = await journey(true);
  await upload(first);
  await saveTour(first, 'Continuous', null);
  const file = await exportAll(true);
  freshStore();
  await upload(split);
  expect(await importAll(file)).toMatchObject({ ok: true, library: { added: 0, kept: 2 } });
  const restored = await exportAll(true);
  expect(restored.trip?.route.points).toEqual(first.route.points);
  expect(restored.library?.tracks[0]?.points).toEqual(split.route.points);
  expect(restored.library?.tours).toEqual([]);
});

test('[YOU-TRANSFER] two conflicting tour tracks still refuse the whole merge', async () => {
  await saveProposedTour(await journey(false), '');
  const file = await exportAll(true);
  freshStore();
  await saveProposedTour(await journey(true), '');
  const before = await exportAll(true);
  expect((await describeImport(JSON.stringify(file))).ok).toBe(false);
  expect((await importAll(file, true)).ok).toBe(false);
  expect((await exportAll(true)).library).toEqual(before.library);
});

test('[TRIP-LIBRARY] a stale save cannot name a different active track with an identical plan', async () => {
  const first = await sameLength(1), next = await sameLength(2);
  await saveTrip(first);
  await saveTrip(next);
  await expect(saveTour(first, 'First', null)).rejects.toBeInstanceOf(NewerDataError);
  expect(await listTours()).toEqual([]);
});

const battery = { wh: 500, start: 80, spare: 0, reserve: 15, rate: 6, mode: 1,
  mass: 100, bags: 5, temp: 20, watts: 100, stops: [{ km: 8, min: 30 }] };
const meals = { people: 1, interval: 120, diet: 'plant' as const, dinner: 'cook' as const, fuel: 20,
  own: 450, out: 1400, shops: [10], checked: ['0/bars/1'] };
const group = { riders: [{ name: 'Jo', bike: 'Gravel', speed: 20, grams: 3000, ml: 5000, paid: 1001 }],
  items: [{ name: 'Stove', grams: 500, ml: 900, by: 0, packed: true }], meet: 'Station' };

test('[TRIP-PROPOSAL] shared group trips retain a GPX section boundary at identical coordinates', async () => {
  const first = await touching(true);
  const offer = await readProposal(proposalText(first, 'Team', '', group), DEFAULT_SETTINGS);
  expect(offer.group).toEqual(group);
  expect(offer.trip.route.points).toEqual(first.route.points);
  expect(offer.trip.route.stages[0]?.ascentM).toBe(0);
});

test('[TRIP-REPLAN] identical stage totals do not let an old preview replace a different GPX split', async () => {
  const first = await sameLength(1), next = await sameLength(2);
  expect(sameTripPlan(first, next)).toBe(false);
  await saveTrip(next);
  await expect(applyReplan(first, first, null)).rejects.toBeInstanceOf(NewerDataError);
});

test('[TRIP-VARIANTS] only the matching line can supply a variant to the current trip', async () => {
  const first = await sameLength(1), next = await sameLength(2);
  await saveTrip(next);
  await expect(saveVariant(first, 'Old')).rejects.toBeInstanceOf(NewerDataError);
  expect((await saveVariant(next, 'Current')).name).toBe('Current');
});

test('[TRIP-JOURNAL] stale notes never follow a change of GPX sections', async () => {
  const first = await sameLength(1), next = await sameLength(2);
  await saveTrip(next);
  const day = { date: '2026-10-17', title: 'First trip', note: '', km: 5, up: 0, photos: [] };
  await expect(writeDay(first, null, day)).rejects.toBeInstanceOf(RouteGoneError);
});

test('[TRIP-LIBRARY] an editor opened before a GPX section change cannot attach details to the new trip', async () => {
  const first = await sameLength(1), next = await sameLength(2);
  expect(next.route.hash).toBe(first.route.hash);
  expect(next.route.stages).toEqual(first.route.stages);
  await saveTrip(first);
  await saveTrip(next);
  await expect(saveBattery(first, null, battery)).rejects.toBeInstanceOf(NewerDataError);
  await expect(saveFood(first, null, meals)).rejects.toBeInstanceOf(NewerDataError);
  await expect(saveGroup(first, null, group)).rejects.toBeInstanceOf(NewerDataError);
  expect(await readBattery(next)).toBeNull();
  expect(await readFood(next)).toBeNull();
  expect(await readGroup(next)).toBeNull();
});

test('[YOU-TRANSFER] private plans survive a segmented GPX transfer and stay linked only to the matching trip', async () => {
  const first = await sameLength(1), other = await sameLength(2);
  await upload(first);
  await saveTour(first, 'Out and back', null);
  await saveBattery(first, null, battery);
  await saveFood(first, null, meals);
  await saveGroup(first, null, group);
  const file = JSON.parse(JSON.stringify(await exportAll(true)));
  freshStore();
  expect((await importAll(file)).ok).toBe(true);
  const restored = (await readTrip())!;
  expect(restored.route.points).toEqual(first.route.points);
  expect(await readBattery(restored)).toEqual(battery);
  expect(await readFood(restored)).toEqual(meals);
  expect(await readGroup(restored)).toEqual(group);
  await expect(readGroup(other)).rejects.toBeInstanceOf(NewerDataError);
  await saveFood(restored, meals, { ...meals, checked: [] });
  expect((await listTours())[0]).toMatchObject({ battery, group, meals: { ...meals, checked: [] } });
});

test('[TRIP-PROPOSAL] an identical plan with another gap reports the track conflict instead of a duplicate', async () => {
  const first = await sameLength(1);
  await saveProposedTour(first, '');
  await expect(saveProposedTour(first, '')).rejects.toBeInstanceOf(NewerDataError);
  await expect(saveProposedTour(await sameLength(2), '')).rejects.toBeInstanceOf(SectionConflictError);
  expect(await listTours()).toHaveLength(1);
});

test('[YOU-TRANSFER] equal totals with a different gap never link the restored journal to another trip', async () => {
  const first = await sameLength(1), next = await sameLength(2);
  expect(next.route.lengthKm).toBe(first.route.lengthKm);
  expect(next.route.points).not.toEqual(first.route.points);
  await upload(first);
  await saveTour(first, 'First', null);
  await upload(next);
  const file = await exportAll(true);
  freshStore();
  expect((await importAll(file)).ok).toBe(true);
  const day = { date: '2026-10-17', title: 'Second trip', note: 'Fog', km: 5, up: 0, photos: [] };
  await writeDay(next, null, day);
  const restored = await exportAll(true);
  expect(restored.trip?.journal).toEqual([day]);
  expect(restored.library?.tours[0]?.journal).toBeUndefined();
});
