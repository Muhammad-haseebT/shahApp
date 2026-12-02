import { expect, test } from '@playwright/test';
import fs from 'node:fs';
import path from 'node:path';

const SCREENS_DIR = path.resolve(process.cwd(), 'docs/screens');

test('local-mode smoke: zero Supabase requests, key flows & 390x844 screenshots', async ({ page }) => {
  fs.mkdirSync(SCREENS_DIR, { recursive: true });

  const supabaseRequests: string[] = [];
  const consoleErrors: string[] = [];

  page.on('request', (req) => {
    const url = req.url();
    if (url.includes('supabase.co') || url.includes('supabase.in')) {
      supabaseRequests.push(url);
    }
  });
  page.on('console', (msg) => {
    if (msg.type() === 'error') {
      consoleErrors.push(msg.text());
    }
  });

  // 1. Login locally
  await page.goto('/login');
  await expect(page.getByRole('button', { name: /sign in|login/i })).toBeVisible();
  await page.getByRole('button', { name: /sign in|login/i }).click();
  await expect(page.getByText('Local mode')).toBeVisible({ timeout: 15000 });

  // 2. Daily Rate modal
  await page.getByText(/Today's rate/i).first().click();
  await expect(page.getByLabel('Sale — crate (PKR)')).toBeVisible();
  await page.getByLabel('Sale — crate (PKR)').fill('10800');
  await page.getByLabel('Purchase — crate (PKR)').fill('10080');
  await page.getByLabel('Sale — tray (PKR)').fill('900');
  await page.getByLabel('Purchase — tray (PKR)').fill('840');
  await page.getByLabel('Sale — pc (PKR)').fill('32');
  await page.getByLabel('Purchase — pc (PKR)').fill('29');
  await page.screenshot({ path: path.join(SCREENS_DIR, 'daily-rate-modal.png') });
  await page.getByRole('button', { name: /^Save$/i }).click();
  await expect(page.getByText("Today's rate saved.")).toBeVisible();

  // 3. S16 Stock + bottom sheet
  await page.goto('/stock');
  await page.getByLabel('Add stock entry').click();
  await expect(page.getByText('Purchase from supplier')).toBeVisible();
  await page.screenshot({ path: path.join(SCREENS_DIR, 's16-sheet.png') });

  // 4. S18 each entry type
  for (const type of ['opening', 'correction', 'damage'] as const) {
    await page.goto(`/stock/entry?type=${type}`);
    await expect(page.getByRole('heading', { name: 'Stock Adjustment' })).toBeVisible();
    await page.screenshot({ path: path.join(SCREENS_DIR, `s18-${type}.png`) });
  }

  // 5. Settings > Stock
  await page.goto('/settings');
  await page.getByText('Stock', { exact: true }).first().click();
  await expect(page.getByText(/1 crate =/i)).toBeVisible();
  await page.screenshot({ path: path.join(SCREENS_DIR, 'settings-stock.png') });

  // 6. S14 Purchase with rate auto-filled
  await page.goto('/purchases/new');
  await expect(page.getByLabel('Rate (PKR)')).toHaveValue('10080');
  await page.screenshot({ path: path.join(SCREENS_DIR, 's14-purchase.png') });

  // 7. S11 Sale with mixed units
  await page.goto('/sales/new');
  await expect(page.getByLabel('Rate (PKR)')).toHaveValue('10800');
  await page.getByRole('button', { name: /Add another item/i }).click();
  await page.screenshot({ path: path.join(SCREENS_DIR, 's11-mixed-sale.png') });

  // 8. Visit remaining routes
  for (const route of ['/forgot-password', '/settings/change-password', '/customers/new', '/sales', '/purchases', '/expenses', '/reports', '/ledger']) {
    await page.goto(route);
    await expect(page.locator('body')).not.toBeEmpty();
  }

  expect(supabaseRequests).toEqual([]);
  expect(consoleErrors).toEqual([]);
});
