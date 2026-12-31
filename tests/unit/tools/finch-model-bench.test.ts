import { test, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import { compare, settings, models, timings } from '../../../tools/finch-model-bench.ts';

test('[FINCH-MODEL] default lab uses no weights, remote and unknown options fail before launch', async () => {
  expect(settings([])).toEqual({ browser: 'chromium', weights: undefined });
  expect(settings(['--browser', 'webkit', '--weights', 'local model.gguf'])).toEqual({
    browser: 'webkit', weights: 'local model.gguf',
  });
  for (const flags of [['--weights'], ['--online'], ['--browser', 'unknown'],
    ['--weights', 'https://example.com/q.gguf'], ['--weights', '\\\\host\\x.gguf']])
    expect(() => settings(flags)).toThrow();
  await expect(compare(['--weights', 'package.json'])).rejects.toThrow(/SHA-256/);
});

test('[FINCH-MODEL] each size uses a distinct checksum, Standard matches the shipped installer', () => {
  const sums = Object.values(models);
  expect(sums).toHaveLength(3);
  expect(new Set(sums).size).toBe(3);
  for (const s of sums) expect(s).toMatch(/^[a-f0-9]{64}$/);
  expect(readFileSync('src/ui/finch/model.ts', 'utf8')).toContain(Buffer.from(models.Standard, 'hex').toString('base64'));
});

test('[FINCH-MODEL] timing summaries preserve missing runs and use nearest ranks', () => {
  expect(timings([])).toBeNull();
  const raw = [100, 1, 5, 2, 3];
  expect(timings(raw)).toEqual({ n: 5, medianMs: 3, p95Ms: 100 });
  expect(raw).toEqual([100, 1, 5, 2, 3]);
});
