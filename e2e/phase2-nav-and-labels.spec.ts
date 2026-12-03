import { expect, test } from '@playwright/test';

test('Phase 2: smart back navigation & unit labels', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });

  // Login
  await page.goto('/login');
  await page.getByRole('button', { name: /sign in|login/i }).click();
  await page.getByText('Local mode').waitFor({ timeout: 15000 });

  // Create customer
  await page.goto('/customers/new');
  await page.locator('input').nth(0).fill('Nav Test Customer');
  await page.locator('input').nth(1).fill('0300-9988776');
  await page.getByRole('button', { name: /save/i }).click();
  await page.waitForTimeout(400);

  // Create supplier & purchase 20 crates so stock is available
  await page.goto('/suppliers/new');
  await page.getByLabel('Name').fill('Nav Test Supplier');
  await page.getByLabel('Phone').fill('0321-9988776');
  await page.getByRole('button', { name: 'Save supplier' }).click();
  await page.waitForTimeout(400);
  await page.goto('/purchases/new');
  await page.waitForTimeout(400);
  const pNumInputs = page.locator('input[type="number"]');
  await pNumInputs.nth(0).fill('20');
  await pNumInputs.nth(1).fill('4500');
  await page.getByRole('button', { name: 'Save Purchase' }).click();
  await page.waitForTimeout(500);

  // 1. Dashboard -> Stock -> item -> Record sale -> save -> bill detail -> Back returns to item screen
  await page.goto('/');
  await page.getByRole('button', { name: /Stock/i }).first().click();
  await page.waitForURL(/\/stock$/);
  await page.locator('a[href^="/stock/"], button').filter({ hasText: /Eggs|Full/i }).first().click();
  await page.waitForURL(/\/stock\/.+/);
  const itemUrl = page.url();

  await page.getByRole('button', { name: /Record sale/i }).click();
  await page.waitForURL(/\/sales\/new/);
  const sNumInputs = page.locator('input[type="number"]');
  await sNumInputs.nth(0).fill('10');
  await sNumInputs.nth(1).fill('5000');
  await page.getByRole('button', { name: 'Save Sale' }).click();
  await page.getByRole('button', { name: 'View bill' }).click();
  await page.waitForURL(/\/sales\/.+/);
  await expect(page.getByText('10 crates')).toBeVisible();

  await page.getByRole('button', { name: 'Go back' }).click();
  await expect(page).toHaveURL(itemUrl);

  // 2. Ledger Sales panel -> bill -> Back returns to the same panel
  await page.goto('/ledger?tab=sales');
  await page.getByText('Nav Test Customer').first().click();
  await page.waitForURL(/\/sales\/.+/);
  await page.getByRole('button', { name: 'Go back' }).click();
  await expect(page).toHaveURL(/\/ledger\?tab=sales/);

  // 3. Customer profile -> bill -> Back returns to profile
  await page.goto('/customers');
  await page.getByText('Nav Test Customer').first().click();
  await page.waitForURL(/\/customers\/.+/);
  const customerUrl = page.url();
  await page.getByText(/INV-|S-|10 crates/).first().click();
  await page.waitForURL(/\/sales\/.+/);
  await page.getByRole('button', { name: 'Go back' }).click();
  await expect(page).toHaveURL(customerUrl);

  // 4. Search -> bill -> Back keeps the query
  await page.goto('/search');
  await page.locator('input').first().fill('Nav Test');
  await page.waitForTimeout(450);
  await page.getByText(/INV-|S-|10 crates/).first().click();
  await page.waitForURL(/\/sales\/.+/);
  await page.getByRole('button', { name: 'Go back' }).click();
  await expect(page).toHaveURL(/\/search\?q=Nav(\+|%20)Test/);
  await expect(page.locator('input').first()).toHaveValue('Nav Test');
});
