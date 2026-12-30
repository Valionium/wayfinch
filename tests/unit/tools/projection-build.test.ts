import { readFileSync } from 'node:fs';
import { runInNewContext } from 'node:vm';
import CheapRuler from 'cheap-ruler';
import { expect, test } from 'vitest';
import { projectionSource } from '../../../tools/projection-build.ts';

const original = readFileSync(new URL('../../../node_modules/cheap-ruler/index.js', import.meta.url), 'utf8');

test('[PERF-JS-FIRST] keep exactly the pinned projection for endpoints, repeated points and dateline crossings', () => {
  const script = projectionSource(original);
  expect(script).not.toContain('lineSliceAlong');
  const Projection = runInNewContext(script.replace('export default class', 'class') + '\nCheapRuler') as typeof CheapRuler;
  for (const lat of [-89.5, -12.5, 0.5, 49.5, 88.5]) {
    const actual = new Projection(lat, 'kilometers');
    const expected = new CheapRuler(lat, 'kilometers');
    const lines: [number, number][][] = [[[8, lat], [9, lat + .1]], [[8, lat], [8, lat]], [[179.9, lat], [-179.8, lat + .1]]];
    for (const line of lines) {
      for (const lon of [7, 8, 8.5, 9.5, -179.95])
        expect(actual.pointOnLine(line, [lon, lat])).toEqual(expected.pointOnLine(line, [lon, lat]));
    }
  }
  expect(() => projectionSource(original.replace('pointOnLine(line, p) {', 'project(line, p) {'))).toThrow(/projection/);
});
