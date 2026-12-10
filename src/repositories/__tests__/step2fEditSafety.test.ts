// @vitest-environment jsdom
import 'fake-indexeddb/auto';
import { beforeEach, describe, expect, it } from 'vitest';
import { db } from '../../db/database';
import { purchaseRepo, saleRepo } from '../index';
import type { CurrentUser } from '../../types/models';

const USER: CurrentUser = {
  id: 'u1',
  business_id: 'biz-1',
  name: 'Owner',
  business_name: 'Owner',
  role: 'owner',
};

describe('Step 2f (F5) — Edit safety: block updateSale / updatePurchase when initial_paid is missing', () => {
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
      created_at: now,
      updated_at: now,
      deleted_at: null,
      sync_status: 'synced',
    });
    await db.suppliers.add({
      id: 'sup1',
      business_id: 'biz-1',
      name: 'Sup 1',
      phone: '0311-1111111',
      address: 'Addr',
      opening_balance: 0,
      notes: '',
      status: 'active',
      created_by: 'u1',
      created_at: now,
      updated_at: now,
      deleted_at: null,
      sync_status: 'synced',
    });
  });

  it('updateSale throws and leaves row unchanged when initial_paid is missing', async () => {
    const now = '2026-12-01T10:00:00.000Z';
    await db.sales.add({
      id: 's-no-ip',
      business_id: 'biz-1',
      bill_no: 'INV-1',
      customer_id: 'c1',
      customer_name: 'Cust 1',
      bill_date: '2026-12-01',
      due_date: '2026-12-08',
      total_amount: 1000,
      discount_amount: 0,
      paid_amount: 500,
      balance_amount: 500,
      status: 'partial',
      notes: '',
      created_by: 'u1',
      created_at: now,
      updated_at: now,
      deleted_at: null,
      sync_status: 'synced',
    });

    await expect(
      saleRepo.updateSale(
        's-no-ip',
        {
          customer_id: 'c1',
          bill_date: '2026-12-01',
          paid_amount: 500,
          items: [{ product_id: 'prod-1', unit: 'pc', quantity: 10, rate: 100 }],
        },
        USER,
      ),
    ).rejects.toThrow(/initial_paid/i);

    const row = await db.sales.get('s-no-ip');
    expect(row?.initial_paid).toBeUndefined();
    expect(row?.paid_amount).toBe(500);
  });

  it('updatePurchase throws and leaves row unchanged when initial_paid is missing', async () => {
    const now = '2026-12-01T10:00:00.000Z';
    await db.purchases.add({
      id: 'p-no-ip',
      business_id: 'biz-1',
      bill_no: 'PU-1',
      supplier_id: 'sup1',
      supplier_name: 'Sup 1',
      bill_date: '2026-12-01',
      total_amount: 1000,
      paid_amount: 500,
      balance_amount: 500,
      status: 'partial',
      notes: '',
      created_by: 'u1',
      created_at: now,
      updated_at: now,
      deleted_at: null,
      sync_status: 'synced',
    });

    await expect(
      purchaseRepo.updatePurchase(
        'p-no-ip',
        {
          supplier_id: 'sup1',
          bill_date: '2026-12-01',
          paid_amount: 500,
          items: [{ product_id: 'prod-1', unit: 'pc', quantity: 10, rate: 100 }],
        },
        USER,
      ),
    ).rejects.toThrow(/initial_paid/i);

    const row = await db.purchases.get('p-no-ip');
    expect(row?.initial_paid).toBeUndefined();
    expect(row?.paid_amount).toBe(500);
  });
});
