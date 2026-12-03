import { expect, test } from '@playwright/test';

async function loginLocal(page: import('@playwright/test').Page) {
  await page.goto('/login');
  await page.getByRole('button', { name: /sign in|login/i }).click();
  await expect(page.getByText('Local mode')).toBeVisible({ timeout: 15000 });
}

test('Phase 1: 10 crates sale deducts 3600 eggs (not 300)', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await loginLocal(page);

  // Create a customer first
  await page.goto('/customers/new');
  await page.locator('input').nth(0).fill('Crate Test Customer');
  await page.locator('input').nth(1).fill('0300-1234567');
  await page.getByRole('button', { name: /save/i }).click();
  await expect(page.getByText('Crate Test Customer')).toBeVisible({ timeout: 5000 });

  // Create supplier and purchase 20 crates so stock is available
  await page.goto('/suppliers/new');
  await page.locator('input').nth(0).fill('Crate Test Supplier');
  await page.locator('input').nth(1).fill('0321-1234567');
  await page.getByRole('button', { name: /save/i }).click();
  await expect(page.getByText('Crate Test Supplier')).toBeVisible({ timeout: 5000 });

  await page.goto('/purchases/new');
  await expect(page.getByRole('button', { name: 'Save Purchase' })).toBeVisible({ timeout: 5000 });
  await page.getByRole('button', { name: /Crate/i }).first().click();
  const pNumInputs = page.locator('input[type="number"]');
  await pNumInputs.nth(0).fill('20');
  await pNumInputs.nth(1).fill('4000');
  await page.getByRole('button', { name: 'Save Purchase' }).click();
  await expect(page.getByText('Purchase saved')).toBeVisible({ timeout: 5000 });

  // Record a sale of 10 crates
  await page.goto('/sales/new');
  await expect(page.getByRole('button', { name: 'Save Sale' })).toBeVisible({ timeout: 5000 });
  const selectCustomerBtn = page.getByRole('button', { name: /Select customer/i });
  if (await selectCustomerBtn.count()) {
    await selectCustomerBtn.click();
    await page.getByText('Crate Test Customer').first().click();
  }

  // Choose Crate unit
  await page.getByRole('button', { name: /Crate/i }).first().click();

  // Enter quantity 10 and rate 5000
  const numInputs = page.locator('input[type="number"]');
  await numInputs.nth(0).fill('10');
  await numInputs.nth(1).fill('5000');

  await page.getByRole('button', { name: 'Save Sale' }).click();
  await page.waitForTimeout(1000);

  // Read IndexedDB inside the page
  const idbResult = await page.evaluate(async () => {
    const dbs = await indexedDB.databases();
    const dbInfo = dbs.find((d) => d.name);
    if (!dbInfo?.name) throw new Error('No IndexedDB database found');
    const db = await new Promise<IDBDatabase>((resolve, reject) => {
      const req = indexedDB.open(dbInfo.name!);
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => reject(req.error);
    });
    const readAll = (storeName: string) =>
      new Promise<Record<string, unknown>[]>((resolve, reject) => {
        const tx = db.transaction(storeName, 'readonly');
        const req = tx.objectStore(storeName).getAll();
        req.onsuccess = () => resolve(req.result as Record<string, unknown>[]);
        req.onerror = () => reject(req.error);
      });
    const saleItems = await readAll('sale_items');
    const stockMovements = await readAll('stock_movements');
    db.close();
    return { saleItems, stockMovements };
  });

  expect(idbResult.saleItems.length).toBeGreaterThan(0);
  const item = idbResult.saleItems[idbResult.saleItems.length - 1];
  expect(item.unit).toBe('crate');
  expect(item.pack_size).toBe(360);
  expect(item.quantity_base).toBe(3600);

  const movement = idbResult.stockMovements.find(
    (m) => m.reference_type === 'sale' && m.quantity === -3600,
  );
  expect(movement).toBeTruthy();

  // Also check Stock screen (20 crates purchased = 7200, minus 10 crates sold = 3600 remaining = 10 crates)
  await page.goto('/stock');
  await expect(page.getByText(/10\s*crate/i).first()).toBeVisible({ timeout: 5000 });
});
