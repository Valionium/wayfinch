import { expect, test } from 'vitest';
import { parseGpx } from '../../../../src/core/route/gpx.ts';
import { navigationStops, navigatorGpx, routePart } from '../../../../src/core/route/navigator.ts';
import { assembleRoute } from '../../../../src/core/route/profile.ts';
import { pointAtKm } from '../../../fixtures/build.ts';
import { exactRoute, parseXml } from '../../../fixtures/route.ts';

const route = exactRoute([[0, 0], [1, 10], [3, 30], [5, null]], 'A & B <test>');
const bakery = { km: 2, lat: 49.02, lon: 8.001, name: 'Café <L> & B "🍪"' };
const tap = { km: 0.3, lat: 49.003, lon: 8.0015, name: 'Wasser' };

test('[TRIP-NAV] a day gets its own stops including the critical location once, without an unassigned point', () => {
  const stages = [0, 2].map((startKm, i) => ({ day: i + 1, startKm, endKm: i ? 5 : 2, ascentM: null, ridingHours: 1 }));
  const gpxStops = [{ ...pointAtKm(1, 200), name: 'Water' }, { ...pointAtKm(3, 100), name: 'Cake' },
    { ...pointAtKm(1, 3000), name: 'Not assigned' }];
  const at = { ...pointAtKm(2, 200), name: 'Lunch', km: 2, closes: '12:00', word: 'shop' };
  const find = (day: number) => navigationStops({ ...route, stages, gpxStops }, [
    { km: 2, kind: 'food', opens: 'food', label: at.name, spot: at },
    { km: 3, kind: 'food', opens: 'food', label: null },
  ], { day: 2, kind: 'food', partial: false, at }, day, (s) => s);
  expect(find(0).map((s) => s.name)).toEqual(['Water', 'Lunch', 'Cake', 'Not assigned']);
  expect(find(1).map((s) => s.name)).toEqual(['Water']);
  expect(find(2).map((s) => s.name)).toEqual(['Lunch', 'Cake']);
  expect(find(2)[0]).toMatchObject({ lat: at.lat, lon: at.lon, source: 'Tour check' });
});

test('[TRIP-NAV] a GPX reimports the original line and only selected real spots in route order', () => {
  const snapshot = structuredClone(route);
  const text = navigatorGpx(route.name, route.points, [bakery, tap]);
  const result = parseGpx(text, parseXml);
  expect(result.name).toBe(route.name);
  expect(result.stops).toEqual([tap, bakery].map(({ lat, lon, name }) => ({ lat, lon, name })));
  expect(result.points.map((p) => [p.lat, p.lon, p.ele])).toEqual(route.points.map((p) => [p.lat, p.lon, p.ele]));
  expect(text).toContain('http://www.topografix.com/GPX/1/1');
  expect(text).not.toContain('<time>');
  expect(route).toEqual(snapshot);
});

test('[TRIP-NAV] GPX sections meeting at the same rounded coordinate survive a round trip', () => {
  const raw = [0, 0.1, 0.10000003, 0.2].map((lon, i) => ({
    lat: 49, lon, ele: i < 2 ? 100 : 900, ...(i === 2 ? { break: true as const } : {}),
  }));
  const out = assembleRoute(raw, 'Two recordings', 'gpx');
  const parsed = parseGpx(navigatorGpx(out.name, out.points, []), parseXml);
  expect(parsed.segments).toBe(2);
  expect(parsed.points.map((p) => Boolean(p.break))).toEqual([false, false, true, false]);
  const back = assembleRoute(parsed.points, parsed.name, 'gpx');
  expect(back.ascentM).toBe(0);
  expect(back.points).toEqual(out.points);
  const stop = out.points[1]!.km;
  expect(routePart(back, 0, stop).map((p) => p.ele)).toEqual([100, 100]);
  expect(routePart(back, stop, back.lengthKm).map((p) => p.ele)).toEqual([900, 900]);
});

test('[TRIP-NAV] neighbouring stages share a boundary between track points and never leak a previous stage', () => {
  const a = routePart(route, 0, 2);
  const b = routePart(route, 2, 5);
  expect(a).toHaveLength(3);
  expect(b).toHaveLength(3);
  expect(a.at(-1)).toEqual(b[0]);
  expect(a[0]).toEqual(route.points[0]);
  expect(b[1]).toEqual(route.points[2]);
  expect(routePart(route, 1, 3)).toEqual(route.points.slice(1, 3));
  expect(parseGpx(navigatorGpx('Test', b, [{ ...bakery, name: 'X\u0001<evil>' }]), parseXml).stops[0]?.name).toBe('X<evil>');
});

const split = assembleRoute([0, 0.01, 0.01, 0.5, 0.51].map((lon, i) => ({
  lat: 0, lon, ele: i < 3 ? 100 : 600, ...(i === 3 ? { break: true as const } : {}),
})), 'Two tracks', 'gpx');

test('[TRIP-NAV] GPX 1.1 export preserves a real gap and keeps repeated points together', () => {
  const file = navigatorGpx(split.name, split.points, []);
  const parsed = parseGpx(file, parseXml);
  expect(parsed.segments).toBe(2);
  expect(parsed.points.map((p) => Boolean(p.break))).toEqual([false, false, false, true, false]);
  const back = assembleRoute(parsed.points, parsed.name, 'gpx');
  expect(back.lengthKm).toBe(split.lengthKm);
  expect(back.ascentM).toBe(0);
  expect(parseXml(file).children[0]!.namespaceURI).toBe('http://www.topografix.com/GPX/1/1');
});

test('[TRIP-NAV] a day starting on the other side of a gap never includes the preceding track', () => {
  const cut = split.points[3]!.km;
  expect(routePart(split, 0, cut).at(-1)).toEqual(split.points[1]);
  expect(routePart(split, cut, split.lengthKm)).toEqual(split.points.slice(3));
});

test('[TRIP-NAV] a day retains repeated coordinates with distinct heights at both ends', () => {
  const day = assembleRoute([100, 120, 130, 140].map((ele, i) => ({
    lat: i < 2 ? 49 : 49.1, lon: 8, ele,
  })), 'Repeated readings', 'gpx');
  const part = routePart(day, 0, day.lengthKm);
  expect(part).toEqual(day.points);
  const back = parseGpx(navigatorGpx(day.name, part, []), parseXml);
  expect(back.segments).toBe(1);
  expect(assembleRoute(back.points, day.name, 'gpx').ascentM).toBe(40);
});
