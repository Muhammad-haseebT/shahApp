import { expect, test } from '@playwright/test';

test('Phase 12B-3: real Chromium 15,000-bill performance (isolated & 4x CPU throttling)', async ({
  page,
  context,
}) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto('/login');
  await page.getByRole('button', { name: /sign in|login/i }).click();
  await page.getByText('Local mode').waitFor({ timeout: 15000 });

  // Seed 15,000 sales across 300 customers directly in IndexedDB
  await page.evaluate(async () => {
    const db = await new Promise<IDBDatabase>((resolve, reject) => {
      const req = indexedDB.open('egg_khata_db');
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => reject(req.error);
    });
    const now = new Date().toISOString();
    const today = now.slice(0, 10);
    const tx = db.transaction(['customers', 'sales'], 'readwrite');
    const custStore = tx.objectStore('customers');
    const saleStore = tx.objectStore('sales');
    const custIds: string[] = [];
    for (let c = 0; c < 300; c++) {
      const id = crypto.randomUUID();
      custIds.push(id);
      custStore.put({
        id,
        business_id: 'biz_default',
        name: `Perf Customer ${c}`,
        phone: `0300-${String(1000000 + c)}`,
        address: '',
        opening_balance: 0,
        notes: '',
        created_by: 'perf',
        created_at: now,
        updated_at: now,
        deleted_at: null,
        sync_status: 'pending',
      });
    }
    for (let i = 0; i < 15000; i++) {
      saleStore.put({
        id: crypto.randomUUID(),
        business_id: 'biz_default',
        bill_no: `INV-${String(i + 1).padStart(5, '0')}`,
        customer_id: custIds[i % 300],
        customer_name: `Perf Customer ${i % 300}`,
        bill_date: i < 20 ? today : '2026-11-15',
        due_date: '2026-12-20',
        total_amount: 5000,
        discount_amount: 0,
        initial_paid: 2500,
        paid_amount: 2500,
        balance_amount: 2500,
        status: 'partial',
        notes: '',
        created_by: 'perf',
        created_at: now,
        updated_at: now,
        deleted_at: null,
        sync_status: 'pending',
      });
    }
    await new Promise<void>((resolve, reject) => {
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error);
    });
    db.close();
  });

  // Isolated dashboard load
  const t0 = Date.now();
  await page.goto('/dashboard');
  await page.getByRole('button', { name: 'Today', exact: true }).click();
  await page.getByText("Today's sale").waitFor({ timeout: 15000 });
  const dashMs = Date.now() - t0;

  // 4x CPU throttling via CDP
  const cdp = await context.newCDPSession(page);
  await cdp.send('Emulation.setCPUThrottlingRate', { rate: 4 });
  const t1 = Date.now();
  await page.reload();
  await page.getByRole('button', { name: 'Today', exact: true }).click();
  await page.getByText("Today's sale").waitFor({ timeout: 15000 });
  const dash4xMs = Date.now() - t1;
  await cdp.send('Emulation.setCPUThrottlingRate', { rate: 1 });

  console.log(`[Chromium 15k] dashboard=${dashMs}ms, dashboard_4x=${dash4xMs}ms`);
  expect(dashMs).toBeLessThan(2000);
  expect(dash4xMs).toBeLessThan(4000);
});
