import { expect, test } from '@playwright/test';

const ROUTES = ['/', '/sales', '/sales/new', '/stock', '/purchases', '/ledger', '/reports', '/settings'];

for (const width of [320, 360, 390]) {
  test(`Phase 13A-2: no horizontal overflow at ${width}px across routes`, async ({ page }) => {
    await page.setViewportSize({ width, height: 844 });
    await page.goto('/login');
    await page.getByRole('button', { name: /sign in|login/i }).click();
    await page.getByLabel('Sync status: Local mode').waitFor({ timeout: 15000 });

    for (const route of ROUTES) {
      await page.goto(route);
      await page.waitForTimeout(200);
      const overflow = await page.evaluate(() => {
        return document.documentElement.scrollWidth > document.documentElement.clientWidth;
      });
      expect(overflow, `Overflow detected on ${route} at ${width}px`).toBe(false);
    }

    if (width === 390) {
      await page.goto('/stock');
      await page.screenshot({ path: 'docs/screens/s16-390.png' });
    }
  });
}

test('Phase 13A-4: Settings > Egg types rename Gram to Grams and see it in Stock', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto('/login');
  await page.getByRole('button', { name: /sign in|login/i }).click();
  await page.getByText('Local mode').waitFor({ timeout: 15000 });

  await page.goto('/settings');
  await expect(page.getByText('Egg types')).toBeVisible();
  await expect(page.getByText('About')).toBeVisible();

  const renameBtns = page.getByRole('button', { name: 'Rename' });
  await renameBtns.nth(1).click();
  await page.getByLabel('Edit egg type name').fill('Grams');
  await page.getByRole('button', { name: 'Save', exact: true }).click();
  await expect(page.getByText('Grams')).toBeVisible();
  await page.screenshot({ path: 'docs/screens/s41-egg-types.png' });

  await page.goto('/stock');
  await expect(page.getByText('Grams')).toBeVisible();
});
