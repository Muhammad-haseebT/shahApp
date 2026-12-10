// @vitest-environment jsdom
import 'fake-indexeddb/auto';
import { beforeEach, describe, expect, it } from 'vitest';
import { db } from '../../db/database';
import { customerRepo, paymentRepo, saleRepo } from '../../repositories/index';
import { pullRemoteChanges, type SyncClient } from '../syncEngine';
import type { CurrentUser } from '../../types/models';

const USER: CurrentUser = {
  id: 'u1',
  business_id: 'biz-1',
  name: 'Owner',
  business_name: 'Owner',
  role: 'owner',
};

describe('Step 2g (FIX 2 & FIX 3) — Pull soft-deleted rows without initial_paid & moved bill refresh', () => {
  beforeEach(async () => {
    db.close();
    await db.delete();
    await db.open();
    const now = '2026-12-01T10:00:00.000Z';
    await db.products.add({
      id: 'prod-1',
      business_id: 'biz-1',
      name: 'Full',
      sku: 'EGG-FULL',
      unit: 'pc',
      default_sale_rate: 100,
      default_purchase_rate: 80,
      reorder_level: 10,
      note: '',
      is_active: true,
      created_by: 'u1',
      created_at: now,
      updated_at: now,
      deleted_at: null,
      sync_status: 'synced',
    });
  });

  it('FIX 2: empty device + remote soft-deleted sale without initial_paid -> pull succeeds, cursor advances, balances unaffected', async () => {
    const t1 = '2026-12-02T10:00:00.000Z';
    const client: SyncClient = {
      ping: async () => true,
      upsertBatch: async () => ({ error: null }),
      pullPage: async (table, _b, _c, from) => {
        if (table === 'sales' && from === 0) {
          return {
            rows: [
              {
                id: 's-del',
                business_id: 'biz-1',
                bill_no: 'INV-DEL',
                customer_id: 'c1',
                customer_name: 'Cust 1',
                bill_date: '2026-12-01',
                due_date: '2026-12-08',
                total_amount: 2000,
                discount_amount: 0,
                // no initial_paid, but deleted_at is set
                paid_amount: 800,
                balance_amount: 1200,
                status: 'partial',
                notes: '',
                created_by: 'u1',
                created_at: t1,
                updated_at: t1,
                deleted_at: t1,
                server_updated_at: t1,
              },
            ],
            error: null,
          };
        }
        return { rows: [], error: null };
      },
    };

    const res = await pullRemoteChanges(client, 'biz-1');
    expect(res.error).toBeNull();
    expect((await db.sync_meta.get('khata_sync_cursor:biz-1:sales'))?.value).toBe(t1);
    const sDel = await db.sales.get('s-del');
    expect(sDel?.deleted_at).toBe(t1);
    expect(await customerRepo.getAllWithBalances()).toEqual([]);
  });

  it('FIX 3: pull moves bill B2 from Alice to Bob -> refreshes BOTH Alice (B1=500/500) and Bob (B2=0/1000)', async () => {
    const alice = await customerRepo.create(
      { name: 'Alice', phone: '0300-1000001', address: 'A', opening_balance: 0 },
      USER,
    );
    await new Promise((r) => setTimeout(r, 10));
    const bob = await customerRepo.create(
      { name: 'Bob', phone: '0300-1000002', address: 'B', opening_balance: 0 },
      USER,
    );
    await new Promise((r) => setTimeout(r, 10));

    const b2 = await saleRepo.createSale(
      {
        customer_id: alice.id,
        bill_date: '2026-03-01',
        paid_amount: 0,
        items: [{ product_id: 'prod-1', unit: 'pc', quantity: 10, rate: 100 }],
      },
      USER,
    );
    await new Promise((r) => setTimeout(r, 10));
    const b1 = await saleRepo.createSale(
      {
        customer_id: alice.id,
        bill_date: '2026-03-02',
        paid_amount: 0,
        items: [{ product_id: 'prod-1', unit: 'pc', quantity: 10, rate: 100 }],
      },
      USER,
    );
    await new Promise((r) => setTimeout(r, 10));
    await paymentRepo.recordCustomerPayment(
      { party_id: alice.id, amount: 500, payment_date: '2026-03-03', method: 'cash' },
      USER,
    );

    expect((await db.sales.get(b2.id))?.paid_amount).toBe(500);
    expect((await db.sales.get(b1.id))?.paid_amount).toBe(0);

    const futureTs = '2099-01-01T00:00:00.000Z';
    const b2Row = (await db.sales.get(b2.id))!;
    const client: SyncClient = {
      ping: async () => true,
      upsertBatch: async () => ({ error: null }),
      pullPage: async (table, _b, _c, from) => {
        if (table === 'sales' && from === 0) {
          return {
            rows: [
              {
                ...b2Row,
                customer_id: bob.id,
                customer_name: bob.name,
                updated_at: futureTs,
                server_updated_at: futureTs,
              },
            ],
            error: null,
          };
        }
        return { rows: [], error: null };
      },
    };

    const res = await pullRemoteChanges(client, 'biz-1');
    expect(res.error).toBeNull();

    const afterB1 = await db.sales.get(b1.id);
    const afterB2 = await db.sales.get(b2.id);
    expect([afterB1?.paid_amount, afterB1?.balance_amount]).toEqual([500, 500]);
    expect([afterB2?.paid_amount, afterB2?.balance_amount]).toEqual([0, 1000]);
  });
});
