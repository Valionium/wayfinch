import { expect, test } from 'vitest';
import { parseGpx } from '../../../../src/core/route/gpx.ts';
import { navigationStops, navigatorGpx, routePart } from '../../../../src/core/route/navigator.ts';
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
