// Read the finished files, independently of any staging directory. This is
// deliberately a local check and does not send route data to a service.
import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import { gunzipSync } from 'node:zlib';
import { streetBlock, streetHash, streetPlan, type Roads, type StreetIndex } from '../src/core/route/street-map.ts';
import type { combineRegions } from './street-regions.ts';

const digest = (data: Uint8Array) => createHash('sha256').update(data).digest('hex');

export function verifyStreets(out: string) {
  const root = join(out, 'streets/v1');
  const index = JSON.parse(readFileSync(join(root, 'index.json'), 'utf8')) as Awaited<ReturnType<typeof combineRegions>>;
  if (!index.attribution?.includes('OpenStreetMap') || !index.licence?.includes('ODbL') || !index.sources?.length)
    throw Error('Missing attribution or sources');
  let cells = 0, bytes = 0, blocks = 0, margins = 0;
  for (const [id, name] of Object.entries(index.blocks)) {
    if (!streetHash(name)) throw Error('Invalid area name ' + id);
    const raw = readFileSync(join(root, name + '.json'));
    if (digest(raw) !== name) throw Error('Damaged area ' + id);
    const tiles = JSON.parse(raw.toString()) as StreetIndex['tiles'];
    const file = Object.values(tiles)[0]?.[3];
    if (!file || !streetHash(file)) throw Error('Missing archive ' + id);
    const data = readFileSync(join(root, file + '.bin'));
    if (data.length > 24_000_000 || digest(data) !== file) throw Error('Invalid archive ' + id);
    let at = 0;
    for (const [key, entry] of Object.entries(tiles)) {
      const [size, hash, offset, archive, flag] = entry;
      const margin = flag === 0;
      const check: StreetIndex['tiles'] = margin ? { [key]: [size, hash, at, file] } : tiles;
      if (!/^-?\d+,-?\d+$/.test(key) || streetBlock(key) !== id || archive !== file || offset !== at ||
          entry.length !== (margin ? 5 : 4) || !streetPlan({ date: index.date, tiles: check }, [key]))
        throw Error('Invalid entry ' + key);
      const slice = data.subarray(at, at + size);
      if (slice.length !== size || digest(slice) !== hash) throw Error('Damaged cell ' + key);
      const [x, y] = key.split(',').map(Number);
      const roads = JSON.parse(gunzipSync(slice).toString()) as Roads;
      if (roads.length !== 4 || roads.slice(1).some(layer => layer.length) === margin ||
          !roads.every(layer => layer.every(line => line.length > 1 && line.every(p =>
            p.length === 2 && p.every(Number.isFinite) && Math.abs(p[0]) <= 90 && Math.abs(p[1]) <= 180 &&
            Math.abs(p[0] * 50 - y! - .5) <= .500001 && Math.abs(p[1] * 25 - x! - .5) <= .500001))))
        throw Error('Bad geometry ' + key);
      cells++;
      if (margin) margins++;
      at += size;
    }
    if (at !== data.length) throw Error('Unexpected bytes in ' + id);
    bytes += at;
    blocks++;
  }
  if (cells <= margins || cells !== index.count || bytes !== index.bytes) throw Error('Incorrect totals');
  return { cells, bytes, blocks, margins };
}

if (process.argv[1] && import.meta.url === pathToFileURL(resolve(process.argv[1])).href) {
  if (!process.argv[2]) throw Error('Expected the folder containing streets/v1');
  console.log(verifyStreets(process.argv[2]));
}
