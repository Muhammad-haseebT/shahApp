import 'fake-indexeddb/auto';
import { describe, it, expect, beforeEach, vi } from 'vitest';
import { db } from '../../db/database';
import { customerRepo, saleRepo, supplierRepo } from '../index';
import { countBillsMissingInitialPaid, runInitialPaidMigration } from '../dexie/initialPaidMigration';
import * as partyCache from '../dexie/partyCache';

const USER = {
  id: 'test-user',
  name: 'Test User',
  role: 'owner' as const,
  business_id: 'biz-1',
  business_name: 'Kazmi Eggs',
};

describe('Step 1e — repository migration (D1-D6)', () => {
  beforeEach(async () => {
    await db.delete();
    await db.open();
  });

  it('D1 & D5: customer M1 raw-seeded migrates, refreshes cache, enqueues exactly 3 sales updates, and is idempotent', async () => {
    const now = '2026-01-01T10:00:00.000Z';
    await db.customers.add({ id: 'c1', name: 'C1', phone: '0300-1111111', address: 'A', opening_balance: 500, balance_receivable: 2500, business_id: 'biz-1', created_by: 'u1', created_at: now, updated_at: now, deleted_at: null, sync_status: 'synced' } as never);
    await db.sales.bulkAdd([
      { id: 'S1', bill_no: 'INV-1', customer_id: 'c1', customer_name: 'C1', bill_date: '2026-01-01', due_date: '2026-01-08', total_amount: 1000, paid_amount: 1000, balance_amount: 0, status: 'paid', notes: '', business_id: 'biz-1', created_by: 'u1', created_at: '2026-01-01T10:00:00.000Z', updated_at: now, deleted_at: null, sync_status: 'synced' } as never,
      { id: 'S2', bill_no: 'INV-2', customer_id: 'c1', customer_name: 'C1', bill_date: '2026-01-02', due_date: '2026-01-09', total_amount: 2000, paid_amount: 1500, balance_amount: 500, status: 'partial', notes: '', business_id: 'biz-1', created_by: 'u1', created_at: '2026-01-02T10:00:00.000Z', updated_at: now, deleted_at: null, sync_status: 'synced' } as never,
      { id: 'S3', bill_no: 'INV-3', customer_id: 'c1', customer_name: 'C1', bill_date: '2026-01-03', due_date: '2026-01-10', total_amount: 1500, paid_amount: 0, balance_amount: 1500, status: 'unpaid', notes: '', business_id: 'biz-1', created_by: 'u1', created_at: '2026-01-03T10:00:00.000Z', updated_at: now, deleted_at: null, sync_status: 'synced' } as never,
    ]);
    await db.payments.bulkAdd([
      { id: 'p1', party_type: 'customer', party_id: 'c1', payment_date: '2026-01-04', direction: 'in', amount: 2000, method: 'cash', business_id: 'biz-1', created_by: 'u1', created_at: '2026-01-04T10:00:00.000Z', updated_at: now, deleted_at: null, sync_status: 'synced' } as never,
      { id: 'p2', party_type: 'customer', party_id: 'c1', payment_date: '2026-01-05', direction: 'in', amount: 500, method: 'cash', business_id: 'biz-1', created_by: 'u1', created_at: '2026-01-05T10:00:00.000Z', updated_at: now, deleted_at: null, sync_status: 'synced' } as never,
    ]);

    const res = await runInitialPaidMigration();
    expect(res.summary.appliedUpdates).toBe(3);

    const s1 = await db.sales.get('S1');
    const s2 = await db.sales.get('S2');
    const s3 = await db.sales.get('S3');
    expect(s1?.initial_paid).toBe(0);
    expect(s2?.initial_paid).toBe(0);
    expect(s3?.initial_paid).toBe(0);
    expect([s1?.paid_amount, s1?.balance_amount, s1?.status]).toEqual([1000, 0, 'paid']);
    expect([s2?.paid_amount, s2?.balance_amount, s2?.status]).toEqual([1500, 500, 'partial']);
    expect([s3?.paid_amount, s3?.balance_amount, s3?.status]).toEqual([0, 1500, 'unpaid']);

    const prof = await customerRepo.getByIdWithProfile('c1');
    expect(prof?.customer.balance_receivable).toBe(2500);

    const sq = await db.sync_queue.toArray();
    expect(sq).toHaveLength(3);
    expect(sq.every((q) => q.table_name === 'sales' && q.operation === 'update')).toBe(true);

    const res2 = await runInitialPaidMigration();
    expect(res2.summary.appliedUpdates).toBe(0);
    expect(await db.sync_queue.count()).toBe(3);
  });

  it('D2: supplier M5 raw-seeded migrates and enqueues 1 purchase update', async () => {
    const now = '2026-01-01T10:00:00.000Z';
    await db.suppliers.add({ id: 'sup1', name: 'S1', phone: '0300-2222222', address: 'A', opening_balance: 0, balance_payable: 1000, business_id: 'biz-1', created_by: 'u1', created_at: now, updated_at: now, deleted_at: null, sync_status: 'synced' } as never);
    await db.purchases.add({ id: 'P1', bill_no: 'PU-1', supplier_id: 'sup1', supplier_name: 'S1', bill_date: '2026-01-01', total_amount: 4000, paid_amount: 1500, balance_amount: 2500, status: 'partial', notes: '', business_id: 'biz-1', created_by: 'u1', created_at: now, updated_at: now, deleted_at: null, sync_status: 'synced' } as never);
    await db.payments.add({ id: 'p1', party_type: 'supplier', party_id: 'sup1', payment_date: '2026-01-02', direction: 'out', amount: 1500, method: 'cash', business_id: 'biz-1', created_by: 'u1', created_at: '2026-01-02T10:00:00.000Z', updated_at: now, deleted_at: null, sync_status: 'synced' } as never);

    await runInitialPaidMigration();
    const p1 = await db.purchases.get('P1');
    expect(p1?.initial_paid).toBe(0);
    expect([p1?.status, p1?.paid_amount, p1?.balance_amount]).toEqual(['partial', 1500, 2500]);
    const prof = await supplierRepo.getByIdWithProfile('sup1');
    expect(prof?.supplier.balance_payable).toBe(2500);
    const sq = await db.sync_queue.toArray();
    expect(sq).toHaveLength(1);
    expect(sq[0].table_name).toBe('purchases');
    expect(sq[0].operation).toBe('update');
  });

  it('D3: M7 needs_review leaves rows untouched and countBillsMissingInitialPaid === 1', async () => {
    const now = '2026-01-01T10:00:00.000Z';
    await db.customers.add({ id: 'c1', name: 'C1', phone: '0300-1111111', address: 'A', opening_balance: 0, balance_receivable: 0, business_id: 'biz-1', created_by: 'u1', created_at: now, updated_at: now, deleted_at: null, sync_status: 'synced' } as never);
    await db.sales.add({ id: 'S1', bill_no: 'INV-1', customer_id: 'c1', customer_name: 'C1', bill_date: '2026-01-01', due_date: '2026-01-08', total_amount: 1000, paid_amount: 1000, balance_amount: 0, status: 'paid', notes: '', business_id: 'biz-1', created_by: 'u1', created_at: now, updated_at: now, deleted_at: null, sync_status: 'synced' } as never);
    await db.payments.add({ id: 'p1', party_type: 'customer', party_id: 'c1', payment_date: '2026-01-02', direction: 'in', amount: 1000, method: 'cash', business_id: 'biz-1', created_by: 'u1', created_at: now, updated_at: now, deleted_at: '2026-01-03T10:00:00.000Z', sync_status: 'synced' } as never);

    const res = await runInitialPaidMigration();
    expect((await db.sales.get('S1'))?.initial_paid).toBeUndefined();
    expect(await db.sync_queue.count()).toBe(0);
    expect(res.parties[0].status).toBe('needs_review');
    expect(res.parties[0].reasons).toContain('deleted_payments');
    expect((await countBillsMissingInitialPaid()).sales).toBe(1);
  });

  it('D4: transaction failure for party A rolls back A while party B migrates', async () => {
    const now = '2026-01-01T10:00:00.000Z';
    await db.customers.bulkAdd([
      { id: 'cA', name: 'CA', phone: '0300-1111111', address: 'A', opening_balance: 0, balance_receivable: 1000, business_id: 'biz-1', created_by: 'u1', created_at: now, updated_at: now, deleted_at: null, sync_status: 'synced' } as never,
      { id: 'cB', name: 'CB', phone: '0300-2222222', address: 'B', opening_balance: 0, balance_receivable: 500, business_id: 'biz-1', created_by: 'u1', created_at: now, updated_at: now, deleted_at: null, sync_status: 'synced' } as never,
    ]);
    await db.sales.bulkAdd([
      { id: 'SA', bill_no: 'INV-A', customer_id: 'cA', customer_name: 'CA', bill_date: '2026-01-01', due_date: '2026-01-08', total_amount: 1000, paid_amount: 0, balance_amount: 1000, status: 'unpaid', notes: '', business_id: 'biz-1', created_by: 'u1', created_at: now, updated_at: now, deleted_at: null, sync_status: 'synced' } as never,
      { id: 'SB', bill_no: 'INV-B', customer_id: 'cB', customer_name: 'CB', bill_date: '2026-01-01', due_date: '2026-01-08', total_amount: 500, paid_amount: 0, balance_amount: 500, status: 'unpaid', notes: '', business_id: 'biz-1', created_by: 'u1', created_at: now, updated_at: now, deleted_at: null, sync_status: 'synced' } as never,
    ]);

    const origRefresh = partyCache.refreshPartyCache;
    const spy = vi.spyOn(partyCache, 'refreshPartyCache').mockImplementation(async (kind, id) => {
      if (id === 'cA') throw new Error('Simulated tx failure');
      return origRefresh(kind, id);
    });

    const res = await runInitialPaidMigration();
    spy.mockRestore();

    expect((await db.sales.get('SA'))?.initial_paid).toBeUndefined();
    expect((await db.sales.get('SB'))?.initial_paid).toBe(0);
    expect(res.parties.find((p) => p.id === 'cA')?.reasons).toContain('transaction_failed');
    expect(res.parties.find((p) => p.id === 'cB')?.status).toBe('migrated');
  });

  it('D6: already-V2 database produces zero updates and leaves snapshots identical', async () => {
    const now = new Date().toISOString();
    await db.products.add({ id: 'p-d6', name: 'Eggs', sku: 'EGG-D6', unit: 'pc', base_price: 100, purchase_price: 80, default_sale_rate: 100, default_purchase_rate: 80, stock_quantity: 1000, min_stock_alert: 10, reorder_level: 10, pack_size: 1, category: 'eggs', is_active: true, created_at: now, updated_at: now, deleted_at: null } as never);
    const cust = await customerRepo.create({ name: 'Cust D6', phone: '0300-3333333', address: 'A', opening_balance: 0 }, USER);
    await saleRepo.createSale({ customer_id: cust.id, bill_date: '2026-12-01', paid_amount: 200, items: [{ product_id: 'p-d6', unit: 'pc', quantity: 5, rate: 100 }] }, USER);

    const salesBefore = await db.sales.toArray();
    const purchasesBefore = await db.purchases.toArray();
    const sqBefore = await db.sync_queue.toArray();

    const res = await runInitialPaidMigration();
    expect(res.summary.appliedUpdates).toBe(0);
    expect(await db.sales.toArray()).toEqual(salesBefore);
    expect(await db.purchases.toArray()).toEqual(purchasesBefore);
    expect(await db.sync_queue.toArray()).toEqual(sqBefore);
  });
});
