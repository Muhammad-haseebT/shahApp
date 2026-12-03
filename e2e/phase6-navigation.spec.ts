import { expect, test } from '@playwright/test';

test('Phase 6: navigation, StockActionSheet, Full/Gram selector, and Browse tiles', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });

  await page.goto('/login');
  await page.getByRole('button', { name: /sign in|login/i }).click();
  await page.getByText('Local mode').waitFor({ timeout: 15000 });

  // Dashboard Browse section
  await expect(page.getByText('Browse')).toBeVisible();
  await page.screenshot({ path: 'docs/screens/dashboard.png' });

  // Browse -> Purchases
  await page.getByRole('button', { name: 'Purchases' }).click();
  await page.waitForURL(/\/purchases$/);

  // Stock -> FAB -> StockActionSheet -> Purchase from supplier -> Full/Gram selector
  await page.getByRole('button', { name: 'Stock' }).click();
  await page.waitForURL(/\/stock$/);
  await page.getByRole('button', { name: 'Add stock entry' }).click();
  await expect(page.getByRole('dialog', { name: 'Stock actions' })).toBeVisible();
  await page.screenshot({ path: 'docs/screens/stock-sheet.png' });

  await page.getByRole('button', { name: /Purchase from supplier/i }).click();
  await page.waitForURL(/\/purchases\/new/);
  await expect(page.getByRole('button', { name: 'Full', exact: true })).toBeVisible();
  await expect(page.getByRole('button', { name: 'Gram', exact: true })).toBeVisible();
  await page.screenshot({ path: 'docs/screens/purchase-egg-types.png' });
});
