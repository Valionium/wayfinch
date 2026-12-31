// node pipeline/country.ts <cc> --built-on YYYY-MM-DD [--work-dir dir] [--out-dir dir]
// Runs on Linux with osmium-tool. Every command goes through execFile, never through a shell string.
import { execFile } from 'node:child_process';
import { createHash } from 'node:crypto';
import { createReadStream, existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { promisify } from 'node:util';
import { BoundaryIndex } from './boundaries.ts';
import { classifyCountry } from './classify-country.ts';
import { PACK_JOBS, SETTINGS } from './config.ts';
import { writeCountryOutput } from './country-output.ts';
import { CURL_LIMITS, FRANCE_CURL_LIMITS, curlArgs, downloadResumable, resolveExtract, smallLimits } from './download.ts';
import { boundaryFilterArgs, boundaryLevelArgs, mergeExtractArgs, placeFilterArgs } from './filters.ts';
import { readBoundaries, readObjects } from './read-geojson.ts';
import { missingBorderGeometry } from './spanish-boundary.ts';
import { checkSentinels, describeBoundaries, franceNationalFromRegions, makeZoneOf } from './zones.ts';
import { PACK_CODES } from '../src/core/places/countries.ts';
import type { CountryCode } from '../src/core/places/countries.ts';

const run = promisify(execFile);
const USER_AGENT = 'wayfinch-place-packs (github.com/Valionium/wayfinch)';
const BOUNDARY_CELL_DEG = 0.1;

async function sh(command: string, args: string[]): Promise<string> {
  const { stdout } = await run(command, args, { maxBuffer: 64 * 1024 * 1024 });
  return stdout.trim();
}

async function md5(file: string): Promise<string> {
  const hash = createHash('md5');
  for await (const chunk of createReadStream(file)) hash.update(chunk as Buffer);
  return hash.digest('hex');
}

function arg(name: string): string | undefined {
  const i = process.argv.indexOf(name);
  return i >= 0 ? process.argv[i + 1] : undefined;
}

async function main(): Promise<number> {
  const cc = process.argv[2] as CountryCode;
  const builtOn = arg('--built-on');
  if (!PACK_CODES.includes(cc) || !builtOn || !/^\d{4}-\d{2}-\d{2}$/.test(builtOn)) {
    console.error('usage: node pipeline/country.ts <country code> --built-on YYYY-MM-DD');
    return 1;
  }
  const job = PACK_JOBS[cc];
  const work = path.resolve(arg('--work-dir') ?? `pipeline/work/${cc}`);
  const outDir = path.resolve(arg('--out-dir') ?? 'pipeline/out');
  rmSync(work, { recursive: true, force: true });
  mkdirSync(work, { recursive: true });
  mkdirSync(outDir, { recursive: true });
  const f = (name: string): string => path.join(work, name);
  const stamp = (label: string, since: number): void => console.log(`${cc} ${label}: ${Math.round((Date.now() - since) / 1000)} s`);

  // Resolve the source before downloading either file so the extract and its checksum come from the same origin.
  // If they disagree, the pair is tried once more.
  const small = curlArgs(USER_AGENT, smallLimits(cc));
  const downloadLimits = cc === 'FR' ? FRANCE_CURL_LIMITS : CURL_LIMITS;
  let t = Date.now();
  const lookup = (url: string) => sh('curl', [...small, '--head', '-o', '/dev/null', '-w', '%{url_effective}', url]);
  const get = (region: string, file: string) => resolveExtract(region, lookup, async source => {
    // A mirror is a different snapshot. Only resume partial bytes from the same source.
    rmSync(file, { force: true });
    rmSync(file + '.md5', { force: true });
    let expected = ''; let actual = '';
    for (let attempt = 1; attempt <= 2; attempt++) {
      await sh('curl', [...small, '-o', file + '.md5', source.checksumUrl]);
      expected = (readFileSync(file + '.md5', 'utf8').trim().split(/\s+/)[0] ?? '').toLowerCase();
      if (!/^[0-9a-f]{32}$/.test(expected)) throw new Error(`${cc}: the source did not provide a valid MD5 checksum`);
      console.log(`${cc} downloading ${source.url} (stall limit ${downloadLimits.stallSeconds} s, ${downloadLimits.attemptSeconds} s per attempt)`);
      await downloadResumable(source.url, file, USER_AGENT, downloadLimits);   // continues a cut-off download; a damaged file is dropped below
      actual = await md5(file);
      if (expected === actual) break;
      console.error(`${cc}: attempt ${attempt}: checksum ${actual}, expected ${expected}`);
      if (Date.now() - t > 45 * 60_000) break;                  // a second full round would not fit in the step's time limit
      rmSync(file, { force: true });                     // never resume onto a file that failed its checksum
    }
    if (expected !== actual) throw new Error(`${cc}: the download is damaged (checksum ${actual}, expected ${expected})`);
  });
  const replication = (file: string) => sh('osmium', ['fileinfo', '-g', 'header.option.osmosis_replication_timestamp', file]);
  const input = f('in.pbf');
  const base = job.supplement ? f('base.pbf') : input;
  const extract = await get(job.geofabrik, base);
  const at = await replication(base);
  if (job.supplement) {
    const second = f('supplement.pbf');
    await get(job.supplement, second);
    await sh('osmium', mergeExtractArgs(base, second, input, at, await replication(second)));
    rmSync(base);
    rmSync(second);
  }
  stamp('download', t);

  const sourceDate = at.slice(0, 10);
  if (!/^\d{4}-\d{2}-\d{2}$/.test(sourceDate)) { console.error(`${cc}: the file has no source date`); return 1; }

  t = Date.now();
  await sh('osmium', ['tags-filter', f('in.pbf'), ...placeFilterArgs(), '-o', f('places.pbf'), '--overwrite']);
  await sh('osmium', ['tags-filter', f('in.pbf'), ...boundaryFilterArgs(), '-o', f('admin.pbf'), '--overwrite']);
  await sh('osmium', ['tags-filter', f('admin.pbf'), ...boundaryLevelArgs(), '-o', f('bounds.pbf'), '--overwrite']);
  rmSync(f('in.pbf'));                                   // the disk is tight for France
  rmSync(f('admin.pbf'));
  if (cc === 'ES') {
    const relation = await sh('osmium', ['getid', f('bounds.pbf'), 'r1311341', '-f', 'opl']);
    const ids = await sh('osmium', ['cat', f('bounds.pbf'), '-f', 'ids']);
    const missing = missingBorderGeometry(relation, ids, readFileSync(new URL('./spain-outer.opl', import.meta.url), 'utf8'));
    if (missing) {
      writeFileSync(f('missing.opl'), missing);
      await sh('osmium', ['merge', f('bounds.pbf'), f('missing.opl'), '-o', f('complete.pbf')]);
    }
  }
  for (const name of ['places', 'bounds']) {
    const file = name === 'bounds' && existsSync(f('complete.pbf')) ? f('complete.pbf') : f(`${name}.pbf`);
    await sh('osmium', ['export', '-f', 'geojsonseq', '-x', 'print_record_separator=false', '--add-unique-id=type_id', '--overwrite', '-o', f(`${name}.geojsonseq`), file]);
  }
  stamp('filter and export', t);

  t = Date.now();
  const features = await readBoundaries(createReadStream(f('bounds.geojsonseq')));
  const index = new BoundaryIndex(features, BOUNDARY_CELL_DEG);
  const national = extract.metropolitanRegions ? franceNationalFromRegions(features) : job.national;
  const zoneOf = makeZoneOf({ ...job, national }, cc, index);
  const problems = checkSentinels(job, zoneOf);
  if (problems.length > 0) {
    // What the boundary file really holds.
    for (const type of ['Point', 'LineString', 'Polygon', 'MultiPolygon']) {
      console.error(type, await sh('grep', ['-c', '-F', `"geometry":{"type":"${type}"`, f('bounds.geojsonseq')]).catch(() => '0'));
    }
    console.error(await sh('grep', ['-m', '3', '-o', '-E', '^.{0,100}"MultiPolygon"', f('bounds.geojsonseq')]).catch(() => 'none'));
    console.error(await sh("grep", ["-m", "3", "-o", "-E", "\]\]\]\]\},\"properties\":.{0,250}", f("bounds.geojsonseq")]).catch(() => "none"));
    console.error(`${cc}: boundary check failed:\n  ${problems.join('\n  ')}\nboundaries in the extract:\n  ${describeBoundaries(features).join('\n  ')}`);
    return 2;
  }
  const out = await classifyCountry(readObjects(createReadStream(f('places.geojsonseq'))), zoneOf, cc, sourceDate, { builtOn, drinkPlaces: SETTINGS.drinkPlaces, settlementAltNames: SETTINGS.settlementAltNames });
  await writeCountryOutput(path.join(outDir, `country-${cc}.json.gz`), out);
  stamp('classify', t);
  console.log(`${cc} done: source ${sourceDate}, ${out.places.length} places, ${out.roofs.length} roofs, ${out.rescuePoints.length} rescue points`);
  return 0;
}

process.exitCode = await main().catch((e: unknown) => { console.error(e instanceof Error ? e.message : String(e)); return 1; });
