import { expect, test } from 'vitest';
import { buildRoofs } from '../../../../src/core/places/roofs.ts';
import { node } from './helpers.ts';

const stop = (id: string, lat: number, bench = false) => node(id, { lat, lon: -1 }, {
  highway: 'bus_stop', shelter: 'yes', bench: bench ? 'yes' : 'no',
});

test('[PIPE-ROOF-03] unnamed stops across a whole pack do not scan every earlier outline', () => {
  let reads = 0;
  const stops = Array.from({ length: 250 }, (_, i) => {
    const o = stop('n' + i, 51 + i / 100);
    return { ...o, get points() { reads++; return o.points; } };
  });
  const roofs = buildRoofs(stops);
  expect(roofs).toHaveLength(stops.length);
  expect(reads).toBeLessThan(stops.length * 20);
});

test('[PIPE-ROOF-03] a long platform sharing two distant roofs keeps the bench at the first ID', () => {
  const first = stop('n101', 51.01);
  const second = stop('n102', 51);
  const both = { ...stop('n103', 51.005, true), points: [[51, -1], [51.01, -1]] as [number, number][] };
  expect(buildRoofs([second, both, first])).toEqual([
    { kind: 'bus_stop', lat: 51, lon: -1, bench: false },
    { kind: 'bus_stop', lat: 51.01, lon: -1, bench: true },
  ]);
});

test('[PIPE-ROOF-03] merging an intermediate pole never extends the original radius', () => {
  const three = [stop('n101', 51), stop('n102', 51.0002), stop('n103', 51.0004)];
  expect(buildRoofs(three).map(r => r.lat)).toEqual([51, 51.0004]);
});
