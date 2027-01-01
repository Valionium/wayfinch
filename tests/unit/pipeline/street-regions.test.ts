import { afterEach, expect, test, vi } from 'vitest';
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { checkStreets, streetTile } from '../../../src/data/street-map.ts';
import { streetPlan, streetBlock, streetCells, type StreetIndex } from '../../../src/core/route/street-map.ts';
import { streetCoverage, buildRegion, combineRegions } from '../../../pipeline/street-regions.ts';
import { verifyStreets } from '../../../pipeline/check-streets.ts';

const date = '2026-12-31';
const signal = new AbortController().signal;
const polygon = (w: number, e: number) => 'country\n1\n' +
  [[w, 52.51], [w, 52.83], [e, 52.83], [e, 52.51], [w, 52.51]].map(p => p.join(' ')).join('\n') + '\nEND\nEND\n';
const road = (start: number, end: number, lat = 52.65) => '\x1e' + JSON.stringify({
  type: 'Feature', properties: { highway: 'cycleway' }, geometry: { type: 'LineString', coordinates: [[start, lat], [end, lat]] },
}) + '\n';

const folders: string[] = [];
function folder() {
  const d = mkdtempSync(join(tmpdir(), 'wf-streets-'));
  folders.push(d);
  return d;
}
afterEach(() => {
  vi.unstubAllGlobals();
  for (const dir of folders.splice(0)) rmSync(dir, { recursive: true, force: true });
});

test('[TRIP-MAP] country footprints exclude partial cells, holes and narrow crossing inlets', () => {
  const hole = '!2\n-.732 52.643\n-.732 52.652\n-.724 52.652\n-.724 52.643\n-.732 52.643\nEND\nEND';
  const contains = streetCoverage(polygon(-.81, -.565).trim().slice(0, -3) + hole);
  expect(contains(-20, 2632)).toBe(true);
  expect(contains(-19, 2632)).toBe(false);
  expect(contains(-15, 2632)).toBe(false);
  expect(contains(-21, 2632)).toBe(false);
  expect(streetCoverage(polygon(-.81, -.565).replace('-0.565 52.83',
    '-0.73 52.83\n-0.73 52.61\n-0.726 52.61\n-0.726 52.83\n-.565 52.83'))(-19, 2632)).toBe(false);
  expect(() => streetCoverage('broken')).toThrow();
});

async function region(name: string, w: number, e: number, line: string, stamp = date) {
  const d = folder();
  writeFileSync(join(d, 'ways'), line);
  writeFileSync(join(d, 'border'), polygon(w, e));
  await buildRegion(join(d, 'ways'), join(d, 'border'), d, name, stamp);
  return d;
}

test('[TRIP-MAP] a coastal margin may be empty only inside the outline and off the track', async () => {
  const dir = await region('GB', -1.02, -.38, road(-.99, -.4, 52.643));
  const out = folder();
  const index = await combineRegions([dir], out);
  const tiles: StreetIndex['tiles'] = {};
  for (const hash of Object.values(index.blocks)) Object.assign(tiles,
    JSON.parse(readFileSync(join(out, 'streets/v1', hash + '.json'), 'utf8')));
  const points = [-.705, -.66].map((lon, km) => ({ lat: 52.643, lon, km, ele: null }));
  const keys = streetCells(points), track = streetCells(points, .125);
  expect(track).toEqual(['-17,2632', '-18,2632']);
  expect(keys).toContain('-17,2631');
  expect(tiles['-17,2631']?.[4]).toBe(0);
  expect(tiles['-26,2631']).toBeUndefined();
  expect(tiles['-17,2630']).toBeUndefined();
  const catalogue = { date, tiles };
  expect(streetPlan(catalogue, keys, track)).toBeDefined();
  expect(streetPlan(catalogue, keys, [...track, '-17,2631'])).toBeUndefined();
  expect(streetPlan(catalogue, [...keys, '-26,2631'], track)).toBeUndefined();
  expect(streetPlan(catalogue, keys, [])).toBeUndefined();
  expect(streetPlan(catalogue, keys, ['-99,2632'])).toBeUndefined();
  const invalid = structuredClone(catalogue);
  Object.assign(invalid.tiles['-17,2631']!, { 4: 1 });
  expect(streetPlan(invalid, keys, track)).toBeUndefined();
  const verified = verifyStreets(out);
  expect(verified.blocks).toBe(6);
  expect(verified.margins).toBeGreaterThan(0);
  expect(verified.cells - verified.margins).toBe(15);
});

test('[TRIP-MAP] verify all cells before using an archive, including blocks outside the preview stage', async () => {
  const dir = await region('GB', -1.02, -.38, road(-.99, -.4));
  const out = folder();
  const index = await combineRegions([dir], out);
  // Three road blocks plus the three adjacent blocks across the northern/southern seam.
  expect(verifyStreets(out)).toEqual({ cells: index.count, bytes: index.bytes, blocks: 6, margins: 30 });
  expect(index.count).toBe(45);
  const root = join(out, 'streets/v1');
  const file = join(root, 'index.json');
  writeFileSync(file, JSON.stringify({ ...index, count: index.count + 1 }));
  expect(() => verifyStreets(out)).toThrow(/totals/);
  writeFileSync(file, JSON.stringify(index));
  const third = readFileSync(join(root, Object.values(index.blocks)[5]! + '.json'), 'utf8');
  const [, , , name] = Object.values(JSON.parse(third) as Record<string, string[]>)[0]!;
  writeFileSync(join(root, name + '.bin'), 'truncated');
  expect(() => verifyStreets(out)).toThrow(/archive/);
});

test('[TRIP-MAP] neighbouring regions merge by cell, range downloads restore exactly the requested streets offline', async () => {
  const west = await region('GB', -1.02, -.59, road(-.99, -.60) + road(-.78, -.58, 52.653));
  const east = await region('IE', -.73, -.21, road(-.70, -.23));
  const out = folder();
  const result = await combineRegions([west, east], out);
  const keys = ['-17,2632', '-16,2632', '-15,2632', '-14,2632'];
  expect(streetBlock(keys[0]!)).not.toBe(streetBlock(keys[1]!));
  expect(result.sources).toEqual(['GB', 'IE']);
  const reads: string[] = [];
  let bad = '';
  vi.stubGlobal('fetch', vi.fn(async (url: string, init: RequestInit) => {
    expect(init.credentials).toBe('omit');
    expect(init.referrerPolicy).toBe('no-referrer');
    expect(init.signal).toBe(signal);
    const file = url.split('/').pop()!;
    expect(file).toMatch(/^(index\.json|[a-f0-9]{64}\.(json|bin))$/);
    reads.push(file);
    const data = readFileSync(join(out, 'streets/v1', file));
    if (file.endsWith('.json')) return new Response(bad === 'catalogue' && file !== 'index.json' ? '{}' : data);
    const range = new Headers(init.headers).get('Range')!.match(/^bytes=(\d+)-(\d+)$/)!;
    const bytes = data.subarray(+range[1]!, +range[2]! + 1);
    if (bad === 'tile') bytes[1] = bytes[1]! ^ 1;
    return new Response(bytes, { status: bad === 'range' ? 200 : 206 });
  }));
  const plan = (await checkStreets(keys, signal))!;
  expect(reads).toHaveLength(3);
  expect(reads.every(f => f.endsWith('.json'))).toBe(true);
  expect(Object.keys(plan.tiles)).toEqual(keys);
  const stored = streetPlan(structuredClone(plan), keys)!;
  let total = 0;
  for (const key of keys) {
    const { bytes, roads } = await streetTile(stored, key, signal);
    const lines = roads[1]!;
    expect(lines).toHaveLength(key === keys[0] || key === keys[1] ? 2 : 1);
    expect(lines[0]![0]![1]).toBe(Number(key.split(',')[0]) / 25);
    total += bytes.byteLength;
    expect((await streetTile(stored, key, signal, bytes)).roads).toEqual(roads);
  }
  expect(total).toBe(plan.bytes);
  expect(reads).toHaveLength(3 + keys.length);
  expect(await checkStreets([...keys, '0,0'], signal)).toBeUndefined();
  for (bad of ['tile', 'range']) await expect(streetTile(plan, keys[0]!, signal)).rejects.toThrow();
  bad = 'catalogue';
  await expect(checkStreets(keys, signal)).rejects.toThrow();
  const stale = await region('IE', -.73, -.21, road(-.70, -.23), '2026-12-30');
  await expect(combineRegions([west, stale], folder())).rejects.toThrow();
});
