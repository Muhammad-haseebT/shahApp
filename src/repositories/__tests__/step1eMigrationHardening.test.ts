import 'fake-indexeddb/auto';
import { describe, it, expect, beforeEach } from 'vitest';
import { db } from '../../db/database';
import { countBillsMissingInitialPaid, runInitialPaidMigration } from '../dexie/initialPaidMigration';

describe('Step 1e Hardening — repository applier (H9-H11)', () => {
  beforeEach(async () => {
    await db.delete();
    await db.open();
  });

  it('H9: deleted bill updated & enqueued once even when live bill already has initial_paid', async () => {
    const now = '2026-01-01T10:00:00.000Z';
    await db.customers.add({ id: 'c1', name: 'C1', phone: '0300-1111111', address: 'A', opening_balance: 0, balance_receivable: 0, business_id: 'biz-1', created_by: 'u1', created_at: now, updated_at: now, deleted_at: null, sync_status: 'synced' } as never);
    await db.sales.bulkAdd([
      { id: 'L1', bill_no: 'INV-1', customer_id: 'c1', customer_name: 'C1', bill_date: '2026-01-01', due_date: '2026-01-08', total_amount: 500, paid_amount: 500, initial_paid: 500, balance_amount: 0, status: 'paid', notes: '', business_id: 'biz-1', created_by: 'u1', created_at: now, updated_at: now, deleted_at: null, sync_status: 'synced' } as never,
      { id: 'D1', bill_no: 'INV-2', customer_id: 'c1', customer_name: 'C1', bill_date: '2026-01-02', due_date: '2026-01-09', total_amount: 300, paid_amount: 300, balance_amount: 0, status: 'paid', notes: '', business_id: 'biz-1', created_by: 'u1', created_at: '2026-01-02T10:00:00.000Z', updated_at: now, deleted_at: '2026-01-03T10:00:00.000Z', sync_status: 'synced' } as never,
    ]);

    await runInitialPaidMigration();
    expect((await db.sales.get('D1'))?.initial_paid).toBe(300);
    const sq = await db.sync_queue.toArray();
    expect(sq).toHaveLength(1);
    expect(sq[0].table_name).toBe('sales');
    expect(sq[0].record_id).toBe('D1');
    expect(sq[0].operation).toBe('update');
    expect(await countBillsMissingInitialPaid()).toEqual({ sales: 0, purchases: 0 });

    await runInitialPaidMigration();
    expect(await db.sync_queue.count()).toBe(1);
  });

  it('H10: orphan sale is reported, never modified or enqueued', async () => {
    const now = '2026-01-01T10:00:00.000Z';
    await db.sales.add({ id: 'os1', bill_no: 'INV-9001', customer_id: 'ghost', customer_name: 'Ghost', bill_date: '2026-01-01', due_date: '2026-01-08', total_amount: 400, paid_amount: 400, balance_amount: 0, status: 'paid', notes: '', business_id: 'biz-1', created_by: 'u1', created_at: now, updated_at: now, deleted_at: null, sync_status: 'synced' } as never);

    const res = await runInitialPaidMigration();
    expect((await db.sales.get('os1'))?.initial_paid).toBeUndefined();
    expect(res.orphans).toEqual([{ table: 'sales', id: 'os1', bill_no: 'INV-9001', reason: 'party_not_found' }]);
    expect(await db.sync_queue.count()).toBe(0);
    expect((await countBillsMissingInitialPaid()).sales).toBe(1);
  });

  it('H11: initial_paid null stored -> reconstructed to 300 and cache updated', async () => {
    const now = '2026-01-01T10:00:00.000Z';
    await db.customers.add({ id: 'c1', name: 'C1', phone: '0300-1111111', address: 'A', opening_balance: 0, balance_receivable: 600, business_id: 'biz-1', created_by: 'u1', created_at: now, updated_at: now, deleted_at: null, sync_status: 'synced' } as never);
    await db.sales.add({ id: 'S1', bill_no: 'INV-1', customer_id: 'c1', customer_name: 'C1', bill_date: '2026-01-01', due_date: '2026-01-08', total_amount: 1000, paid_amount: 400, initial_paid: null, balance_amount: 600, status: 'partial', notes: '', business_id: 'biz-1', created_by: 'u1', created_at: now, updated_at: now, deleted_at: null, sync_status: 'synced' } as never);
    await db.payments.add({ id: 'p1', party_type: 'customer', party_id: 'c1', payment_date: '2026-01-02', direction: 'in', amount: 100, method: 'cash', business_id: 'biz-1', created_by: 'u1', created_at: '2026-01-02T10:00:00.000Z', updated_at: now, deleted_at: null, sync_status: 'synced' } as never);

    await runInitialPaidMigration();
    const s1 = await db.sales.get('S1');
    expect(s1?.initial_paid).toBe(300);
    expect([s1?.paid_amount, s1?.balance_amount, s1?.status]).toEqual([400, 600, 'partial']);
  });
});
