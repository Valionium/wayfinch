// The bundled boundary file: served by the site, precached with the launch, used during preparation and for local diary maps.
import { zoneAt } from '../core/route/zones.ts';
export { routeZones } from '../core/route/zones.ts';
import type { BoundaryFile, Zone } from '../core/route/zones.ts';

export const BOUNDARY_PATH = '/data/boundaries.v1.json';
const EXTRA = '/data/additional-countries.v1.json';

const isCoord = (c: unknown): boolean => Array.isArray(c) && c.length === 2 && c.every((x) => typeof x === 'number' && Number.isFinite(x));

function knownZone(name: unknown): boolean {
  if (typeof name !== 'string') return false;
  try {
    new Intl.DateTimeFormat('en', { timeZone: name });
    return true;
  } catch {
    return false;
  }
}

function usableFile(raw: unknown): raw is BoundaryFile {
  const f = raw as Partial<BoundaryFile> | null;
  return typeof f === 'object' && f !== null && f.v === 1 && typeof f.source === 'string' && Array.isArray(f.areas) && f.areas.length > 0
    && f.areas.every((a) => typeof a.country === 'string' && typeof a.holidayZone === 'string' && knownZone(a.timeZone)
      && Array.isArray(a.rings) && a.rings.every((r) => Array.isArray(r) && r.every(isCoord)));
}

/** Refresh this stretch's `deps.zoneAt`: the zone of a point from the bundled file, null outside the first countries (area XX). */
export async function loadZoneAt(fetcher: typeof fetch): Promise<(lat: number, lon: number) => Zone | null> {
  const file = await loadCoverage(fetcher);
  return (lat, lon) => zoneAt(lat, lon, file);
}

// Release transport only. Reconstruct the original ring before the same
// checks and spatial index as the unpacked file from development or an old cache.
function unpackRing(row: unknown): number[][] {
  const invalid = () => { throw new Error('boundary file: damaged ring'); };
  if (!Array.isArray(row) || row.length !== 2 || !Number.isInteger(row[0]) || row[0] < 3 || typeof row[1] !== 'string')
    return invalid();
  const text: string = row[1];
  let pos = 0;
  function delta(): number {
    let n = 0;
    for (let shift = 0; shift <= 15; shift += 5) {
      const code = text.charCodeAt(pos++) - 63;
      if (!(code >= 0 && code < 64)) return invalid();
      n += (code & 31) << shift;
      if (code < 32) return n & 1 ? ~(n >> 1) : n >> 1;
    }
    return invalid();
  }
  const points: number[][] = [];
  let lon = 0, lat = 0;
  while (pos < text.length) {
    lon += delta();
    lat += delta();
    if (Math.abs(lon) > 180000 || Math.abs(lat) > 90000) return invalid();
    points.push([lon / 1000, lat / 1000]);
  }
  return points.length === row[0] ? points : invalid();
}

export async function loadBoundaries(fetcher: typeof fetch, path = BOUNDARY_PATH): Promise<BoundaryFile> {
  const answer = await fetcher(path);
  if (!answer.ok) throw new Error(`boundary file: http-${answer.status}`);
  const raw: unknown = await answer.json();
  if (raw && typeof raw === 'object' && 'encoding' in raw) {
    if (raw.encoding !== 'polyline3' || !('areas' in raw) || !Array.isArray(raw.areas))
      throw new Error('boundary file: unknown encoding');
    for (const area of raw.areas) area.rings = area.rings.map(unpackRing);
    Reflect.deleteProperty(raw, 'encoding');
  }
  if (!usableFile(raw)) throw new Error('boundary file: not readable');
  return raw;
}

// Keep the verified first-release file independent. Its last area is the
// outside mask, so real countries must be looked up before it.
export async function loadCoverage(fetcher: typeof fetch, original = loadBoundaries(fetcher)): Promise<BoundaryFile> {
  const [base, extra] = await Promise.all([original, loadBoundaries(fetcher, EXTRA).catch(() => null)]);
  if (extra && !extra.areas.some(a => a.country === 'XX')) {
    // A previous lookup may have cached an index for the original object.
    const areas = base.areas.slice();
    areas.splice(-1, 0, ...extra.areas);
    return { ...base, areas, source: base.source + ' ' + extra.source };
  }
  return base;
}
