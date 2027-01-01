// Build street archives separately from the weekly place packs. Inputs are
// Geofabrik .poly outlines and osmium GeoJSON sequences of linear ways.
import { createHash } from 'node:crypto';
import { appendFileSync, createReadStream, mkdirSync, readFileSync, renameSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { createInterface } from 'node:readline';
import { pathToFileURL } from 'node:url';
import { gzipSync } from 'node:zlib';
import { streetBlock, type Roads, type StreetIndex } from '../src/core/route/street-map.ts';
import { splitWay, type Feature } from './streets.ts';

type Point = [number, number];
type Ring = { hole: boolean; points: Point[] };
type Parts = { source: string; date: string; blocks: string[]; margins: string[] };
type Fragment = [string, number, Point[]];
const digest = (data: Uint8Array) => createHash('sha256').update(data).digest('hex');
const read = (file: string) => readFileSync(file, 'utf8');
const lines = (file: string) => createInterface({ input: file === '-' ? process.stdin : createReadStream(file), crlfDelay: Infinity });

// A centre or four corners alone would accept a hole or an inlet between
// the corners. Reject any cell touched by a boundary, even a small island.
export function streetCoverage(poly: string) {
  const rows = poly.trim().split(/\r?\n/).map(s => s.trim()).filter(Boolean);
  const rings: Ring[] = [];
  let i = 1;
  while (i < rows.length && rows[i] !== 'END') {
    const hole = rows[i++]!.startsWith('!');
    const points: Point[] = [];
    while (i < rows.length && rows[i] !== 'END') {
      const pair = rows[i++]!.split(/\s+/).map(Number);
      if (pair.length !== 2 || !pair.every(Number.isFinite) || Math.abs(pair[0]!) > 180 || Math.abs(pair[1]!) > 90)
        throw Error('Invalid outline coordinate');
      points.push([pair[0]! * 25, pair[1]! * 50]);
    }
    if (points.length < 4 || points[0]!.some((v, j) => v !== points.at(-1)![j])) throw Error('Unclosed outline');
    rings.push({ hole, points });
    i++;
  }
  if (!rings.some(r => !r.hole) || i !== rows.length - 1 || rows[i] !== 'END') throw Error('Missing outline');
  return (x: number, y: number) => {
    let covered = false;
    for (const { hole, points } of rings) {
      let inside = false;
      for (let j = 1; j < points.length; j++) {
        const [a, b] = points[j - 1]!, [c, d] = points[j]!;
        if ((b > y) !== (d > y) && x < (c - a) * (y - b) / (d - b) + a) inside = !inside;
        if (Math.max(a, c) < x || Math.min(a, c) > x + 1 || Math.max(b, d) < y || Math.min(b, d) > y + 1) continue;
        // Project the unit square onto the edge normal.
        const nx = b - d, ny = c - a;
        if (Math.abs(nx * (x + .5 - a) + ny * (y + .5 - b)) <= (Math.abs(nx) + Math.abs(ny)) / 2) return false;
      }
      if (inside && hole) return false;
      covered ||= inside;
    }
    return covered;
  };
}

// A coastal ride can request an empty strip of sea beside the track.
// Only mark neighbours that the same extract covered completely. Never
// invent a road, or extend coverage beyond the extract's boundary.
export function streetMargins(streets: Set<string>, inside: (x: number, y: number) => boolean) {
  const neighbours = new Set<string>();
  for (const cell of streets) {
    const [x, y] = cell.split(',').map(Number);
    for (let u = x! - 1; u <= x! + 1; u++)
      for (let v = y! - 1; v <= y! + 1; v++) {
        const key = u + ',' + v;
        if (!streets.has(key)) neighbours.add(key);
      }
  }
  return [...neighbours].filter(key => {
    const [x, y] = key.split(',').map(Number);
    return inside(x!, y!);
  }).sort();
}

// Partition by area on disk, bounding the live geometry to one block at a
// time. A marker is written only after all of the source has been consumed.
export async function buildRegion(input: string, outline: string, dir: string, source: string, date: string) {
  if (!/^[A-Z]{2}$/.test(source) || !/^\d{4}-\d\d-\d\d$/.test(date) || new Date(date).toISOString().slice(0, 10) !== date)
    throw Error('Expected country code and ISO extract date');
  const inside = streetCoverage(read(outline));
  const parts = join(dir, 'parts');
  mkdirSync(dir, { recursive: true });
  mkdirSync(parts);
  const groups = new Map<string, string>();
  const streets = new Set<string>();
  const cache = new Map<string, string>();
  const put = (cell: string, layer: number, line: Point[]) => {
    let block = cache.get(cell);
    if (block === undefined) {
      const [x, y] = cell.split(',').map(Number);
      block = inside(x!, y!) ? streetBlock(cell) : '';
      cache.set(cell, block);
    }
    if (!block) return;
    if (layer) streets.add(cell);
    let data = (groups.get(block) ?? '') + JSON.stringify([cell, layer, line]) + '\n';
    if (data.length >= 32768) {
      appendFileSync(join(parts, block), data);
      data = '';
    }
    groups.set(block, data);
  };
  for await (const line of lines(input)) {
    if (line) splitWay(JSON.parse(line.startsWith('\x1e') ? line.slice(1) : line) as Feature, put);
  }
  if (!groups.size) throw Error('No covered geometry in ' + source);
  for (const [key, data] of groups) if (data) appendFileSync(join(parts, key), data);
  if (!streets.size) throw Error('No usable streets');
  const result: Parts = { date, source, blocks: [...groups.keys()].sort(), margins: streetMargins(streets, inside) };
  writeFileSync(join(dir, 'ready.json'), JSON.stringify(result));
  return result;
}

async function readBlock(dir: string, id: string, cells: Map<string, Roads>) {
  const earlier = new Set(cells.keys());
  for await (const row of lines(join(dir, 'parts', id))) {
    const [key, kind, fragment] = JSON.parse(row) as Fragment;
    // The first complete source wins a shared cell, never draw two copies.
    if (earlier.has(key)) {
      if (cells.get(key)!.slice(1).some(l => l.length)) continue;
      earlier.delete(key);
      cells.delete(key);
    }
    if (!cells.has(key)) cells.set(key, [[], [], [], []]);
    cells.get(key)![kind]!.push(fragment);
  }
}

// Keep block files small enough for a static host. Each independently
// compressed cell has a length, hash and starting byte for a single range.
export async function combineRegions(dirs: string[], out: string) {
  const parts = dirs.map(dir => JSON.parse(read(join(dir, 'ready.json'))) as Parts);
  const date = parts[0]?.date;
  if (!date || parts.some(p => p.date !== date)) throw Error('Use matching extract dates');
  const folder = join(out, 'streets/v1');
  mkdirSync(folder, { recursive: true });
  const blocks: Record<string, string> = {};
  let count = 0, bytes = 0;
  const margins = new Map<string, Set<string>>();
  for (const p of parts) for (const key of p.margins) {
    const block = streetBlock(key);
    if (!margins.has(block)) margins.set(block, new Set());
    margins.get(block)!.add(key);
  }
  const ids = [...new Set([...parts.flatMap(p => p.blocks), ...margins.keys()])].sort();
  const sources = parts.map(p => p.source);
  const available = parts.map(p => new Set(p.blocks));
  for (const id of ids) {
    if (!/^-?\d+,-?\d+$/.test(id)) throw Error('Invalid area');
    const cells = new Map<string, Roads>();
    for (const [i, dir] of dirs.entries()) if (available[i]!.has(id)) await readBlock(dir, id, cells);
    for (const key of margins.get(id) ?? []) if (!cells.has(key)) cells.set(key, [[], [], [], []]);
    const entries: StreetIndex['tiles'] = {};
    let start = 0;
    const chunks: Buffer[] = [];
    for (const [key, roads] of [...cells].sort(([a], [b]) => a < b ? -1 : 1)) {
      const empty = !roads.slice(1).some(l => l.length);
      if (empty && !margins.get(id)?.has(key)) continue;
      const data = gzipSync(JSON.stringify(roads), { level: 6 });
      if (data.length > 1_000_000) throw Error('Oversized street cell ' + key);
      entries[key] = empty ? [data.length, digest(data), start, '', 0] : [data.length, digest(data), start, ''];
      start += data.length;
      chunks.push(data);
    }
    if (!chunks.length) continue;
    if (start > 24_000_000) throw Error('Oversized street block ' + id);
    const archive = Buffer.concat(chunks);
    const hash = digest(archive);
    for (const entry of Object.values(entries)) entry[3] = hash;
    const manifest = Buffer.from(JSON.stringify(entries));
    blocks[id] = digest(manifest);
    writeFileSync(join(folder, hash + '.bin'), archive);
    writeFileSync(join(folder, blocks[id] + '.json'), manifest);
    bytes += start;
    count += chunks.length;
  }
  if (!count) throw Error('No usable streets');
  const index = { date, sources, tiles: {}, blocks, count, bytes,
    attribution: '© OpenStreetMap contributors · https://www.openstreetmap.org/copyright',
    licence: 'ODbL 1.0 · https://opendatacommons.org/licenses/odbl/1-0/',
    extracts: 'https://download.geofabrik.de/' };
  writeFileSync(join(folder, 'index.next'), JSON.stringify(index));
  renameSync(join(folder, 'index.next'), join(folder, 'index.json'));
  return index;
}

if (process.argv[1] && import.meta.url === pathToFileURL(resolve(process.argv[1])).href) {
  const [cmd, dir, ...args] = process.argv.slice(2);
  if (cmd === 'partition' && dir && args.length === 4) {
    const p = await buildRegion(args[3]!, args[2]!, dir, args[0]!, args[1]!);
    console.log(p.source, p.date, p.blocks.length, 'areas');
  } else if (cmd === 'pack' && dir && args.length) {
    const p = await combineRegions(args, dir);
    console.log(p.sources, p.date, Object.keys(p.blocks).length, 'areas', p.count, 'cells', p.bytes, 'bytes');
  } else throw Error('partition DIR GB YYYY-MM-DD BORDER.poly WAYS.geojsonseq | pack OUT DIR [DIR ...]');
}
