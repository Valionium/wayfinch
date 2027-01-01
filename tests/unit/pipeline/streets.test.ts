import { expect, test } from 'vitest';
import { streetGrid } from '../../../pipeline/streets.ts';

test('[TRIP-MAP] street geometry meets at grid boundaries, leaves an empty cell empty and separates water from paths', () => {
  const { grid, add } = streetGrid(-.8, 52.64, -.6, 52.7);
  add({ properties: { highway: 'cycleway' }, geometry: { type: 'LineString', coordinates: [[-.79, 52.65], [-.65, 52.65]] } });
  add({ properties: { waterway: 'river' }, geometry: { type: 'LineString', coordinates: [[-.73, 52.65], [-.73, 52.67]] } });
  expect(grid.get('-19,2632')![1]).toEqual([[[52.65, -.76], [52.65, -.72]]]);
  expect(grid.get('-19,2632')![0]).toEqual([[[52.65, -.73], [52.66, -.73]]]);
  expect(grid.get('-19,2633')![0]).toEqual([[[52.66, -.73], [52.67, -.73]]]);
  expect(grid.get('-16,2632')!.flat()).toHaveLength(0);
});
