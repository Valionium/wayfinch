import { readFileSync } from 'node:fs';
import { expect, test } from 'vitest';
import { PACK_JOBS } from '../../../pipeline/config.ts';
import { chooseCountryInputs, mergeBuild } from '../../../pipeline/merge.ts';
import { COUNTRIES, PACK_CODES } from '../../../src/core/places/countries.ts';
import { callableForm } from '../../../src/core/places/contact.ts';
import { placeAt } from '../../fixtures/places.ts';
import { readManifest } from '../../../src/data/packs/reader.ts';
import { BoundaryIndex } from '../../../pipeline/boundaries.ts';
import { makeZoneOf } from '../../../pipeline/zones.ts';
import { mergeExtractArgs } from '../../../pipeline/filters.ts';
import { holidaysFor } from '../../../src/core/hours/holidays.ts';

const additions = ['GB', 'IE', 'ES', 'PT', 'IT'] as const;

test('[PIPE-ZONE-01] UK bank holiday rules have the correct region for each nation', () => {
  const keys = ['GB-ENG', 'GB-WLS', 'GB-SCT', 'GB-NIR'];
  const dates = holidaysFor(keys, '2026-01-01', '2026-12-31');
  for (const key of keys) {
    const rings: [number, number][][] = [[[0, 0], [1, 0], [1, 1], [0, 1], [0, 0]]];
    const index = new BoundaryIndex([
      { id: 'r1', tags: { admin_level: '2', 'ISO3166-1': 'GB' }, rings },
      { id: 'r2', tags: { admin_level: '4', 'ISO3166-2': key }, rings },
    ], 0.1);
    expect(makeZoneOf(PACK_JOBS.GB, 'GB', index)(0.5, 0.5)).toMatchObject({
      country: 'GB', hoursRegionKey: key, holidayZone: key, subdivision: key,
    });
    expect(dates[key]).toContain('2026-12-25');
    expect(dates[key]!.includes('2026-03-17')).toBe(key === 'GB-NIR');
  }
});

test('[PIPE-ZONE-01] Spain requires the Canary Islands snapshot and will not merge two versions of an object', () => {
  expect(PACK_JOBS.ES.supplement).toBe('africa/canary-islands');
  const at = '2026-12-30T21:21:26Z';
  expect(mergeExtractArgs('spain.pbf', 'islands.pbf', 'in.pbf', at, at)).toEqual([
    'merge', 'spain.pbf', 'islands.pbf', '-o', 'in.pbf', '--output-header=osmosis_replication_timestamp=' + at,
  ]);
  expect(() => mergeExtractArgs('a', 'b', 'c', at, '2026-12-30T20:20:20Z')).toThrow();
  expect(() => mergeExtractArgs('a', 'b', 'c', '', '')).toThrow();
});

test('[PIPE-ZONE-01] Spanish and Portuguese islands use the local clock only after the country matches', () => {
  const at = (country: 'ES' | 'PT', lat: number, lon: number) => {
    const index = new BoundaryIndex([{ id: 'r1', tags: { admin_level: '2', 'ISO3166-1': country },
      rings: [[[lon - 1, lat - 1], [lon + 1, lat - 1], [lon + 1, lat + 1], [lon - 1, lat + 1], [lon - 1, lat - 1]]] }], 0.1);
    const zone = makeZoneOf(PACK_JOBS[country], country, index);
    expect(zone(lat + 2, lon)).toBeNull();
    return zone(lat, lon)?.timeZone;
  };
  expect(at('ES', 28.12, -15.44)).toBe('Atlantic/Canary');
  expect(at('ES', 39.57, 2.65)).toBe('Europe/Madrid');
  expect(at('ES', 35.89, -5.32)).toBe('Africa/Ceuta');
  expect(at('PT', 32.65, -16.91)).toBe('Atlantic/Madeira');
  expect(at('PT', 37.743, -25.67)).toBe('Atlantic/Azores');
  expect(at('PT', 41.15, -8.61)).toBe('Europe/Lisbon');
});

test('[PIPE-WF-01] the UK job includes Northern Ireland, all five jobs run weekly and can be staged separately', () => {
  expect(PACK_CODES).toHaveLength(15);
  expect(Object.keys(PACK_JOBS).sort()).toEqual([...PACK_CODES].sort());
  expect(PACK_JOBS.GB.geofabrik).toBe('europe/united-kingdom');
  expect(PACK_JOBS.IE.geofabrik).toBe('europe/ireland-and-northern-ireland');
  const yaml = readFileSync('.github/workflows/place-packs.yml', 'utf8');
  expect(yaml).toContain("inputs.countries == '' && 'GB,IE,ES,PT,IT'");
  expect(yaml).toContain('$COUNTRIES,$EXTRA_COUNTRIES,$FORCE_FAIL');
  for (const code of additions) {
    expect(yaml.split('\n').filter(line => line.includes('|' + code) && line.includes('^('))).toHaveLength(2);
    expect(PACK_JOBS[code].sentinels.inside.length).toBeGreaterThan(1);
    expect(PACK_JOBS[code].sentinels.outside.length).toBeGreaterThan(0);
  }
});

test('[PIPE-MERGE-02] a UK pack and its last good replacement survive a partial build with missing neighbours', async () => {
  const london = placeAt('shop', 51.504, -0.115, { id: 'n101', country: 'GB', timeZone: 'Europe/London', holidayZone: 'GB' });
  const country = { cc: 'GB' as const, sourceDate: '2026-12-29', builtOn: '2026-12-30', places: [london], roofs: [], rescuePoints: [] };
  const last = new Map([['GB' as const, country]]);
  const inputs = chooseCountryInputs(new Map([['GB', { ...country, places: [] }]]), last, 0.2, PACK_CODES);
  expect(inputs.get('GB')?.status).toBe('last-good');
  expect(inputs.get('IE')?.status).toBe('missing');
  const { manifest } = await mergeBuild(inputs, { buildId: '20261231-1', builtAt: '2026-12-31T02:00:00Z', maxPerTile: 5000, drinkPlaces: true, write: false });
  const result = readManifest(JSON.stringify(manifest), manifest.buildId);
  expect(result.countries['GB']).toMatchObject({ status: 'last-good', places: 1 });
  expect(result.tiles.length).toBeGreaterThan(0);
  expect(Object.keys(result.countries)).toHaveLength(15);
  expect(chooseCountryInputs(last, new Map(), 0.2).get('GB')?.status).toBe('fresh');
});

test('[PIPE-KIND-04] local numbers keep the Italian geographic zero and remove the British and Irish trunk prefix', () => {
  expect(COUNTRIES.GB.timeZone).toBe('Europe/London');
  expect(callableForm('020 7946 0000', 'GB')).toBe('+442079460000');
  expect(callableForm('01 555 0100', 'IE')).toBe('+35315550100');
  expect(callableForm('912 345 678', 'ES')).toBe('+34912345678');
  expect(callableForm('212 345 678', 'PT')).toBe('+351212345678');
  expect(callableForm('06 1234 5678', 'IT')).toBe('+390612345678');
});
