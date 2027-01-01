import { createHash } from 'node:crypto';
import { gzipSync } from 'node:zlib';
import { afterEach, expect, test, vi } from 'vitest';
import { streetPlan } from '../../../src/core/route/street-map.ts';
import { checkStreets, streetTile } from '../../../src/data/street-map.ts';

const signal = new AbortController().signal;
const key = '-19,2633';
const roads = [[], [], [[[52.65, -.71], [52.66, -.71]]], []];
function fixture(data: unknown) {
  const bytes = gzipSync(JSON.stringify(data));
  const hash = createHash('sha256').update(bytes).digest('hex');
  const plan = streetPlan({ date: '2026-12-31', tiles: { [key]: [bytes.length, hash] } }, [key])!;
  return { bytes, hash, plan };
}
afterEach(() => { vi.unstubAllGlobals(); });

test('[TRIP-MAP] street lookup sends no coordinates, the chosen download gets exactly one immutable file and no referrer', async () => {
  const { bytes, hash, plan } = fixture(roads);
  const get = vi.fn().mockResolvedValueOnce(Response.json(plan)).mockResolvedValueOnce(new Response(bytes));
  vi.stubGlobal('fetch', get);
  expect(await checkStreets([key], signal)).toEqual(plan);
  expect(get).toHaveBeenCalledTimes(1);
  expect(get.mock.calls[0]![0]).toMatch(/\/streets\/v1\/index\.json$/);
  expect((await streetTile(plan, key, signal)).roads).toEqual(roads);
  expect(get.mock.calls[1]![0]).toMatch('/streets/v1/' + hash + '.bin');
  for (const [, init] of get.mock.calls)
    expect(init).toMatchObject({ signal, credentials: 'omit', referrerPolicy: 'no-referrer', redirect: 'error' });
});

test('[TRIP-MAP] a region without an index is distinct from a network or server error', async () => {
  vi.stubGlobal('fetch', vi.fn()
    .mockResolvedValueOnce(new Response(null, { status: 404 }))
    .mockResolvedValueOnce(new Response(null, { status: 503 })));
  expect(await checkStreets([key], signal)).toBeUndefined();
  await expect(checkStreets([key], signal)).rejects.toThrow();
});

test('[TRIP-MAP] local street data must pass length, hash and geometry checks before drawing, without a network retry', async () => {
  const get = vi.fn();
  vi.stubGlobal('fetch', get);
  const { bytes, plan } = fixture(roads);
  expect((await streetTile(plan, key, signal, bytes)).roads).toEqual(roads);
  await expect(streetTile(plan, key, signal, bytes.subarray(1))).rejects.toThrow();
  const corrupt = bytes.slice();
  corrupt[4] = 77;
  await expect(streetTile(plan, key, signal, corrupt)).rejects.toThrow();
  for (const data of [[[], []], [[], [], [[[0, 0], [91, 1]]], []], [[], [], [[['0', 0], [1, 1]]], []]]) {
    const invalid = fixture(data);
    await expect(streetTile(invalid.plan, key, signal, invalid.bytes)).rejects.toThrow();
  }
  expect(get).not.toHaveBeenCalled();
});
