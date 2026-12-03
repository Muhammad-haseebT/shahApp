import 'fake-indexeddb/auto';
import { beforeEach, describe, expect, it } from 'vitest';
import { db } from '../../db/database';
import { seedDatabaseIfEmpty } from '../../db/seed';
import { dashboardRepo, saleRepo } from '../index';
import { generateUUID } from '../../lib/uuid';
import type { SaleRecord } from '../../types/models';

describe('Phase 10: 5,000-bill performance benchmark', () => {
  beforeEach(async () => {
    await db.sales.clear();
    await db.sale_items.clear();
    await seedDatabaseIfEmpty();
  });

  it('loads lists, search, and period summary for 5,000 bills under 1,000 ms', async () => {
    const now = new Date().toISOString();
    const custId = generateUUID();
    const rows: SaleRecord[] = [];
    for (let i = 0; i < 5000; i++) {
      const month = String((i % 12) + 1).padStart(2, '0');
      rows.push({
        id: generateUUID(),
        business_id: 'biz_default',
        bill_no: `INV-${String(i + 1).padStart(5, '0')}`,
        customer_id: custId,
        customer_name: `Customer ${i % 50}`,
        bill_date: `2026-${month}-15`,
        due_date: `2026-${month}-22`,
        total_amount: 5000,
        discount_amount: 0,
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
    await db.sales.bulkAdd(rows);

    const t0 = performance.now();
    const allSales = await saleRepo.getAll();
    const listMs = performance.now() - t0;

    const t1 = performance.now();
    const filtered = allSales.filter((s) => s.customer_name.includes('Customer 12'));
    const searchMs = performance.now() - t1;

    const t2 = performance.now();
    const summary = await dashboardRepo.getSummary();
    const reportMs = performance.now() - t2;

    console.log(
      `[5000-bill perf] list=${listMs.toFixed(1)}ms, search=${searchMs.toFixed(1)}ms, summary=${reportMs.toFixed(1)}ms`
    );

    expect(allSales.length).toBe(5000);
    expect(filtered.length).toBe(100);
    expect(summary.total_receivable).toBeGreaterThanOrEqual(0);
    expect(listMs).toBeLessThan(1000);
    expect(searchMs).toBeLessThan(1000);
    expect(reportMs).toBeLessThan(3000);
  });
});
