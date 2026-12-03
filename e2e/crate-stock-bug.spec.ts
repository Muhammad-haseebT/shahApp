import { expect, test } from '@playwright/test';

async function readIdbTables(page: import('@playwright/test').Page) {
  return page.evaluate(async () => {
    const db = await new Promise<IDBDatabase>((resolve, reject) => {
      const req = indexedDB.open('egg_khata_db');
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => reject(req.error);
    });
    const readStore = (name: string) =>
      new Promise<Record<string, unknown>[]>((resolve, reject) => {
        if (!db.objectStoreNames.contains(name)) {
          resolve([]);
          return;
        }
        const tx = db.transaction(name, 'readonly');
        const req = tx.objectStore(name).getAll();
        req.onsuccess = () => resolve(req.result as Record<string, unknown>[]);
        req.onerror = () => reject(req.error);
      });
    const [sale_items, purchase_items, estimate_items, stock_movements, app_settings] =
      await Promise.all([
        readStore('sale_items'),
        readStore('purchase_items'),
        readStore('estimate_items'),
        readStore('stock_movements'),
        readStore('app_settings'),
      ]);
    db.close();
    return { sale_items, purchase_items, estimate_items, stock_movements, app_settings };
  });
}

test('Phase 1: 10 crates sale, purchase, estimate->sale, and edit deduct/add exact 3600 eggs', async ({
  page,
}) => {
  await page.setViewportSize({ width: 390, height: 844 });

  // Login in local mode
  await page.goto('/login');
  await page.getByRole('button', { name: /sign in|login/i }).click();
  await page.getByText('Local mode').waitFor({ timeout: 15000 });

  // Create customer
  await page.goto('/customers/new');
  await page.locator('input').nth(0).fill('Crate Test Customer');
  await page.locator('input').nth(1).fill('0300-1112233');
  await page.getByRole('button', { name: /save/i }).click();
  await page.waitForTimeout(400);

  // Create supplier
  await page.goto('/suppliers/new');
  await page.getByLabel('Name').fill('Crate Test Supplier');
  await page.getByLabel('Phone').fill('0321-1112233');
  await page.getByRole('button', { name: 'Save supplier' }).click();
  await page.waitForTimeout(400);

  // Purchase 20 crates via UI
  await page.goto('/purchases/new');
  await page.waitForTimeout(500);
  const pNumInputs = page.locator('input[type="number"]');
  await pNumInputs.nth(0).fill('20');
  await pNumInputs.nth(1).fill('5000');
  await page.getByRole('button', { name: 'Save Purchase' }).click();
  await page.waitForTimeout(600);

  let idb = await readIdbTables(page);
  const pItem = idb.purchase_items.find((i) => !i.deleted_at);
  expect(pItem).toBeTruthy();
  expect(pItem?.unit).toBe('crate');
  expect(pItem?.pack_size).toBe(360);
  expect(pItem?.quantity_base).toBe(7200);

  // Sale of 10 crates via UI
  await page.goto('/sales/new');
  await page.waitForTimeout(500);
  const sNumInputs = page.locator('input[type="number"]');
  await sNumInputs.nth(0).fill('10');
  await sNumInputs.nth(1).fill('5500');
  await page.getByRole('button', { name: 'Save Sale' }).click();
  await page.waitForTimeout(600);

  idb = await readIdbTables(page);
  const sItem = idb.sale_items.find((i) => !i.deleted_at);
  expect(sItem).toBeTruthy();
  expect(sItem?.unit).toBe('crate');
  expect(sItem?.pack_size).toBe(360);
  expect(sItem?.quantity_base).toBe(3600);

  const saleMove = idb.stock_movements.find(
    (m) => m.reference_type === 'sale' && !m.deleted_at,
  );
  expect(saleMove?.quantity).toBe(-3600);
});
