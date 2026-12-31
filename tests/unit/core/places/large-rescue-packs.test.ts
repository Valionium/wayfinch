import { expect, test, vi } from 'vitest';
import { buildRescuePoints } from '../../../../src/core/places/rescue.ts';
import { node } from './helpers.ts';

test('[PIPE-RESCUE-02] a large pack never scans unrelated signs for every new reference', () => {
  const signs = Array.from({ length: 600 }, (_, i) => node('n' + i, { lat: 41, lon: -3 }, {
    emergency: 'access_point', ref: 'R' + i,
  }));
  // Count list entries presented for duplicate checks, independent of CPU speed.
  const scans = vi.spyOn(Array.prototype, 'some');
  let visits = 0;
  try {
    const points = buildRescuePoints(signs);
    for (const list of scans.mock.contexts) {
      if (!Array.isArray(list)) throw Error('Expected a list of signs');
      visits += list.length;
    }
    expect(points).toHaveLength(signs.length);
  } finally { scans.mockRestore(); }
  expect(visits).toBeLessThan(signs.length * 5);
});

test('[PIPE-RESCUE-02] repeated references keep separate signs, merging only within 50 metres', () => {
  const at = (i: number, ref: string, lat: number) => node('n' + i, { lat, lon: -3 }, { emergency: 'access_point', ref });
  const a = at(1, 'R1', 41), b = at(2, 'R1', 41.0004), c = at(3, 'R1', 41.0008), other = at(4, 'R2', 41);
  expect(buildRescuePoints([other, c, b, a])).toEqual([
    { lat: 41, lon: -3, ref: 'R1' }, { lat: 41, lon: -3, ref: 'R2' }, { lat: 41.0008, lon: -3, ref: 'R1' },
  ]);
});
