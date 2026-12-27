import { execFileSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { expect, test } from 'vitest';

const plan = (...args: string[]) => JSON.parse(execFileSync(process.execPath, ['tools/weekly.mjs', '--plan', ...args], { encoding: 'utf8' }));

test('[HON-SIM-SEED] weekly stress keeps its seed, repeats both layouts and measures performance separately', () => {
  const quick = plan();
  const full = plan('--full');
  expect(quick.seed).toBe(full.seed);
  expect(quick.repeat).toBe(1);
  expect(full.repeat).toBe(20);
  expect(full.count).toBe(10_000);
  expect(full.groups.map((g: { project: string }) => g.project)).toEqual(['app-phone', 'app-laptop', 'app-budgets']);
  expect(full.groups[0].specs).toContain('app-route-races.spec.ts');
  for (const group of full.groups.slice(0, 2)) {
    expect(group.specs).toEqual(expect.arrayContaining([
      'app-gpx-progress.spec.ts', 'app-offline-overview.spec.ts', 'app-action-notices.spec.ts',
    ]));
  }
  expect(full.groups.at(-1).repeat).toBe(1);
});

test('[DEP-TRIGGERS] weekly tests can read the checkout and never deploy', () => {
  const yaml = readFileSync('.github/workflows/weekly.yml', 'utf8');
  expect(yaml).toContain('schedule:');
  expect(yaml).toContain('contents: read');
  expect(yaml).toContain('npm run weekly -- --full');
  expect(yaml).not.toMatch(/wrangler|secrets\.|: write|environment:/);
});
