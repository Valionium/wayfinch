// Build a local copy with only the data origin changed. Serve the regional
// archive beside the app, outside the precache, just like the real data host.
import { copyFileSync, mkdirSync, mkdtempSync, readFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { buildDist, runVite } from './build.mjs';
import { startCfLike } from '../tests/e2e/server/cf-like.mjs';

const source = 'pipeline/out/uk-pilot/streets/v1';
const config = JSON.parse(readFileSync('build.config.json', 'utf8'));
const index = JSON.parse(readFileSync(join(source, 'index.json'), 'utf8'));
if (!Object.keys(index.tiles).length) throw Error('Generate the local street files first.');
const dir = mkdtempSync(join(tmpdir(), 'wf-street-site-'));
await buildDist({
  out: dir, launch: true,
  vite: out => runVite(out, { plugins: [{
    name: 'local-street-data', enforce: 'pre',
    load(id) {
      if (id.endsWith('/build.config.json')) return JSON.stringify({ ...config, dataOrigin: '' });
    },
  }] }),
});
// A smaller second extract may leave older immutable files on disk.
// Only serve the cells that belong to this version of the pilot.
const target = join(dir, 'streets/v1');
mkdirSync(target, { recursive: true });
for (const [, hash] of Object.values(index.tiles)) {
  if (!/^[a-f0-9]{64}$/.test(hash)) throw Error('Invalid street file name');
  copyFileSync(join(source, hash + '.bin'), join(target, hash + '.bin'));
}
copyFileSync(join(source, 'index.json'), join(target, 'index.json'));
console.log(dir);
if (!process.argv.includes('--build-only')) {
  const server = await startCfLike({ dir });
  console.log('Open ' + server.origin + '/#/trip and import a GPX in the test area. Stop with Ctrl+C.');
}
