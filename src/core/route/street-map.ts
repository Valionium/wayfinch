import type { RoutePoint } from '../types.ts';
import { isSectionBreak } from './sections.ts';

// Cells are .04° longitude by .02° latitude. Sample every
// quarter-cell or less and include a margin on both sides of the line.
export function streetCells(points: RoutePoint[], margin = .5): string[] {
  const keys = new Set<string>();
  for (const [i, b] of points.entries()) {
    const a = i && !isSectionBreak(points[i - 1]!, b) ? points[i - 1]! : b;
    const dx = (b.lon - a.lon) * 25, dy = (b.lat - a.lat) * 50;
    const steps = Math.max(1, Math.ceil(Math.max(Math.abs(dx), Math.abs(dy)) * 4));
    for (let j = 1; j <= steps; j++) {
      const x = a.lon * 25 + dx * j / steps, y = a.lat * 50 + dy * j / steps;
      for (let u = Math.floor(x - margin); u <= x + margin; u++)
        for (let v = Math.floor(y - margin); v <= y + margin; v++) keys.add(u + ',' + v);
      if (keys.size > 128) return [];
    }
  }
  return [...keys].sort();
}

// A block contains 8 × 8 cells. Floor division matters west of Greenwich.
export const streetBlock = (key: string) => key.split(',').map(n => Math.floor(+n / 8)).join(',');
export const streetHash = (s: unknown) => typeof s === 'string' && /^[a-f0-9]{64}$/.test(s);
// The original pilot stores each cell on its own. Regional packs add the
// cell's byte offset and the immutable archive containing that range.
// The optional zero marks a verified, roadless margin. It can never
// establish coverage for a cell containing the track itself.
type Entry = [number, string] | [number, string, number, string, 0?];
export type StreetIndex = { date: string; tiles: Record<string, Entry>; blocks?: Record<string, string> };
export function streetPlan(index: StreetIndex, keys: string[], track = keys) {
  if (!keys.length || keys.length > 128 || !/^\d{4}-\d\d-\d\d$/.test(index.date)) return;
  let bytes = 0;
  const tiles: StreetIndex['tiles'] = {};
  for (const key of keys) {
    const item = index.tiles[key];
    if (!Array.isArray(item)) return;
    const [size, hash, offset, file] = item;
    if (!Number.isInteger(size) || size <= 0 || size > 1_000_000 || !streetHash(hash)) return;
    if (item.length !== 2 && ((item.length !== 4 && !(item.length === 5 && item[4] === 0)) || !streetHash(file) ||
      offset === undefined || !Number.isInteger(offset) || offset < 0 || offset + size > 64_000_000)) return;
    tiles[key] = item;
    bytes += size;
  }
  if (bytes <= 12_000_000 && track.length && track.every(k => tiles[k] && tiles[k][4] !== 0))
    return { date: index.date, tiles, bytes };
}

export type StreetPlan = NonNullable<ReturnType<typeof streetPlan>>;
// Water, paths, local roads, through roads. Each line is a sequence of
// [latitude, longitude] pairs, directly usable by the existing map.
export type Roads = [number, number][][][];
