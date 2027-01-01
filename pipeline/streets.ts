// Standalone regional pilot. Input is osmium export -f geojsonseq of ways
// with highway/waterway tags. Only offer complete cells inside the extract.
import { createHash } from 'node:crypto';
import { createReadStream, mkdirSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { createInterface } from 'node:readline';
import { pathToFileURL } from 'node:url';
import { gzipSync } from 'node:zlib';
import type { Roads, StreetIndex } from '../src/core/route/street-map.ts';

type Point = [number, number];
export type Feature = { geometry: { type: string; coordinates: Point[] }; properties: Record<string, string> };

function layer({ highway, waterway, area }: Record<string, string>) {
  if (area === 'yes') return;
  if (waterway && /^(river|stream|canal)$/.test(waterway)) return 0;
  if (!highway) return;
  if (/^(path|footway|cycleway|pedestrian|track|bridleway|steps)$/.test(highway)) return 1;
  if (/^(service|living_street|unclassified|residential|road)$/.test(highway)) return 2;
  if (/^(motorway|trunk|primary|secondary|tertiary)(_link)?$/.test(highway)) return 3;
}

// Split segments at every grid crossing so a long way cannot leak geometry
// outside the requested tiles. Keep the two copies of a seam identical.
function cuts(a: number, b: number, scale: number) {
  const at: number[] = [];
  for (let k = Math.floor(Math.min(a, b) * scale) + 1; k < Math.max(a, b) * scale; k++)
    at.push((k / scale - a) / (b - a));
  return at;
}
const round = (n: number) => Number(n.toFixed(5));

export function streetGrid(west: number, south: number, east: number, north: number) {
  const grid = new Map<string, Roads>();
  for (let x = Math.ceil(west * 25); x < Math.floor(east * 25); x++) {
    for (let y = Math.ceil(south * 50); y < Math.floor(north * 50); y++) {
      grid.set(x + ',' + y, [[], [], [], []]);
    }
  }
  if (!grid.size) throw Error('No complete cells in bounds');
  function add(feature: Feature) {
    splitWay(feature, (key, kind, line) => grid.get(key)?.[kind]?.push(line));
  }
  return { add, grid };
}

// Emit a completed fragment before advancing to the next cell. The country
// builder streams these to disk, while the small pilot keeps them in memory.
export function splitWay({ properties, geometry }: Feature, write: (key: string, kind: number, line: Point[]) => void) {
  if (geometry.type !== 'LineString') return;
  const kind = layer(properties);
  if (kind === undefined) return;
  let previous = '';
  let points: Point[] = [];
  for (let i = 1; i < geometry.coordinates.length; i++) {
    const [x, y] = geometry.coordinates[i - 1]!, [toX, toY] = geometry.coordinates[i]!;
    const at = (t: number): Point => [round(y + (toY - y) * t), round(x + (toX - x) * t)];
    const times = [...cuts(x, toX, 25), ...cuts(y, toY, 50), 1].sort((a, b) => a - b);
    let start = 0;
    for (const end of times) {
      if (end === start) continue;
      const mid = (start + end) / 2;
      const key = Math.floor((x + (toX - x) * mid) * 25) + ',' +
        Math.floor((y + (toY - y) * mid) * 50);
      if (key !== previous) {
        if (previous) write(previous, kind, points);
        points = [at(start)];
      }
      points.push(at(end));
      previous = key;
      start = end;
    }
  }
  if (previous) write(previous, kind, points);
}

export async function buildStreets(input: string, out: string, date: string, bounds: number[]) {
  if (bounds.length !== 4 || !bounds.every(Number.isFinite) || !/^\d{4}-\d\d-\d\d$/.test(date))
    throw Error('Usage: node pipeline/streets.ts input.geojsonseq out YYYY-MM-DD west south east north');
  const { grid, add } = streetGrid(bounds[0]!, bounds[1]!, bounds[2]!, bounds[3]!);
  const index: StreetIndex = { date, tiles: {} };
  for await (const line of createInterface({ input: createReadStream(input) })) {
    if (line) add(JSON.parse(line.startsWith('\x1e') ? line.slice(1) : line) as Feature);
  }
  const folder = join(out, 'streets/v1');
  mkdirSync(folder, { recursive: true });
  for (const [key, roads] of grid) {
    if (!roads.slice(1).some(lines => lines.length)) continue;
    const bytes = gzipSync(JSON.stringify(roads), { level: 9 });
    const hash = createHash('sha256').update(bytes).digest('hex');
    writeFileSync(join(folder, hash + '.bin'), bytes);
    index.tiles[key] = [bytes.length, hash];
  }
  if (!Object.keys(index.tiles).length) throw Error('No street geometry');
  writeFileSync(join(folder, 'index.json'), JSON.stringify({ ...index,
    attribution: '© OpenStreetMap contributors · https://www.openstreetmap.org/copyright',
    licence: 'ODbL 1.0 · https://opendatacommons.org/licenses/odbl/1-0/',
  }));
  return index;
}

if (process.argv[1] && import.meta.url === pathToFileURL(resolve(process.argv[1])).href) {
  const [, , file, folder, date, ...bounds] = process.argv;
  const index = await buildStreets(file!, folder!, date!, bounds.map(Number));
  console.log(Object.keys(index.tiles).length + ' street cells');
}
