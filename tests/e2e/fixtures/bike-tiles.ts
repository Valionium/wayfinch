import { expect, type Page } from '@playwright/test';

// Exercise the real header control. Exiting from the overview remains a
// separate action so each caller also checks its original destination.
export async function backToBikeTiles(page: Page, group: string) {
  const close = page.locator('#bikeDetailsClose');
  const tile = page.locator('#bikeTiles [aria-controls="' + group + '"]');
  const url = page.url();
  await expect(tile).toHaveAttribute('aria-expanded', 'true');
  await close.click();
  await expect(page).toHaveURL(url);
  await expect(page.locator('#bikeDetailsBox')).toBeVisible();
  await expect(page.locator('#bikeTiles .bd-tile:visible')).toHaveCount(10);
  await expect(tile).toHaveAttribute('aria-expanded', 'false');
  await expect(tile).toBeFocused();
}
