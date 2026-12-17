import { expect, test } from 'vitest';
import { parseGpx } from '../../../../src/core/route/gpx.ts';
import { stopsInOrder } from '../../../../src/core/route/stop-order.ts';
import { assembleRoute } from '../../../../src/core/route/profile.ts';
import { routeFromGpx } from '../../../../src/ui/trip/read-gpx.ts';
import { routeProblem } from '../../../../src/store/rules.ts';
import { parseXml } from '../../../fixtures/route.ts';

const line = '<trk><trkseg><trkpt lat="49" lon="8"/><trkpt lat="49.1" lon="8"/></trkseg></trk>';
const file = (extra: string) => `<gpx xmlns="http://www.topografix.com/GPX/1/1">${extra}${line}</gpx>`;

test('[TRIP-GPX-STOPS] original stops survive without changing the track, heights or route identity', async () => {
  const clean = await routeFromGpx(file(''), 'ride.gpx', parseXml);
  const wpt = '<wpt lat="49.05" lon="8.002"><name>  Bakery &amp; Café  </name><type>Food</type></wpt>';
  const { route } = await routeFromGpx(file(wpt + wpt + '<wpt lat="49.1" lon="8"/>'), 'ride.gpx', parseXml);
  expect(route.gpxStops).toEqual([{ lat: 49.05, lon: 8.002, name: 'Bakery & Café' }, { lat: 49.1, lon: 8, name: '' }]);
  expect({ ...route, gpxStops: undefined }).toEqual(clean.route);
  expect(routeProblem(route)).toBeNull();
  for (const bad of [false, [null], [{ lat: 49, lon: 181, name: 'Invalid' }], [{ lat: 0, lon: 0, name: {} }]]) {
    expect(routeProblem({ ...route, gpxStops: bad })).not.toBeNull();
  }
});

test('[TRIP-GPX-STOPS] only top-level GPX waypoints, including prefixed ones, never extensions or route vertices', () => {
  const g = parseGpx(`<g:gpx xmlns:g="urn:gpx" xmlns:x="urn:custom">
    <g:wpt lat="0" lon="0"><g:name>&lt;Stop&gt;</g:name></g:wpt>
    <g:wpt lat="91" lon="0"/><g:wpt lat="" lon="8"/>
    <x:wpt lat="1" lon="2"/><g:extensions><g:wpt lat="1" lon="2"/></g:extensions>
    <g:rte><g:rtept lat="0" lon="0"><g:name>A</g:name></g:rtept><g:rtept lat="1" lon="0"/></g:rte>
  </g:gpx>`, parseXml);
  expect(g.stops).toEqual([{ name: '<Stop>', lat: 0, lon: 0 }]);
  expect(g.skippedStops).toBe(2);
  expect(g.points).toHaveLength(2);
});

test('[TRIP-GPX-STOPS] a loop has two passes but one stop, a gap is never a shortcut, and remote stops remain visible', () => {
  const route = assembleRoute([0, 0.1, 0, 0.4, 0.5].map((lon, i) => ({ lat: 0, lon, ele: null, ...(i === 3 ? { break: true as const } : {}) })), '', 'gpx');
  route.gpxStops = [
    { lat: 0, lon: 0.2, name: 'Gap' }, { lat: 0.002, lon: 0.08, name: 'Bakery' },
    { lat: 0, lon: 0.01, name: 'Tap' }, { lat: 2, lon: 8, name: 'Far' },
  ];
  const stops = stopsInOrder(route, 0);
  expect(stops.map((s) => s.stop.name)).toEqual(['Tap', 'Bakery', 'Gap', 'Far']);
  expect(stops[1]!.passes).toHaveLength(2);
  expect(stops[1]!.pass!.offKm).toBeCloseTo(0.222, 2);
  expect(stops[2]!.pass).toBeUndefined();
  expect(stops[3]!.pass).toBeUndefined();
  const back = stopsInOrder(route, 12);
  expect(back[0]!.stop.name).toBe('Bakery');
  expect(back[0]!.pass!.km).toBeGreaterThan(12);
});

test('[TRIP-GPX-STOPS] a distant approach before the actual stop is not a second visit', () => {
  // Near Speyer the track enters the 1 km search radius, leaves it, then comes right up to the café.
  const route = assembleRoute([0.02, 0.008, 0.012, 0].map((lon) => ({ lat: 0, lon, ele: null })), '', 'gpx');
  route.gpxStops = [{ lat: 0, lon: 0, name: 'Café' }];
  const [visit] = stopsInOrder(route, 0);
  expect(visit!.passes).toHaveLength(1);
  expect(visit!.pass!.km).toBeCloseTo(route.lengthKm);
  expect(visit!.pass!.offKm).toBeCloseTo(0);
});
