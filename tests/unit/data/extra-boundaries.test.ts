import { expect, test } from 'vitest';
import { existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import { buildDist } from '../../../tools/build.mjs';
import { PACK_JOBS } from '../../../pipeline/config.ts';
import { boundaryGzip, BOUNDARY_BUDGET } from '../../../tools/size-budget.mjs';
import { assembleRoute } from '../../../src/core/route/profile.ts';
import { loadBoundaries, loadZoneAt } from '../../../src/data/boundaries.ts';
import { zonesOfRoute } from '../../../src/data/prepare.ts';

const extra = '/data/additional-countries.v1.json';
const base = '/data/boundaries.v1.json';
const local = async (input: Parameters<typeof fetch>[0]) => {
  const name = String(input);
  if (name !== base && name !== extra) throw Error('unexpected request');
  return new Response(readFileSync('public' + name, 'utf8'));
};

test('[BND-POINTS] real offline cities, coastlines and exclusions for all five additional countries', async () => {
  const at = await loadZoneAt(local);
  for (const cc of ['GB', 'IE', 'ES', 'PT', 'IT'] as const) {
    const { inside, outside } = PACK_JOBS[cc].sentinels;
    for (const [town, lat, lon, key] of inside) {
      expect(at(lat, lon), town).toMatchObject({ country: cc, holidayZone: key });
    }
    for (const [town, lat, lon] of outside) expect(at(lat, lon)?.country, town).not.toBe(cc);
  }
  expect(at(51.5, -0.12)?.timeZone).toBe('Europe/London');
  expect(at(53.35, -6.26)?.timeZone).toBe('Europe/Dublin');
  expect(at(28.12, -15.44)?.timeZone).toBe('Atlantic/Canary');
  expect(at(32.65, -16.91)?.timeZone).toBe('Atlantic/Madeira');
  expect(at(37.743, -25.67)?.timeZone).toBe('Atlantic/Azores');
  expect(at(39.57, 2.65)?.timeZone).toBe('Europe/Madrid');
  expect(at(36.014, -5.603)?.timeZone).toBe('Europe/Madrid');
  expect(at(35.89, -5.32)?.timeZone).toBe('Africa/Ceuta');
  // Coastal places must still use Ceuta's clock when the shoreline is rounded.
  expect(at(35.88605, -5.3216)?.timeZone).toBe('Africa/Ceuta');
  expect(at(35.91611, -5.37475)?.timeZone).toBe('Africa/Ceuta');
  expect(at(35.293, -2.94)?.timeZone).toBe('Africa/Ceuta');
  expect(at(45.46, 9.19)?.timeZone).toBe('Europe/Rome');
  expect(at(43.94, 12.45)).toBeNull();
  expect(at(54.15, -4.48)).toBeNull();
});

test('[BND-BORDER] the straight line from Newry to Dundalk crosses the winding border three times', async () => {
  const route = assembleRoute([{ lat: 54.176, lon: -6.34, ele: null }, { lat: 54.004, lon: -6.405, ele: null }], 'border', 'planned');
  const spans = await zonesOfRoute({ fetch: local }, route);
  expect(spans?.map(s => s.country)).toEqual(['GB', 'IE', 'GB', 'IE']);
  expect(spans?.map(s => s.timeZone)).toEqual(['Europe/London', 'Europe/Dublin', 'Europe/London', 'Europe/Dublin']);
  expect(spans![0]!.fromKm).toBe(0);
  // Crossings measured on the full-resolution 2026-12-30 national boundaries.
  for (const [i, fraction] of [0.363, 0.414, 0.624].entries()) {
    expect(Math.abs(spans![i]!.toKm - route.lengthKm * fraction)).toBeLessThan(0.5);
    expect(spans![i]!.toKm).toBe(spans![i + 1]!.fromKm);
  }
  expect(spans![3]!.toKm).toBeCloseTo(route.lengthKm);
});

test('[BND-BORDER] a single GB to IE crossing covers the whole road just once', async () => {
  const route = assembleRoute([{ lat: 54.12, lon: -6.34, ele: null }, { lat: 54.03, lon: -6.35, ele: null }], 'border', 'planned');
  const spans = await zonesOfRoute({ fetch: local }, route);
  expect(spans?.map(s => s.country)).toEqual(['GB', 'IE']);
  expect(spans![0]!.toKm).toBe(spans![1]!.fromKm);
  expect(spans![1]!.toKm).toBeCloseTo(route.lengthKm);
});

test('[BND-LOCAL] a missing or damaged expansion leaves original data intact without claiming new coverage', async () => {
  for (const bad of [() => new Response('{"v":1}'), () => new Response('offline', { status: 404 }), () => { throw Error('offline'); }]) {
    const at = await loadZoneAt(async input => String(input) === base ? local(input) : bad());
    expect(at(49.4094, 8.6942)?.country).toBe('DE');
    expect(at(51.5, -0.12)).toBeNull();
  }
});

test('[PERF-BOUNDARY] the offline install precaches all fifteen countries losslessly within the original budget', async () => {
  const root = mkdtempSync(join(tmpdir(), 'wf-more-countries-'));
  try {
    const out = join(root, 'on');
    const { precache } = await buildDist({ out, launch: true, vite: async dir => {
      writeFileSync(join(dir, 'index.html'), '<!doctype html>');
    } });
    expect(BOUNDARY_BUDGET).toBe(150_000);
    for (const name of [base, extra]) {
      expect(Object.keys(precache)).toContain(name);
      expect(boundaryGzip('public' + name)).toBeLessThanOrEqual(BOUNDARY_BUDGET);
      const release = await loadBoundaries(async () => new Response(readFileSync(out + name, 'utf8')));
      expect(JSON.stringify(release)).toBe(JSON.stringify(await loadBoundaries(local, name)));
    }
    expect(boundaryGzip(out + base) + boundaryGzip(out + extra)).toBeLessThanOrEqual(BOUNDARY_BUDGET);
    const off = join(root, 'off');
    const offBuild = await buildDist({ out: off, launch: false });
    expect(Object.keys(offBuild.precache)).not.toContain(extra);
    expect(existsSync(off + extra)).toBe(false);
  } finally { rmSync(root, { recursive: true, force: true, maxRetries: 3 }); }
}, 60_000);
