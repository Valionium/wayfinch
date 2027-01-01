import type { RoutePoint } from '../types.ts';
import { isSectionBreak } from './sections.ts';

// UK pilot. Cells are .04° longitude by .02° latitude. Sample every
// quarter-cell or less and include a margin on both sides of the line.
export function streetCells(points: RoutePoint[]): string[] {
  const keys = new Set<string>();
  for (const [i, b] of points.entries()) {
    const a = i && !isSectionBreak(points[i - 1]!, b) ? points[i - 1]! : b;
    const dx = (b.lon - a.lon) * 25, dy = (b.lat - a.lat) * 50;
    const steps = Math.max(1, Math.ceil(Math.max(Math.abs(dx), Math.abs(dy)) * 4));
    for (let j = 1; j <= steps; j++) {
      const x = a.lon * 25 + dx * j / steps, y = a.lat * 50 + dy * j / steps;
      for (let u = Math.floor(x - .5); u <= x + .5; u++)
        for (let v = Math.floor(y - .5); v <= y + .5; v++) keys.add(u + ',' + v);
      if (keys.size > 128) return [];
    }
  }
  return [...keys].sort();
}

export type StreetIndex = { date: string; tiles: Record<string, [number, string]> };
export function streetPlan(index: StreetIndex, keys: string[]) {
  if (!keys.length || !/^\d{4}-\d\d-\d\d$/.test(index.date)) return;
  let bytes = 0;
  const tiles: StreetIndex['tiles'] = {};
  for (const key of keys) {
    const item = index.tiles[key];
    if (!Array.isArray(item)) return;
    const [size, hash] = item;
    if (!Number.isInteger(size) || size <= 0 || size > 1_000_000 ||
      typeof hash !== 'string' || !/^[a-f0-9]{64}$/.test(hash)) return;
    tiles[key] = [size, hash];
    bytes += size;
  }
  if (bytes <= 12_000_000) return { date: index.date, tiles, bytes };
}

export type StreetPlan = NonNullable<ReturnType<typeof streetPlan>>;
// Water, paths, local roads, through roads. Each line is a sequence of
// [latitude, longitude] pairs, directly usable by the existing map.
export type Roads = [number, number][][][];
