// Build a local copy with only the data origin changed. Serve the regional
// archive beside the app, outside the precache, just like the real data host.
import { copyFileSync, mkdirSync, mkdtempSync, readFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { buildDist, runVite } from './build.mjs';
import { startCfLike } from '../tests/e2e/server/cf-like.mjs';

const source = join(process.argv.find(arg => arg.startsWith('--source='))?.slice(9) || 'pipeline/out/uk-pilot', 'streets/v1');
const config = JSON.parse(readFileSync('build.config.json', 'utf8'));
const index = JSON.parse(readFileSync(join(source, 'index.json'), 'utf8'));
if (!Object.keys(index.blocks ?? index.tiles).length) throw Error('Generate the local street files first.');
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
console.log(dir);
if (process.argv.includes('--build-only')) {
  // Only copy files referenced by this edition. An earlier build may have
  // left other immutable files in the same data directory.
  const target = join(dir, 'streets/v1');
  mkdirSync(target, { recursive: true });
  const files = new Set();
  function copy(hash, ext) {
    if (!/^[a-f0-9]{64}$/.test(hash)) throw Error('Invalid street file name');
    const file = hash + ext;
    if (!files.has(file)) copyFileSync(join(source, file), join(target, file));
    files.add(file);
  }
  for (const [, hash] of Object.values(index.tiles)) copy(hash, '.bin');
  for (const block of Object.values(index.blocks ?? {})) {
    copy(block, '.json');
    for (const entry of Object.values(JSON.parse(readFileSync(join(source, block + '.json'), 'utf8'))))
      copy(entry[3], '.bin');
  }
  copyFileSync(join(source, 'index.json'), join(target, 'index.json'));
} else {
  const server = await startCfLike({ dir, streetDir: source });
  console.log('Open ' + server.origin + '/#/trip and import a GPX in the test area. Stop with Ctrl+C.');
}
