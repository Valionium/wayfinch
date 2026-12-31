// Rebuild the additional route areas from the very same osmium exports used by
// the five country jobs. Run with Node 24, after the boundary checks have passed.
// node tools/build-pack-boundaries.mjs pipeline/work
import { createReadStream, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { createInterface } from 'node:readline';
import { zoneAt } from '../src/core/route/zones.ts';
import { PACK_JOBS } from '../pipeline/config.ts';
import { parseBoundaryLine } from '../pipeline/read-geojson.ts';
import { placeClock, STRAIT_LAT } from '../pipeline/zones.ts';
import { simplifyBoundaries } from './build-boundaries.mjs';

const root = process.argv[2];
if (!root) throw Error('Pass the folder with CC/bounds.geojsonseq for each pack');
const countries = ['GB', 'IE', 'ES', 'PT', 'IT'];

// Spain's territorial sea connects the mainland to Ceuta. Cut the shared
// polygon in the strait, so a rounded coastline cannot change a town's clock.
function acrossStrait(ring) {
  const sides = [[], []];
  let a = ring.at(-1);
  for (const b of ring) {
    if ((a[1] < STRAIT_LAT) !== (b[1] < STRAIT_LAT)) {
      const t = (STRAIT_LAT - a[1]) / (b[1] - a[1]);
      const cut = [a[0] + t * (b[0] - a[0]), STRAIT_LAT];
      for (const side of sides) side.push(cut);
    }
    sides[Number(b[1] < STRAIT_LAT)].push(b);
    a = b;
  }
  return sides.filter(part => part.length >= 3);
}

const raw = [];
for (const country of countries) {
  const input = createReadStream(join(root, country, 'bounds.geojsonseq'));
  const national = [];
  const nations = new Map();
  const keys = PACK_JOBS[country].subdivision?.iso2In ?? [];
  for await (const line of createInterface({ input, crlfDelay: Infinity })) {
    if (!line.includes('ISO3166-1') && !(keys.length && line.includes('ISO3166-2'))) continue;
    const area = parseBoundaryLine(line);
    if (area?.tags['ISO3166-1'] === country && area.tags.admin_level === '2') national.push(area);
    const key = area?.tags['ISO3166-2'];
    if (keys.includes(key) && area.tags.admin_level === '4') {
      if (nations.has(key)) throw Error('Duplicate boundary for ' + key);
      nations.set(key, area.rings);
    }
  }
  if (national.length !== 1) throw Error(country + ' needs exactly one national polygon');
  if (keys.length) {
    for (const holidayZone of keys) {
      const rings = nations.get(holidayZone);
      if (!rings?.length) throw Error('Missing boundary for ' + holidayZone);
      raw.push({ country, holidayZone, timeZone: placeClock(country, 0, 0), rings });
    }
    continue;
  }
  // The national multipolygons include offshore groups. Keep holes with
  // their group, and simplify common borders together before publishing.
  const groups = new Map();
  const outlines = national[0].rings;
  for (const ring of country === 'ES' ? outlines.flatMap(acrossStrait) : outlines) {
    const mid = i => ring.reduce((sum, p) => sum + p[i], 0) / ring.length;
    const clock = placeClock(country, mid(1), mid(0));
    if (!groups.has(clock)) groups.set(clock, []);
    groups.get(clock).push(ring);
  }
  for (const [timeZone, rings] of groups) raw.push({ country, holidayZone: country, timeZone, rings });
}

const file = {
  v: 1,
  source: 'National and regional boundaries: © OpenStreetMap contributors, ODbL 1.0, simplified from the Geofabrik extracts.',
  areas: simplifyBoundaries(raw, 0.001, 0.0007),
};
for (const country of countries) {
  const { inside, outside } = PACK_JOBS[country].sentinels;
  for (const [town, lat, lon, key] of inside) {
    const z = zoneAt(lat, lon, file);
    if (z?.country !== country || z.holidayZone !== key || z.timeZone !== placeClock(country, lat, lon)) throw Error('Wrong area or clock for ' + town);
  }
  for (const [town, lat, lon] of outside) {
    if (zoneAt(lat, lon, file)?.country === country) throw Error('Unexpected coverage for ' + town);
  }
}
writeFileSync(new URL('../public/data/additional-countries.v1.json', import.meta.url), JSON.stringify(file) + '\n');
for (const a of file.areas) console.log(a.country, a.timeZone, a.rings.length, 'rings');
