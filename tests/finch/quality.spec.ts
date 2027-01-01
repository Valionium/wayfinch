import { expect, test } from '@playwright/test';
import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { removeBuilds, siteFor } from '../e2e/helpers.ts';
import { cases } from './questions.ts';
import { collect, type Row } from './collect.ts';
import { report } from './report.ts';
import type { Fixture } from './rules.ts';

test.afterAll(() => removeBuilds());

test('[FINCH-KNOW] measure offline answers in the production dialog', async ({ browser }) => {
  test.setTimeout(20 * 60_000);
  const dataset = process.env.FINCH_SET ?? 'main';
  if (dataset !== 'main' && dataset !== 'control' && dataset !== 'sample') throw Error('Use FINCH_SET=main, control or sample');
  const prompts = dataset === 'sample' ? (await import('./sample.ts')).sample :
    dataset === 'control' ? (await import('./control.ts')).control : cases;
  expect(prompts).toHaveLength({ main: 4000, control: 200, sample: 120 }[dataset]);
  const site = await siteFor(true);
  const build = createHash('sha256').update(readFileSync(join(site, 'build.json'))).digest('hex');
  const rows: Row[] = [];
  const fixtures: Record<string, Fixture> = {};
  for (const lang of ['de', 'en'] as const) for (const kind of ['route', 'storm']) {
    const subset = prompts.filter(q => q.lang === lang && (q.goal === 'storm') === (kind === 'storm'));
    const page = await browser.newPage({ viewport: { width: 360, height: 720 }, timezoneId: 'Europe/Berlin' });
    try {
      const result = await collect(page, lang, subset);
      if (fixtures[kind]) expect(result.fixture).toEqual(fixtures[kind]);
      fixtures[kind] = result.fixture;
      rows.push(...result.rows);
    } finally { await page.close(); }
  }
  expect(rows.map(r => r.id).sort()).toEqual(prompts.map(p => p.id).sort());
  report({ dataset, build, browser: browser.version(), fixtures, rows });
});
