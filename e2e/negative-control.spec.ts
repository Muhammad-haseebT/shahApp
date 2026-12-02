import { expect, test } from '@playwright/test';

test('negative-control: VITE_BACKEND_MODE=supabase attempts a request to supabase.co', async ({ page }) => {
  const supabaseRequests: string[] = [];
  page.on('request', (req) => {
    if (req.url().includes('supabase.co')) {
      supabaseRequests.push(req.url());
    }
  });

  await page.goto('/login');
  await page.getByLabel(/email/i).fill('test@example.com');
  await page.getByRole('textbox', { name: 'Password' }).fill('password123');
  await page.getByRole('button', { name: /sign in|login/i }).click();

  await expect.poll(() => supabaseRequests.length, { timeout: 10000 }).toBeGreaterThan(0);
});
