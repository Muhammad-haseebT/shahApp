import { expect, test } from '@playwright/test';

test('Phase 5: WhatsApp opens synchronously with normalized 92 phone and encoded bill text; Share calls navigator.share', async ({
  page,
}) => {
  await page.setViewportSize({ width: 390, height: 844 });

  // Mock window.open and navigator.share before navigation
  await page.addInitScript(() => {
    (window as unknown as { __waCalls: string[] }).__waCalls = [];
    window.open = ((url?: string | URL) => {
      (window as unknown as { __waCalls: string[] }).__waCalls.push(String(url ?? ''));
      return null;
    }) as typeof window.open;

    (window as unknown as { __shareCalls: number }).__shareCalls = 0;
    Object.defineProperty(navigator, 'canShare', {
      configurable: true,
      value: () => true,
    });
    Object.defineProperty(navigator, 'share', {
      configurable: true,
      value: async () => {
        (window as unknown as { __shareCalls: number }).__shareCalls += 1;
      },
    });
  });

  await page.goto('/login');
  await page.getByRole('button', { name: /sign in|login/i }).click();
  await page.getByText('Local mode').waitFor({ timeout: 15000 });

  await page.goto('/customers/new');
  await page.locator('input').nth(0).fill('WA Test Customer');
  await page.locator('input').nth(1).fill('0300-1234567');
  await page.getByRole('button', { name: /save/i }).click();
  await page.waitForTimeout(400);

  await page.goto('/sales/new');
  await page.waitForTimeout(400);
  const sNumInputs = page.locator('input[type="number"]');
  await sNumInputs.nth(0).fill('2');
  await sNumInputs.nth(1).fill('900');
  await page.getByRole('button', { name: 'Save Sale' }).click();
  await page.getByRole('button', { name: 'View bill' }).click();
  await page.waitForURL(/\/sales\/.+/);

  // Wait for pre-generated PDF to be ready
  await page.getByRole('button', { name: /^Share$/i }).waitFor({ timeout: 10000 });

  // Click WhatsApp -> must call window.open synchronously with wa.me/923001234567
  await page.getByRole('button', { name: /WhatsApp/i }).click();
  const waCalls = await page.evaluate(() => (window as unknown as { __waCalls: string[] }).__waCalls);
  expect(waCalls.length).toBe(1);
  expect(waCalls[0]).toContain('https://wa.me/923001234567?text=');
  const decoded = decodeURIComponent(waCalls[0].split('?text=')[1]);
  expect(decoded).toContain('WA Test Customer');
  expect(decoded).toContain('Full - 2 crates @ PKR 900 = PKR 1,800');

  // Click Share -> must call navigator.share
  await page.getByRole('button', { name: /^Share$/i }).click();
  await expect
    .poll(() => page.evaluate(() => (window as unknown as { __shareCalls: number }).__shareCalls))
    .toBe(1);
});
