// @vitest-environment jsdom
import 'fake-indexeddb/auto';
import { beforeEach, describe, expect, it } from 'vitest';
import { db } from '../../db/database';
import { getInvoiceSettings, setInvoiceSettings } from '../../lib/invoiceSettings';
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

describe('Step 2f (F8) — Settings pull reloads cache & refreshes all party caches', () => {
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

  it('pulling payment_allocation_opening=first reloads settings cache and refreshes party bill cache', async () => {
    setInvoiceSettings({ ...getInvoiceSettings(), payment_allocation_opening: 'last' });
    await new Promise((r) => setTimeout(r, 15));

    const cust = await customerRepo.create(
      { name: 'F8 Cust', phone: '0300-8888888', address: 'Addr', opening_balance: 500 },
      USER,
    );
    await new Promise((r) => setTimeout(r, 15));

    const bill = await saleRepo.createSale(
      {
        customer_id: cust.id,
        bill_date: '2026-12-01',
        paid_amount: 0,
        items: [{ product_id: 'prod-1', unit: 'pc', quantity: 10, rate: 100 }],
      },
      USER,
    );
    await new Promise((r) => setTimeout(r, 15));

    await paymentRepo.recordCustomerPayment(
      { party_id: cust.id, amount: 500, payment_date: '2026-12-02', method: 'cash' },
      USER,
    );
    await db.sync_queue.clear();

    const beforeBill = await db.sales.get(bill.id);
    expect([beforeBill?.paid_amount, beforeBill?.balance_amount]).toEqual([500, 500]);
    expect((await customerRepo.getByIdWithProfile(cust.id))?.customer.balance_receivable).toBe(1000);

    const futureTs = '2099-01-01T00:00:00.000Z';
    const nextSettings = { ...getInvoiceSettings(), payment_allocation_opening: 'first' };
    const client: SyncClient = {
      ping: async () => true,
      upsertBatch: async () => ({ error: null }),
      pullPage: async (table, _b, _c, from) => {
        if (table === 'app_settings' && from === 0) {
          return {
            rows: [
              {
                id: 'set-inv-remote',
                business_id: 'local_business',
                key: 'invoice_settings',
                value: nextSettings,
                created_by: 'u1',
                created_at: futureTs,
                updated_at: futureTs,
                deleted_at: null,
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
    expect(getInvoiceSettings().payment_allocation_opening).toBe('first');

    const afterBill = await db.sales.get(bill.id);
    expect([afterBill?.paid_amount, afterBill?.balance_amount]).toEqual([0, 1000]);
    expect((await customerRepo.getByIdWithProfile(cust.id))?.customer.balance_receivable).toBe(1000);
  });
});
