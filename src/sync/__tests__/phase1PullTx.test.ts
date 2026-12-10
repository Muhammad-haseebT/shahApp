// @vitest-environment jsdom
import 'fake-indexeddb/auto';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { db } from '../../db/database';
import * as partyCacheModule from '../../repositories/dexie/partyCache';
import { pullRemoteChanges, type SyncClient } from '../syncEngine';

describe('Phase 1a — Pull writes & cursors in one db.transaction; safe cache refresh after', () => {
  beforeEach(async () => {
    db.close();
    await db.delete();
    await db.open();
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('rolls back all tables and cursors if a later table write throws mid-pull', async () => {
    const t1 = '2026-12-01T10:00:00.000Z';
    const client: SyncClient = {
      ping: async () => true,
      upsertBatch: async () => ({ error: null }),
      pullPage: async (table, _b, _c, from) => {
        if (table === 'customers' && from === 0) {
          return {
            rows: [
              {
                id: 'c1',
                business_id: 'biz-1',
                name: 'Cust 1',
                phone: '0300-1111111',
                address: 'A',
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
            error: null,
          };
        }
        if (table === 'sales' && from === 0) {
          return {
            rows: [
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
                initial_paid: 0,
                paid_amount: 0,
                balance_amount: 1000,
                status: 'unpaid',
                notes: '',
                created_by: 'u1',
                created_at: t1,
                updated_at: t1,
                deleted_at: null,
                server_updated_at: t1,
              },
            ],
            error: null,
          };
        }
        return { rows: [], error: null };
      },
    };

    // Simulate failure when writing sales table
    const salesTable = db.tables.find((t) => t.name === 'sales')!;
    vi.spyOn(salesTable, 'bulkPut').mockRejectedValueOnce(new Error('Simulated disk write failure'));

    await expect(pullRemoteChanges(client, 'biz-1')).rejects.toThrow(/Simulated disk write failure/);

    // Because writes + cursors are in one db.transaction, customers & its cursor must also be rolled back!
    expect(await db.customers.count()).toBe(0);
    expect(await db.sync_meta.get('khata_sync_cursor:biz-1:customers')).toBeUndefined();
    expect(await db.sync_meta.get('khata_sync_cursor:biz-1:sales')).toBeUndefined();
  });

  it('commits pulled rows and cursors even if post-tx cache refresh throws', async () => {
    const t1 = '2026-12-01T10:00:00.000Z';
    const client: SyncClient = {
      ping: async () => true,
      upsertBatch: async () => ({ error: null }),
      pullPage: async (table, _b, _c, from) => {
        if (table === 'sales' && from === 0) {
          return {
            rows: [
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
                initial_paid: 0,
                paid_amount: 0,
                balance_amount: 1000,
                status: 'unpaid',
                notes: '',
                created_by: 'u1',
                created_at: t1,
                updated_at: t1,
                deleted_at: null,
                server_updated_at: t1,
              },
            ],
            error: null,
          };
        }
        return { rows: [], error: null };
      },
    };

    vi.spyOn(partyCacheModule, 'refreshCustomerPartyCache').mockRejectedValueOnce(new Error('Cache refresh boom'));

    const res = await pullRemoteChanges(client, 'biz-1');
    expect(res.error).toBeNull();
    expect(res.applied).toBe(1);
    expect(await db.sales.count()).toBe(1);
    expect((await db.sync_meta.get('khata_sync_cursor:biz-1:sales'))?.value).toBe(t1);
  });
});
