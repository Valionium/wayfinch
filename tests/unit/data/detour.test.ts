import { expect, test, vi } from 'vitest';
import { detour } from '../../../src/data/detour.ts';

const start = { lat: 49, lon: 8 };
const shop = { lat: 49.001, lon: 8.002, name: 'Private label' };
const waypoints = [start, shop, start].map((p) => ({ location: [p.lon, p.lat] }));
const legs = [{ distance: 620, duration: 180 }, { distance: 1070, duration: 240 }];
const result = { code: 'Ok', routes: [{ legs }], waypoints };

test('[TRIP-DETOUR] one bicycle query from the route to a stop and back uses both legs and sends no names', async () => {
  const fetchIt = vi.fn<typeof fetch>().mockResolvedValue(Response.json(result));
  expect(await detour(start, shop, fetchIt)).toEqual({ outM: 620, backM: 1070, minutes: 7 });
  expect(fetchIt).toHaveBeenCalledTimes(1);
  const [url, init] = fetchIt.mock.calls[0]!;
  expect(url).toContain('https://routing.openstreetmap.de/routed-bike/route/v1/driving/8,49;8.002,49.001;8,49?');
  expect(url).not.toContain('Private');
  expect(init).toMatchObject({ credentials: 'omit', referrerPolicy: 'no-referrer' });
});

test('[TRIP-DETOUR] no invented round trip when offline, missing a leg or routed to the wrong side of a river', async () => {
  for (const bad of [null, { ...result, code: 'NoRoute' }, { ...result, routes: [{ legs: legs.slice(0, 1) }] },
    { ...result, waypoints: [waypoints[0], waypoints[0], waypoints[0]] },
    { ...result, routes: [{ legs: [legs[0], { distance: -20, duration: 0 }] }] }]) {
    expect(await detour(start, shop, async () => Response.json(bad))).toBeNull();
  }
  expect(await detour(start, shop, async () => { throw new Error('offline'); })).toBeNull();
});
