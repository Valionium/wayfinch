// Read-only, for the two activation stages. Does not contact a Cloudflare account.
import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import assert from 'node:assert/strict';

const original = 'https://load-check.valentin-hopstein.workers.dev';
const app = 'https://app.wayfinch.app';
const site = 'https://www.wayfinch.app';
const apex = 'https://wayfinch.app';
const local = JSON.parse(readFileSync(resolve(process.argv[2] || 'dist/build.json'), 'utf8'));
const get = async (url) => {
  const response = await fetch(url, { signal: AbortSignal.timeout(15000), redirect: 'manual', headers: { 'cache-control': 'no-cache' } });
  assert.equal(response.status, 200, url);
  return Buffer.from(await response.arrayBuffer());
};
for (const origin of [original, app]) {
  const live = JSON.parse((await get(origin + '/build.json')).toString());
  assert.deepEqual(live, local, 'Unexpected build on ' + origin);
  for (const p of ['/', '/offline-worker.js', '/manifest.webmanifest', '/.well-known/assetlinks.json', '/tools/feedback/', '/tools/bags/']) {
    const bytes = await get(origin + p);
    assert.equal(createHash('sha256').update(bytes).digest('hex'), local.files[p], 'File mismatch at ' + origin + p);
    if (p.endsWith('assetlinks.json')) {
      const statements = JSON.parse(bytes.toString());
      assert.ok(statements.some(s => s.target?.package_name === 'de.hopstein.wayfinch' &&
        s.target.sha256_cert_fingerprints?.length && s.relation.includes('delegate_permission/common.handle_all_urls')));
    }
  }
  console.log(origin, 'matches local build');
}
if (process.argv.includes('--links')) {
  for (const [source, target] of [[apex + '/', site + '/'], [apex + '/app', app + '/'], [apex + '/app/', app + '/'], [site + '/app', app + '/'], [site + '/app/', app + '/']]) {
    const res = await fetch(source, { redirect: 'manual', signal: AbortSignal.timeout(15000) });
    assert.equal(res.status, 302, source);
    assert.equal(res.headers.get('location'), target, source);
  }
  for (const path of ['/en/help/backup/', '/de/hilfe/datensicherung/']) {
    const html = (await get(site + path)).toString();
    for (const origin of [app, original]) assert.ok(html.includes('href="' + origin + '/#/you?transfer"'), path);
  }
  console.log('Both short links and both migration guides verified.');
}
