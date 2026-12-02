import { expect, test } from '@playwright/test';

const ROUTES = [
  '/',
  '/sales',
  '/sales/new',
  '/estimates',
  '/estimates/new',
  '/purchases',
  '/purchases/new',
  '/stock',
  '/stock/entry?type=opening',
  '/stock/entry?type=correction',
  '/stock/entry?type=damage',
  '/customers',
  '/customers/new',
  '/suppliers',
  '/suppliers/new',
  '/expenses',
  '/expenses/new',
  '/ledger',
  '/reports',
  '/reports/month-end',
  '/search',
  '/settings',
  '/settings/change-password',
  '/forgot-password',
];

async function loginLocal(page: import('@playwright/test').Page) {
  await page.goto('/login');
  await page.getByRole('button', { name: /sign in|login/i }).click();
  await expect(page.getByText('Local mode')).toBeVisible({ timeout: 15000 });
}

test('local-mode: login, password recovery, change password, customer, sale, purchase with zero supabase.co requests', async ({ page }) => {
  const supabaseRequests: string[] = [];
  const consoleErrors: string[] = [];

  page.on('request', (req) => {
    if (req.url().includes('supabase.co') || req.url().includes('supabase.in')) {
      supabaseRequests.push(req.url());
    }
  });
  page.on('console', (msg) => {
    if (msg.type() === 'error') consoleErrors.push(msg.text());
  });

  await loginLocal(page);
  await page.goto('/forgot-password');
  await expect(page.locator('body')).not.toBeEmpty();
  await page.goto('/settings/change-password');
  await expect(page.locator('body')).not.toBeEmpty();
  await page.goto('/customers/new');
  await expect(page.locator('body')).not.toBeEmpty();
  await page.goto('/purchases/new');
  await expect(page.locator('body')).not.toBeEmpty();
  await page.goto('/sales/new');
  await expect(page.locator('body')).not.toBeEmpty();

  expect(supabaseRequests).toEqual([]);
  expect(consoleErrors).toEqual([]);
});

for (const route of ROUTES) {
  test(`route ${route} renders without blank screen or console errors`, async ({ page }) => {
    const supabaseRequests: string[] = [];
    const consoleErrors: string[] = [];

    page.on('request', (req) => {
      if (req.url().includes('supabase.co') || req.url().includes('supabase.in')) {
        supabaseRequests.push(req.url());
      }
    });
    page.on('console', (msg) => {
      if (msg.type() === 'error') consoleErrors.push(msg.text());
    });

    await loginLocal(page);
    await page.goto(route);
    await expect(page.locator('body')).not.toBeEmpty();
    expect(supabaseRequests).toEqual([]);
    expect(consoleErrors).toEqual([]);
  });
}
