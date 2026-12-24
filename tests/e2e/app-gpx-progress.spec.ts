import { expect, test } from '@playwright/test';
import { loadApp, removeBuilds } from './helpers.ts';

test.afterAll(() => removeBuilds());

test('[TRIP-GPX] large imports expose real validation and profile progress, then clear it', async ({ page }) => {
  const app = await loadApp(page);
  try {
    const form = page.locator('[data-add-route]');
    await form.evaluate((el) => {
      const seen = new Set<string>();
      const observer = new MutationObserver(() => {
        const status = el.querySelector('.route-reading[role=status]')?.textContent;
        if (status) seen.add(status);
        else if (seen.size) observer.disconnect();
        document.documentElement.dataset.importSteps = [...seen].join('|');
      });
      observer.observe(el, { subtree: true, childList: true, characterData: true });
    });
    const points = '<trkpt lat="49" lon="8"><ele>100</ele></trkpt>'.repeat(5000);
    const xml = '<gpx><trk><name>Test ride</name><trkseg>' + points
      + '<trkpt lat="49.1" lon="8"><ele>200</ele></trkpt></trkseg></trk></gpx>';
    await form.locator('input[type=file]').first().setInputFiles({
      name: 'large.gpx', mimeType: 'application/gpx+xml', buffer: Buffer.from(xml),
    });
    await expect(page.locator('[data-summary]')).toContainText('Test ride');
    await expect(page.locator('html')).toHaveAttribute('data-import-steps',
      /Checking the GPX file.*Points checked 4,096.*Calculating distance and elevation.*Saving the route/);
    await expect(page.locator('.route-reading')).toHaveCount(0);
  } finally {
    await app.close();
  }
});
