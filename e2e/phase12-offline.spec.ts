import { expect, test } from '@playwright/test';

test('Phase 12A: offline PWA reload on /sales/new, create sale offline, persists across reload', async ({
  page,
  context,
}) => {
  await page.setViewportSize({ width: 390, height: 844 });

  // 1. First load online & login
  await page.goto('/login');
  await page.getByRole('button', { name: /sign in|login/i }).click();
  await page.getByText('Local mode').waitFor({ timeout: 15000 });

  // Create customer while online
  await page.goto('/customers/new');
  await page.locator('input').nth(0).fill('Offline Test Customer');
  await page.locator('input').nth(1).fill('0300-5556677');
  await page.getByRole('button', { name: /save/i }).click();
  await page.waitForTimeout(400);

  // Wait for service worker to be active
  await page.evaluate(async () => {
    if ('serviceWorker' in navigator) {
      await navigator.serviceWorker.ready;
    }
  });

  // 2. Go offline and reload deep route /sales/new
  await context.setOffline(true);
  await page.goto('/sales/new');
  await expect(page.getByText('New Sale')).toBeVisible({ timeout: 10000 });

  // 3. Create a sale offline
  const numInputs = page.locator('input[type="number"]');
  await numInputs.nth(0).fill('1');
  await numInputs.nth(1).fill('5000');
  await page.getByRole('button', { name: 'Save Sale' }).click();
  await page.getByRole('button', { name: 'View bill' }).click();
  await page.waitForURL(/\/sales\/.+/);
  const saleUrl = page.url();

  // 4. Reload while still offline and verify sale persists
  await page.reload();
  await expect(page).toHaveURL(saleUrl);
  await expect(page.getByText('Offline Test Customer')).toBeVisible({ timeout: 10000 });
});
