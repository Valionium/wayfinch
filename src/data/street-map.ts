import { dataOrigin } from '../../build.config.json';
import { streetBlock, streetHash, streetPlan, type Roads, type StreetIndex, type StreetPlan } from '../core/route/street-map.ts';
import { sha256Hex } from './packs/reader.ts';

async function request(file: string, signal: AbortSignal, range?: string) {
  const r = await fetch(dataOrigin + '/streets/v1/' + file, {
    signal, credentials: 'omit', referrerPolicy: 'no-referrer', redirect: 'error', cache: 'no-store',
    headers: range ? { Range: range } : {},
  });
  if (range ? r.status !== 206 : !r.ok && !(file === 'index.json' && r.status === 404)) throw Error();
  return r;
}

export async function checkStreets(keys: string[], signal: AbortSignal, track = keys) {
  const response = await request('index.json', signal);
  if (!response.ok) return;
  const index = await response.json() as StreetIndex;
  if (index.blocks) {
    index.tiles = {};
    for (const id of new Set(keys.map(streetBlock))) {
      const hash = index.blocks[id];
      if (!hash) return;
      if (!streetHash(hash)) throw Error();
      const bytes = new Uint8Array(await (await request(hash + '.json', signal)).arrayBuffer());
      if (await sha256Hex(bytes) !== hash) throw Error();
      const entries = JSON.parse(new TextDecoder().decode(bytes)) as StreetIndex['tiles'];
      for (const key of keys) if (streetBlock(key) === id && entries[key]) index.tiles[key] = entries[key];
    }
  }
  return streetPlan(index, keys, track);
}

// Read back stored bytes with the same checks as a fresh download. Never
// display partial geography as a complete street background.
export async function streetTile(plan: StreetPlan, key: string, signal: AbortSignal, stored?: Uint8Array) {
  const [size, hash, offset, file] = plan.tiles[key]!;
  const range = offset === undefined ? undefined : 'bytes=' + offset + '-' + (offset + size - 1);
  const bytes = stored ?? new Uint8Array(await (await request((file ?? hash) + '.bin', signal, range)).arrayBuffer());
  if (bytes.length !== size || await sha256Hex(bytes) !== hash) throw Error();
  const stream = new Response(bytes as Uint8Array<ArrayBuffer>).body!.pipeThrough(new DecompressionStream('gzip'));
  const roads = await new Response(stream).json() as Roads;
  if (roads.length !== 4 || !roads.every(lines => lines.every(line => line.length > 1 &&
    line.every(p => p.length === 2 && p.every(Number.isFinite) && Math.abs(p[0]) <= 90 && Math.abs(p[1]) <= 180)))) throw Error();
  return { bytes, roads };
}
