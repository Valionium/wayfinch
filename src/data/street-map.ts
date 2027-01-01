import { dataOrigin } from '../../build.config.json';
import { streetPlan, type Roads, type StreetIndex, type StreetPlan } from '../core/route/street-map.ts';
import { sha256Hex } from './packs/reader.ts';

async function request(file: string, signal: AbortSignal) {
  const r = await fetch(dataOrigin + '/streets/v1/' + file, {
    signal, credentials: 'omit', referrerPolicy: 'no-referrer', redirect: 'error', cache: 'no-store',
  });
  if (!r.ok && !(file === 'index.json' && r.status === 404)) throw Error();
  return r;
}

export async function checkStreets(keys: string[], signal: AbortSignal) {
  const response = await request('index.json', signal);
  if (response.ok) return streetPlan(await response.json() as StreetIndex, keys);
}

// Read back stored bytes with the same checks as a fresh download. Never
// display partial geography as a complete street background.
export async function streetTile(plan: StreetPlan, key: string, signal: AbortSignal, stored?: Uint8Array) {
  const [size, hash] = plan.tiles[key]!;
  const bytes = stored ?? new Uint8Array(await (await request(hash + '.bin', signal)).arrayBuffer());
  if (bytes.length !== size || await sha256Hex(bytes) !== hash) throw Error();
  const stream = new Response(bytes as Uint8Array<ArrayBuffer>).body!.pipeThrough(new DecompressionStream('gzip'));
  const roads = await new Response(stream).json() as Roads;
  if (roads.length !== 4 || !roads.every(lines => lines.every(line => line.length > 1 &&
    line.every(p => p.length === 2 && p.every(Number.isFinite) && Math.abs(p[0]) <= 90 && Math.abs(p[1]) <= 180)))) throw Error();
  return { bytes, roads };
}
