import { readFileSync } from 'node:fs';
import { expect, test } from 'vitest';
import shortlink from '../../../tools/address/redirect.ts';

const config = (file: string) => JSON.parse(readFileSync(new URL('../../../' + file, import.meta.url), 'utf8').replace(/^\s*\/\/.*$/gm, ''));

test('[APP-DOMAIN] keep the original worker online and keep the website independent', () => {
  expect(config('wrangler.jsonc')).toMatchObject({
    name: 'load-check', workers_dev: true, routes: [{ pattern: 'app.wayfinch.app', custom_domain: true }],
  });
  expect(config('tools/address/wrangler.jsonc')).toMatchObject({
    workers_dev: false, routes: [{ pattern: 'wayfinch.app', custom_domain: true }],
  });
});

test('[APP-DOMAIN] the short link never forwards a query or redirects to a supplied host', async () => {
  for (const [path, destination] of [
    ['/app', 'https://app.wayfinch.app/'], ['/app/?bike=private', 'https://app.wayfinch.app/'],
    ['/de/hilfe/', 'https://www.wayfinch.app/de/hilfe/'], ['//outside.example/x', 'https://www.wayfinch.app//outside.example/x'],
    ['/application', 'https://www.wayfinch.app/application'], ['/', 'https://www.wayfinch.app/'],
  ] as const) {
    for (const method of ['GET', 'HEAD']) {
      const r = shortlink.fetch(new Request('https://wayfinch.app' + path, { method }));
      expect(r.status).toBe(302);
      expect(r.headers.get('Location')).toBe(destination);
      expect(r.headers.get('Referrer-Policy')).toBe('no-referrer');
      expect(await r.text()).toBe('');
    }
  }
  expect(shortlink.fetch(new Request('https://wayfinch.app/app', { method: 'POST' })).status).toBe(405);
});
