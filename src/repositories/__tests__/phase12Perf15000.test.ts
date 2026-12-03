import 'fake-indexeddb/auto';
import { beforeEach, describe, expect, it } from 'vitest';
import { db } from '../../db/database';
import { seedDatabaseIfEmpty } from '../../db/seed';
import { dashboardRepo, saleRepo } from '../index';
import { generateUUID } from '../../lib/uuid';
import type { SaleRecord } from '../../types/models';

describe('Phase 12A: 15,000-bill performance benchmark', () => {
  beforeEach(async () => {
    await db.sales.clear();
    await db.sale_items.clear();
    await seedDatabaseIfEmpty();
  });

  it('measures 15,000-bill list, search, and dashboardRepo.getSummary()', async () => {
    const now = new Date().toISOString();
    const custId = generateUUID();
    const rows: SaleRecord[] = [];
    for (let i = 0; i < 15000; i++) {
      const month = String((i % 12) + 1).padStart(2, '0');
      rows.push({
        id: generateUUID(),
        business_id: 'biz_default',
        bill_no: `INV-${String(i + 1).padStart(5, '0')}`,
        customer_id: custId,
        customer_name: `Customer ${i % 100}`,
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
    await dashboardRepo.getSummary();
    const summaryMs = performance.now() - t2;

    console.log(
      `[15000-bill perf] list=${listMs.toFixed(1)}ms, search=${searchMs.toFixed(1)}ms, summary=${summaryMs.toFixed(1)}ms`
    );

    expect(allSales.length).toBe(15000);
    expect(filtered.length).toBe(150);
  }, 15000);
});
