import { expect, test } from 'vitest';
import { routeFromGpx } from '../../../src/ui/trip/read-gpx.ts';
import { parseXml } from '../../fixtures/route.ts';

const point = '<trkpt lat="49" lon="8"/>';
const gpx = (n: number) => '<gpx><trk><trkseg>' + point.repeat(n)
  + '</trkseg><trkseg><trkpt lat="50" lon="8"/><trkpt lat="50.1" lon="8"/></trkseg></trk></gpx>';

test('[TRIP-GPX] progress follows the real GPX point count, preserving breaks and route identity', async () => {
  const steps: (string | number)[] = [];
  const xml = gpx(4095);
  const result = await routeFromGpx(xml, 'a.gpx', parseXml, async (step) => { steps.push(step); });
  expect(steps).toEqual(['checking', 4096, 'profile']);
  expect(result.route.lengthKm).toBeCloseTo(11.12, 1);
  expect(result).toEqual(await routeFromGpx(xml, 'a.gpx', parseXml));
});

test('[TRIP-GPX] a newer selection can interrupt an old import before profile processing', async () => {
  const steps: (string | number)[] = [];
  await expect(routeFromGpx(gpx(4100), 'old.gpx', parseXml, async (step) => {
    steps.push(step);
    if (typeof step === 'number') throw new Error('superseded');
  })).rejects.toThrow('superseded');
  expect(steps).toEqual(['checking', 4096]);
});

test('[TRIP-GPX-BAD] unreadable XML never reports profile work', async () => {
  const steps: (string | number)[] = [];
  await expect(routeFromGpx('<', 'bad.gpx', parseXml, async (step) => { steps.push(step); }))
    .rejects.toMatchObject({ reason: 'unreadable' });
  expect(steps).toEqual(['checking']);
});
