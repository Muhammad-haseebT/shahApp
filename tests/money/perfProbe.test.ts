import 'fake-indexeddb/auto';
import { describe, expect, it } from 'vitest';
import { db } from '../../src/db/database';
import { seedDatabaseIfEmpty } from '../../src/db/seed';
import { runDataHealthCheck } from '../../src/lib/dataHealth';
import { buildPeriodSummary } from '../../src/lib/periodSummary';
import { buildPartyStatement } from '../../src/lib/statementBuilder';
import { generateUUID } from '../../src/lib/uuid';
import { getStockAsOf } from '../../src/repositories/dexie/helpers';
import { balancesAsOf } from '../../src/repositories/dexie/partyCache';
import { customerRepo, dashboardRepo, paymentRepo, productRepo, saleRepo } from '../../src/repositories/index';
import type { CurrentUser, CustomerRecord, PaymentRecord, SaleRecord, StockMovementRecord, SupplierRecord } from '../../src/types/models';

const USER: CurrentUser = {
  id: 'local_owner',
  business_id: 'biz_default',
  name: 'Owner',
  business_name: 'Owner',
  role: 'owner',
};

function stats(samples: number[]): { min: number; median: number; max: number } {
  const sorted = [...samples].sort((a, b) => a - b);
  const mid = Math.floor(sorted.length / 2);
  const median = sorted.length % 2 === 1 ? sorted[mid] : (sorted[mid - 1] + sorted[mid]) / 2;
  return {
    min: sorted[0],
    median,
    max: sorted[sorted.length - 1],
  };
}

function isoDateFromDayOffset(startUTC: number, offsetDays: number): string {
  const dt = new Date(startUTC + offsetDays * 86400000);
  const y = dt.getUTCFullYear();
  const m = String(dt.getUTCMonth() + 1).padStart(2, '0');
  const d = String(dt.getUTCDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

async function timeRuns(fn: (runIdx: number) => Promise<void>, runs = 5): Promise<{ min: number; median: number; max: number }> {
  const samples: number[] = [];
  for (let i = 0; i < runs; i++) {
    const t0 = performance.now();
    await fn(i);
    samples.push(performance.now() - t0);
  }
  return stats(samples);
}

function printTable(label: string, rows: Array<{ op: string; min: number; median: number; max: number }>): void {
  console.log(`\n=== Perf Probe (${label}) ===`);
  console.log('operation | min (ms) | median (ms) | max (ms)');
  console.log('--- | ---: | ---: | ---:');
  for (const r of rows) {
    console.log(`${r.op} | ${r.min.toFixed(2)} | ${r.median.toFixed(2)} | ${r.max.toFixed(2)}`);
  }
}

async function resetDb(): Promise<string> {
  await db.delete();
  await db.open();
  await seedDatabaseIfEmpty();
  const prods = await db.products.toArray();
  return prods[0].id;
}

async function measureAllOperations(largestCustId: string, editPaymentId: string, prodId: string) {
  const r1 = await timeRuns(async () => {
    await customerRepo.getAllWithBalances();
  });
  const r2 = await timeRuns(async () => {
    await dashboardRepo.getSummary('month');
  });
  const r3 = await timeRuns(async () => {
    await buildPeriodSummary({
      startDate: '2026-11-01',
      endDate: '2026-11-30',
      label: 'November 2026',
      period: 'month',
    });
  });
  const r4 = await timeRuns(async () => {
    const prof = await customerRepo.getByIdWithProfile(largestCustId);
    expect(prof).toBeTruthy();
    buildPartyStatement({
      party_name: prof!.customer.name,
      party_phone: prof!.customer.phone,
      party_type: 'customer',
      opening_balance: prof!.customer.opening_balance,
      bills: prof!.recent_bills,
      payments: prof!.payments,
      start_date: '2000-01-01',
      end_date: '2100-12-31',
    });
  });
  const r5 = await timeRuns(async () => {
    const [customers, suppliers, sales, purchases, payments, appSettings] = await Promise.all([
      db.customers.toArray(),
      db.suppliers.toArray(),
      db.sales.toArray(),
      db.purchases.toArray(),
      db.payments.toArray(),
      db.app_settings.toArray(),
    ]);
    runDataHealthCheck({ customers, suppliers, sales, purchases, payments, appSettings });
  });
  const r6 = await timeRuns(async () => {
    await balancesAsOf('2026-11-30');
  });
  const r7 = await timeRuns(async (i) => {
    await saleRepo.createSale(
      {
        customer_id: largestCustId,
        bill_date: '2026-11-15',
        paid_amount: 500 + i,
        items: [{ product_id: prodId, unit: 'pcs', quantity: 1, rate: 1000 }],
      },
      USER,
    );
  });
  const r8 = await timeRuns(async (i) => {
    await paymentRepo.updateCustomerPayment(
      editPaymentId,
      { amount: 1000 + i, payment_date: '2026-11-16', method: 'cash' },
      USER,
    );
  });

  return [
    { op: '(1) customerRepo.getAllWithBalances', ...r1 },
    { op: '(2) dashboardRepo.getSummary(month)', ...r2 },
    { op: '(3) buildPeriodSummary(last full month)', ...r3 },
    { op: '(4) buildPartyStatement(largest customer)', ...r4 },
    { op: '(5) runDataHealthCheck(all rows)', ...r5 },
    { op: '(6) partyCache.balancesAsOf(month end)', ...r6 },
    { op: '(7) saleRepo.createSale(largest customer)', ...r7 },
    { op: '(8) paymentRepo.updateCustomerPayment(largest)', ...r8 },
  ];
}

describe('Step 2c — Performance Probe (5k & 15k)', () => {
  it('measures 5,000-bill dataset (same generator as phase10Perf5000)', async () => {
    const prodId = await resetDb();
    const now = new Date().toISOString();
    const custId = generateUUID();

    // phase10Perf5000 creates 5,000 sales on 1 custId, 0 suppliers, 0 items.
    // Seed 1 customer + 1 payment on custId so profile/sale/payment-edit ops can execute.
    await db.customers.add({
      id: custId,
      business_id: 'biz_default',
      name: 'C-0',
      phone: '0300-0000000',
      address: 'Addr',
      opening_balance: 0,
      notes: '',
      created_by: 'perf',
      created_at: now,
      updated_at: now,
      deleted_at: null,
      sync_status: 'pending',
    });
    const payId = generateUUID();
    await db.payments.add({
      id: payId,
      business_id: 'biz_default',
      party_type: 'customer',
      party_id: custId,
      party_name: 'C-0',
      direction: 'in',
      amount: 1000,
      payment_date: '2026-11-16',
      method: 'cash',
      reference_bill_id: null,
      note: '',
      created_by: 'perf',
      created_at: now,
      updated_at: now,
      deleted_at: null,
      sync_status: 'pending',
    });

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

    const results = await measureAllOperations(custId, payId, prodId);
    printTable('5,000-bill dataset', results);
    expect(results.length).toBe(8);
  }, 120000);

  it('measures 15,000-bill dataset (50 customers, 10 suppliers, ~9k payments, 2022..2026)', async () => {
    const prodId = await resetDb();
    const now = new Date().toISOString();

    const startUTC = Date.UTC(2022, 0, 1);
    const endUTC = Date.UTC(2026, 11, 1);
    const totalDays = Math.floor((endUTC - startUTC) / 86400000);

    const customers: CustomerRecord[] = [];
    for (let c = 0; c < 50; c++) {
      customers.push({
        id: generateUUID(),
        business_id: 'biz_default',
        name: `C-${c}`,
        phone: `0300-${String(c).padStart(7, '0')}`,
        address: 'Addr',
        opening_balance: (c % 5) * 1000,
        notes: '',
        created_by: 'perf',
        created_at: now,
        updated_at: now,
        deleted_at: null,
        sync_status: 'pending',
      });
    }
    await db.customers.bulkAdd(customers);

    const suppliers: SupplierRecord[] = [];
    for (let s = 0; s < 10; s++) {
      suppliers.push({
        id: generateUUID(),
        business_id: 'biz_default',
        name: `S-${s}`,
        phone: `0311-${String(s).padStart(7, '0')}`,
        address: 'Addr',
        opening_balance: (s % 3) * 2000,
        notes: '',
        created_by: 'perf',
        created_at: now,
        updated_at: now,
        deleted_at: null,
        sync_status: 'pending',
      });
    }
    await db.suppliers.bulkAdd(suppliers);

    // 15,000 sales; customer 0 gets slightly more so it is unambiguously largest
    const sales: SaleRecord[] = [];
    for (let i = 0; i < 15000; i++) {
      const custIdx = i % 10 === 0 ? 0 : i % 50;
      const cust = customers[custIdx];
      const billDate = isoDateFromDayOffset(startUTC, i % (totalDays + 1));
      sales.push({
        id: generateUUID(),
        business_id: 'biz_default',
        bill_no: `INV-${String(i + 1).padStart(5, '0')}`,
        customer_id: cust.id,
        customer_name: cust.name,
        bill_date: billDate,
        due_date: billDate,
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
    await db.sales.bulkAdd(sales);

    // ~8,000 customer + 1,000 supplier payments
    const payments: PaymentRecord[] = [];
    let largestCustPayId = '';
    for (let i = 0; i < 8000; i++) {
      const custIdx = i % 50;
      const cust = customers[custIdx];
      const id = generateUUID();
      if (custIdx === 0 && !largestCustPayId) largestCustPayId = id;
      payments.push({
        id,
        business_id: 'biz_default',
        party_type: 'customer',
        party_id: cust.id,
        party_name: cust.name,
        direction: 'in',
        amount: 1000 + (i % 10) * 100,
        payment_date: isoDateFromDayOffset(startUTC, (i * 3) % (totalDays + 1)),
        method: 'cash',
        reference_bill_id: null,
        note: '',
        created_by: 'perf',
        created_at: now,
        updated_at: now,
        deleted_at: null,
        sync_status: 'pending',
      });
    }
    for (let i = 0; i < 1000; i++) {
      const sup = suppliers[i % 10];
      payments.push({
        id: generateUUID(),
        business_id: 'biz_default',
        party_type: 'supplier',
        party_id: sup.id,
        party_name: sup.name,
        direction: 'out',
        amount: 1500,
        payment_date: isoDateFromDayOffset(startUTC, (i * 7) % (totalDays + 1)),
        method: 'cash',
        reference_bill_id: null,
        note: '',
        created_by: 'perf',
        created_at: now,
        updated_at: now,
        deleted_at: null,
        sync_status: 'pending',
      });
    }
    await db.payments.bulkAdd(payments);

    const results = await measureAllOperations(customers[0].id, largestCustPayId, prodId);
    printTable('15,000-bill dataset', results);

    // Generous regression ceilings on 15,000-bill dataset
    for (let idx = 0; idx < 6; idx++) {
      expect(results[idx].median, `${results[idx].op} median < 4000ms`).toBeLessThan(4000);
    }
    for (let idx = 6; idx < 8; idx++) {
      expect(results[idx].median, `${results[idx].op} median < 1500ms`).toBeLessThan(1500);
    }
  }, 300000);

  it('measures 20,000 stock_movements (stock & list ops)', async () => {
    const prodId = await resetDb();
    const now = new Date().toISOString();
    const movements: StockMovementRecord[] = [];
    for (let i = 0; i < 20000; i++) {
      const m = String((i % 12) + 1).padStart(2, '0');
      movements.push({
        id: generateUUID(),
        business_id: 'biz_default',
        product_id: prodId,
        type: i % 2 === 0 ? 'in' : 'out',
        quantity: i % 2 === 0 ? 10 : -5,
        reason: i % 2 === 0 ? 'purchase' : 'sale',
        reference_id: `ref-${i}`,
        reference_type: i % 2 === 0 ? 'purchase' : 'sale',
        party_name: 'P',
        movement_date: `2026-${m}-15`,
        note: '',
        created_by: 'perf',
        created_at: now,
        updated_at: now,
        deleted_at: null,
        sync_status: 'pending',
      });
    }
    await db.stock_movements.bulkAdd(movements);

    const s1 = await timeRuns(async () => {
      await productRepo.getByIdWithStock(prodId);
    });
    const s2 = await timeRuns(async () => {
      await productRepo.getMovementsByProduct(prodId);
    });
    const s3 = await timeRuns(async () => {
      await getStockAsOf(prodId, '2026-12-31');
    });
    const s4 = await timeRuns(async () => {
      await customerRepo.getAllWithBalances();
    });

    const rows = [
      { op: '(S1) productRepo.getByIdWithStock(20k)', ...s1 },
      { op: '(S2) productRepo.getMovementsByProduct(20k)', ...s2 },
      { op: '(S3) getStockAsOf(20k)', ...s3 },
      { op: '(S4) customerRepo.getAllWithBalances', ...s4 },
    ];
    printTable('20,000 stock_movements', rows);
    for (const r of rows) {
      expect(r.median, `${r.op} median < 4000ms`).toBeLessThan(4000);
    }
  }, 120000);
});
