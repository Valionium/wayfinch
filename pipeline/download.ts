import { spawn } from 'node:child_process';
import { existsSync, rmSync, statSync } from 'node:fs';
import { COUNTRY_CODES, type CountryCode } from '../src/core/places/countries.ts';
// How the pipeline calls curl. A download that goes silent must end with an error and be retried, not wait for the job limit:
// on 31 Oct the France job sat in one curl for two hours until GitHub cancelled the job.
export type CurlLimits = {
  connectSeconds: number;         // time allowed to connect
  stallSeconds: number;           // a transfer slower than stallBytesPerSecond for this long counts as stalled
  stallBytesPerSecond: number;
  attemptSeconds: number;         // upper limit of one attempt, however slowly it goes on
  retries: number;                // further attempts after the first one
  retryDelaySeconds: number;
};

// The default allows three 30-minute attempts and two 30-second delays.
export const CURL_LIMITS: CurlLimits = { connectSeconds: 30, stallSeconds: 60, stallBytesPerSecond: 100_000, attemptSeconds: 1800, retries: 2, retryDelaySeconds: 30 };

// France took longer than the default budget on the hosted runner.
export const FRANCE_CURL_LIMITS: CurlLimits = { ...CURL_LIMITS, attemptSeconds: 2700 };

/** --retry-all-errors is what makes curl try again after a timeout (exit code 28). */
export function curlArgs(userAgent: string, limits: CurlLimits = CURL_LIMITS): string[] {
  return [
    '--fail', '--location', '--proto-redir', '=https',
    '--retry', String(limits.retries), '--retry-delay', String(limits.retryDelaySeconds), '--retry-all-errors',
    '--connect-timeout', String(limits.connectSeconds),
    '--speed-limit', String(limits.stallBytesPerSecond), '--speed-time', String(limits.stallSeconds),
    '--max-time', String(limits.attemptSeconds),
    '--user-agent', userAgent, '--silent', '--show-error',
  ];
}

type ExtractFiles = { url: string; checksumUrl: string; metropolitanRegions?: true };

// Only verified national extracts. The checksum uses the stable filename even when the data URL ends in -latest.
const OSM_FRANCE = new Map([
  ['europe/austria', 'austria'],
  ['europe/czech-republic', 'czech_republic'],
  ['europe/france', 'france'],
  ['europe/poland', 'poland'],
]);

type Lookup = (url: string) => Promise<string>;
function geofabrikPair(url: string): ExtractFiles {
  if (!/^https:\/\/\S+\.osm\.pbf$/.test(url)) throw new Error(`unexpected download address ${url}`);
  return { url, checksumUrl: `${url}.md5` };
}

async function alternative(geofabrik: string, lookup: Lookup, error: unknown): Promise<ExtractFiles> {
  const name = OSM_FRANCE.get(geofabrik);
  if (name) {
    console.warn(`Geofabrik ${geofabrik} unavailable. Trying the OpenStreetMap France extract.`);
    const base = `https://download.openstreetmap.fr/extracts/europe/${name}`;
    const latest = `${base}-latest.osm.pbf`;
    const url = await lookup(latest);
    if (url !== latest && url !== `${base}.osm.pbf`) throw new Error(`unexpected OSM France download address ${url}`);
    return { url, checksumUrl: `${base}.osm.pbf.md5`, ...(name === 'france' && { metropolitanRegions: true }) };
  }
  if (geofabrik !== 'europe/germany') throw error;
  console.warn('Geofabrik Germany unavailable. Trying the GWDG mirror.');
  return geofabrikPair(await lookup('https://ftp.gwdg.de/pub/misc/openstreetmap/download.geofabrik.de/germany-latest.osm.pbf'));
}

// curl exit codes for failed connections, partial transfers, HTTP errors, timeouts and broken streams.
const NETWORK_ERRORS = new Set([5, 6, 7, 16, 18, 22, 28, 35, 52, 55, 56, 92]);

/** Resolve the extract and its publisher's checksum as a pair. Switch at most once, even if HEAD worked but GET failed. */
export async function resolveExtract(geofabrik: string, lookup: Lookup, receive?: (files: ExtractFiles) => Promise<void>): Promise<ExtractFiles> {
  const start = Date.now();
  let url: string;
  try {
    url = await lookup(`https://download.geofabrik.de/${geofabrik}-latest.osm.pbf`);
  } catch (error) {
    const mirror = await alternative(geofabrik, lookup, error);
    await receive?.(mirror);
    return mirror;
  }
  const primary = geofabrikPair(url);
  try {
    await receive?.(primary);
    return primary;
  } catch (error) {
    // Keep the remaining step time for processing. Never switch on a corrupt checksum or a local error.
    if (Date.now() - start > 5 * 60_000 || !(error instanceof Error && 'code' in error &&
        typeof error.code === 'number' && NETWORK_ERRORS.has(error.code))) throw error;
    const mirror = await alternative(geofabrik, lookup, error);
    await receive?.(mirror);
    return mirror;
  }
}

/** The small address lookup and the checksum file: same rules, but a short time limit. */
export const SMALL_LIMITS: CurlLimits = { ...CURL_LIMITS, attemptSeconds: 120 };

/** Separate the country jobs' retries after a shared outage. Keep the large resumable download's budget intact. */
export function smallLimits(country: CountryCode): CurlLimits {
  return { ...SMALL_LIMITS, retryDelaySeconds: SMALL_LIMITS.retryDelaySeconds + 2 * COUNTRY_CODES.indexOf(country) };
}

/**
 * The big download. Each attempt continues the partial file (`-C -`) instead of starting again: on 2 Nov the France file
 * (5.1 GB) reached 4.3 to 4.7 GB in each of three 30-minute attempts and every one of them was thrown away. A stalled or
 * slow attempt still ends with an error at its limit. Curl's own retry is
 * off here, because the loop below decides whether to continue or to start from nothing.
 * Exit 33 (the server does not do ranges) and 36 (bad resume offset) delete the partial file and start again.
 */
export async function downloadResumable(url: string, dest: string, userAgent: string, limits: CurlLimits = CURL_LIMITS): Promise<void> {
  const attempts = limits.retries + 1;
  const args = [...curlArgs(userAgent, { ...limits, retries: 0 }), '-C', '-', '-o', dest, url];
  let last = '';
  let lastCode = 0;
  for (let attempt = 1; attempt <= attempts; attempt++) {
    const { code, stderr } = await runCurl(args);
    if (code === 0) return;
    lastCode = code;
    last = stderr.trim().split('\n').pop() ?? `curl exit ${code}`;
    if (code === 33 || code === 36) rmSync(dest, { force: true });
    console.error(`download attempt ${attempt} of ${attempts} failed (exit ${code}${existsSync(dest) ? `, ${statSync(dest).size} bytes kept` : ''}): ${last}`);
    if (attempt < attempts) await new Promise((r) => setTimeout(r, limits.retryDelaySeconds * 1000));
  }
  throw Object.assign(new Error(`download failed after ${attempts} attempts: ${last}`), { code: lastCode });
}

function runCurl(args: string[]): Promise<{ code: number; stderr: string }> {
  return new Promise((resolve) => {
    const child = spawn('curl', args, { stdio: ['ignore', 'ignore', 'pipe'] });
    let stderr = '';
    child.stderr.on('data', (d: Buffer) => { stderr += d.toString(); });
    child.on('error', (e) => resolve({ code: 127, stderr: e.message }));
    child.on('close', (code) => resolve({ code: code ?? 1, stderr }));
  });
}
