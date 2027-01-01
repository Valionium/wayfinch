import { expect, test } from 'vitest';
import { streetCells, streetPlan } from '../../../../src/core/route/street-map.ts';
import type { RoutePoint } from '../../../../src/core/types.ts';

const point = (lon: number, km = 0, lat = 52.67): RoutePoint => ({ lat, lon, km, ele: null });
const cell: [number, string] = [50, 'a'.repeat(64)];

test('[TRIP-MAP] a stage crosses every intervening street cell once, even west of Greenwich and on the way back', () => {
  const cells = streetCells([point(-0.74), point(-0.62, 9), point(-0.74, 18)]);
  expect(cells).toContain('-19,2633');
  expect(cells).toContain('-17,2633');
  expect(cells).toContain('-16,2633');
  expect(new Set(cells).size).toBe(cells.length);
  expect(cells).toEqual(streetCells([point(-0.74), point(-0.62, 9)]));
  expect(streetCells([point(-0.74), point(-0.62)])).not.toContain('-17,2633');
});

test('[TRIP-MAP] coverage includes nearby turns, never fills gaps with an incomplete pack and counts exact compressed bytes', () => {
  const keys = streetCells([point(-0.72, 0, 52.66)]);
  expect(keys.sort()).toEqual(['-18,2632', '-18,2633', '-19,2632', '-19,2633']);
  const tiles = Object.fromEntries([...keys, 'other'].map(key => [key, cell]));
  const index = { date: '2026-12-31', tiles };
  expect(streetPlan(index, keys)?.bytes).toBe(200);
  expect(streetPlan(index, [...keys, 'missing'])).toBeUndefined();
  for (const bad of [[-1, cell[1]], [3.1, cell[1]], [3, '../wrong'], [99999999, cell[1]]] as [number, string][]) {
    expect(streetPlan({ ...index, tiles: { ...tiles, [keys[0]!]: bad } }, keys)).toBeUndefined();
  }
  expect(streetPlan(index, [])).toBeUndefined();
});
