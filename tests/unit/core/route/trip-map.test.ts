import { expect, test } from 'vitest';
import { ascentBands, atKm, mapSection, markerGroups, nearestKm, sectionStops, trackParts } from '../../../../src/core/route/trip-map.ts';
import { flatRoute, pointAtKm } from '../../../fixtures/build.ts';
import { placeAt } from '../../../fixtures/places.ts';

const route = { ...flatRoute(80, { stageEnds: [30, 80] }), gpxStops: [{ name: 'Water?', ...pointAtKm(60) }] };
const places = [
  placeAt('water', 49, 8, { id: 'a' }), placeAt('water', 49, 8, { id: 'b', waterClass: 'D' }),
  placeAt('cafe', 49, 8, { id: 'c' }), placeAt('shop', 49, 8, { id: 'd', tags: { access: 'private' } }),
];
const matches = [['a', 70], ['b', 55], ['a', 16], ['c', 40], ['a', 40], ['d', 65]].map(([placeId, km]) =>
  ({ placeId: String(placeId), km: Number(km), offRouteM: 25 }));

test('[TRIP-MAP] [FB-PAGE] keep each map reference even at the same kilometre and leave private GPX stops out', () => {
  const { stops } = sectionStops({ route }, 30, 80, { places, matches, savedKm: [] });
  expect(stops.filter(s => s.kind === 'water').map(s => s.placeId)).toEqual(['a', 'a']);
  expect(stops.find(s => s.kind === 'food')?.placeId).toBe('c');
  expect(stops.find(s => s.kind === 'gpx')).not.toHaveProperty('placeId');
});

test('[TRIP-MAP] a saved day counts each pass and both edges, keeping GPX labels and uncertain water out of supply gaps', () => {
  const { stops, gaps } = sectionStops({ route }, 30, 80, { places, matches, savedKm: [{ fromKm: 30, toKm: 80 }] });
  expect(stops.map((s) => Math.round(s.km))).toEqual([40, 40, 60, 70]);
  expect(stops[2]).toMatchObject({ kind: 'gpx', name: 'Water?' });
  expect(gaps).toEqual({ water: { from: 40, to: 70 }, food: { from: 40, to: 80 } });
});

test('[TRIP-MAP] missing data leaves the gaps unknown even with visible stops, a fully saved empty section spans the day', () => {
  const partial = sectionStops({ route }, 0, 80, { places, matches, savedKm: [{ fromKm: 0, toKm: 35 }, { fromKm: 36, toKm: 80 }] });
  expect(partial.gaps).toBeNull();
  expect(partial.stops).toHaveLength(5);
  expect(sectionStops({ route }, 0, 80).stops).toHaveLength(1);
  expect(sectionStops({ route }, 0, 80, { places: [], matches: [], savedKm: [{ fromKm: 0, toKm: 80 }] }).gaps?.water)
    .toEqual({ from: 0, to: 80 });
});

test('[TRIP-MAP] colour only the visible part of each measured climb, even when it crosses a stage boundary', () => {
  const climbs = [[0, 7, 4], [11, 14, 6], [15, 20, 10], [21, 28, 4]].map(([startKm, topKm, avgGradePct]) =>
    ({ startKm: startKm!, topKm: topKm!, gainM: 320, avgGradePct: avgGradePct!, steepest500mPct: 12 }));
  const route = { ...flatRoute(30), climbs };
  const section = mapSection(route, 3.2, 17.5);
  const bands = ascentBands(section, 3.2);
  expect(bands.map(b => [b.start, b.end, b.grade])).toEqual([[0, 3.8, 4], [7.8, 10.8, 6], [11.8, 14.3, 10]]);
  for (const b of bands) {
    expect(b.points[0]?.km).toBe(b.start);
    expect(b.points.at(-1)?.km).toBe(b.end);
    expect(b.points.every((p, i) => !i || p.km > b.points[i - 1]!.km)).toBe(true);
  }
  expect(route.climbs[0]!.startKm).toBe(0);
  expect(ascentBands({ ...section, climbs: [] }, 3.2)).toEqual([]);
});

test('[TRIP-MAP] distance, tap and profile share exact interpolated day edges and never invent missing heights', () => {
  const points = [0, 10, 20].map((km) => ({ ...pointAtKm(km), km, ele: km * 10 }));
  const r = { ...flatRoute(20), points };
  const day = mapSection(r, 4, 17);
  expect(day.points.map((p) => [p.km, p.ele])).toEqual([[0, 40], [6, 100], [13, 170]]);
  expect(nearestKm(day, pointAtKm(8))).toBeCloseTo(4);
  expect(atKm(day, 5).ele).toBe(90);
  expect(atKm({ ...r, points: [points[0]!, { ...points[1]!, ele: null }] }, 5).ele).toBeNull();
  expect(r.points[0]?.km).toBe(0);
});

test('[TRIP-MAP] never connect different GPX tracks across a break, even if a stage changes exactly there', () => {
  const points = [0, 10, 70, 80].map((n, i) => ({ ...pointAtKm(n), km: [0, 10, 10, 20][i]!, ele: 100 }));
  const r = { ...flatRoute(20), points };
  expect(trackParts(r)).toEqual([points.slice(0, 2), points.slice(2)]);
  expect(mapSection(r, 10, 20).points[0]?.lat).toBe(points[2]!.lat);
  expect(mapSection(r, 0, 10).points.at(-1)?.lat).toBe(points[1]!.lat);
  expect(sectionStops({ route: r }, 0, 20, { places: [], matches: [], savedKm: [{ fromKm: 0, toKm: 20 }] }).gaps).toBeNull();
});

test('[TRIP-MAP] distinct stop and town names stay separate from the food and water counts', () => {
  const local = [placeAt('settlement', 49, 8, { id: 'town', name: 'Kirchheim' }), placeAt('lodging', 49, 8, { id: 'hotel' })];
  const plan = { route, stops: { routeId: route.id, basis: [30], days: [
    { placeId: 'hotel', by: 'rider' as const, name: 'Alte Post', town: null, km: 30, closed: true as const },
  ] } };
  const saved = { places: local, matches: local.map((p) => ({ placeId: p.id, km: 30, offRouteM: 120 })), savedKm: [{ fromKm: 0, toKm: 30 }] };
  const map = sectionStops(plan, 0, 30, saved);
  expect(map.stops).toMatchObject([{ kind: 'night', name: 'Alte Post', closed: true, km: 30 }]);
  expect(map.towns).toEqual([{ name: 'Kirchheim', lat: 49, lon: 8 }]);
  expect(map.gaps?.food).toEqual({ from: 0, to: 30 });
});

test('[TRIP-MAP] busy overviews group nearby markers by screen distance without losing stops or changing the route list', () => {
  const many = Array.from({ length: 680 }, (_, i) => ({ x: 40 + i % 4, y: 30 + i * 0.35 }));
  const overview = markerGroups(many, 320, 320);
  expect(overview.length).toBeLessThan(9);
  expect(overview.flat().sort((a, b) => a - b)).toEqual(many.map((_, i) => i));
  const zoomed = markerGroups([{ x: 20, y: 20 }, { x: 110, y: 40 }, { x: 114, y: 43 }, { x: 800, y: 90 }], 320, 320);
  expect(zoomed).toEqual([[0], [1, 2]]);
  expect(many).toHaveLength(680);
});
