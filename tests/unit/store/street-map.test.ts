import { beforeEach, expect, test } from 'vitest';
import { freshStore, trip, route } from './helpers.ts';
import { readTrip, saveTrip, replaceRoute } from '../../../src/store/trip.ts';
import { streetStore } from '../../../src/store/street-map.ts';
import { streetPlan } from '../../../src/core/route/street-map.ts';

beforeEach(freshStore);

test('[TRIP-MAP] each day keeps its own verified tiles, deletion beats an in-flight write and replacing the route clears the rest', async () => {
  const t = trip();
  await readTrip();
  await saveTrip(t);
  const a = streetStore(t.route, 1), b = streetStore(t.route, 2);
  const plan = streetPlan({ date: '2026-12-31', tiles: { x: [1, 'f'.repeat(64)] } }, ['x'])!;
  const bytes = new Uint8Array([42]);
  await a.start(plan);
  await b.start(plan);
  await b.save(plan, 'x', bytes);
  await a.remove();
  await expect(a.save(plan, 'x', bytes)).rejects.toThrow();
  expect(await a.read()).toBeUndefined();
  expect((await b.read())?.tiles.x).toEqual(bytes);
  await readTrip();
  await replaceRoute(route({}, 108));
  expect(await b.read()).toBeUndefined();
  await expect(b.start(plan)).rejects.toThrow();
});
