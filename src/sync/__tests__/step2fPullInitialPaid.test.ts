// @vitest-environment jsdom
import 'fake-indexeddb/auto';
import { beforeEach, describe, expect, it } from 'vitest';
import { db } from '../../db/database';
import { customerRepo } from '../../repositories/index';
import { pullRemoteChanges, type SyncClient } from '../syncEngine';

function makeMockClient(pages: Record<string, Record<string, unknown>[]>): SyncClient {
  return {
    ping: async () => true,
    upsertBatch: async () => ({ error: null }),
    pullPage: async (table, _businessId, _cursor, from, to) => {
      const all = pages[table] ?? [];
      return { rows: all.slice(from, to + 1), error: null };
    },
  };
}

describe('Step 2f (F3) — pullRemoteChanges initial_paid guard & party cache refresh', () => {
  beforeEach(async () => {
    db.close();
    await db.delete();
    await db.open();
  });

  it('Case 1: local bill has initial_paid=0, newer remote without initial_paid keeps local initial_paid=0 and refreshes cache', async () => {
    const t0 = '2026-12-01T10:00:00.000Z';
    const t1 = '2026-12-02T10:00:00.000Z';
    await db.customers.add({
      id: 'c1',
      business_id: 'biz-1',
      name: 'Cust 1',
      phone: '0300-1111111',
      address: 'Addr',
      opening_balance: 0,
      notes: '',
      status: 'active',
      created_by: 'u1',
      created_at: t0,
      updated_at: t0,
      deleted_at: null,
      sync_status: 'synced',
    });
    await db.sales.add({
      id: 's1',
      business_id: 'biz-1',
      bill_no: 'INV-1',
      customer_id: 'c1',
      customer_name: 'Cust 1',
      bill_date: '2026-12-01',
      due_date: '2026-12-08',
      total_amount: 1000,
      discount_amount: 0,
      initial_paid: 0,
      paid_amount: 500,
      balance_amount: 500,
      status: 'partial',
      notes: '',
      created_by: 'u1',
      created_at: t0,
      updated_at: t0,
      deleted_at: null,
      sync_status: 'synced',
    });
    await db.payments.add({
      id: 'p1',
      business_id: 'biz-1',
      party_type: 'customer',
      party_id: 'c1',
      party_name: 'Cust 1',
      direction: 'in',
      amount: 500,
      payment_date: '2026-12-01',
      method: 'cash',
      reference_bill_id: null,
      note: '',
      created_by: 'u1',
      created_at: t0,
      updated_at: t0,
      deleted_at: null,
      sync_status: 'synced',
    });

    const client = makeMockClient({
      sales: [
        {
          id: 's1',
          business_id: 'biz-1',
          bill_no: 'INV-1',
          customer_id: 'c1',
          customer_name: 'Cust 1',
          bill_date: '2026-12-01',
          due_date: '2026-12-08',
          total_amount: 1000,
          discount_amount: 0,
          // no initial_paid on remote
          paid_amount: 0,
          balance_amount: 1000,
          status: 'unpaid',
          notes: '',
          created_by: 'u1',
          created_at: t0,
          updated_at: t1,
          deleted_at: null,
          server_updated_at: t1,
        },
      ],
    });

    const res = await pullRemoteChanges(client, 'biz-1');
    expect(res.error).toBeNull();

    const s1 = await db.sales.get('s1');
    expect(s1?.initial_paid).toBe(0);
    expect([s1?.paid_amount, s1?.balance_amount, s1?.status]).toEqual([500, 500, 'partial']);
    const prof = await customerRepo.getByIdWithProfile('c1');
    expect(prof?.customer.balance_receivable).toBe(500);
  });

  it('Case 2: empty device + remote bill without initial_paid aborts pull before any write, leaves cursor unchanged, returns error with count', async () => {
    const t1 = '2026-12-02T10:00:00.000Z';
    const client = makeMockClient({
      customers: [
        {
          id: 'c1',
          business_id: 'biz-1',
          name: 'Cust 1',
          phone: '0300-1111111',
          address: 'Addr',
          opening_balance: 0,
          notes: '',
          status: 'active',
          created_by: 'u1',
          created_at: t1,
          updated_at: t1,
          deleted_at: null,
          server_updated_at: t1,
        },
      ],
      sales: [
        {
          id: 's1',
          business_id: 'biz-1',
          bill_no: 'INV-1',
          customer_id: 'c1',
          customer_name: 'Cust 1',
          bill_date: '2026-12-01',
          due_date: '2026-12-08',
          total_amount: 2000,
          discount_amount: 0,
          // no initial_paid
          paid_amount: 800,
          balance_amount: 1200,
          status: 'partial',
          notes: '',
          created_by: 'u1',
          created_at: t1,
          updated_at: t1,
          deleted_at: null,
          server_updated_at: t1,
        },
      ],
    });

    const res = await pullRemoteChanges(client, 'biz-1');
    expect(res.error).toMatch(/1/);
    expect(res.error).toMatch(/initial_paid/i);
    expect(await db.customers.count()).toBe(0);
    expect(await db.sales.count()).toBe(0);
    expect(await db.sync_meta.get('sync_cursor:biz-1:sales')).toBeUndefined();
    expect(await db.sync_meta.get('sync_cursor:biz-1:customers')).toBeUndefined();
  });
});
