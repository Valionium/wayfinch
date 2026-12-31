import { defineConfig } from '@playwright/test';

export default defineConfig({
  testDir: '.',
  testMatch: 'quality.spec.ts',
  workers: 1,
  reporter: 'list',
  retries: 0,
  outputDir: '../../test-results/finch-run',
  use: { browserName: 'chromium', timezoneId: 'Europe/Berlin', viewport: { width: 360, height: 720 } },
});
