import 'fake-indexeddb/auto';
import { describe, it, expect, beforeEach } from 'vitest';
import { addDaysISODate } from '../formatters';
import { db } from '../../db/database';
import { customerRepo, saleRepo } from '../../repositories/index';

const USER = {
  id: 'test-user',
  name: 'Test User',
  role: 'owner' as const,
  business_id: 'biz-1',
  business_name: 'Kazmi Eggs',
};

describe('Step 1d — addDaysISODate & sale due_date', () => {
  beforeEach(async () => {
    await db.delete();
    await db.open();
  });

  it('B2: addDaysISODate pure UTC calendar arithmetic', () => {
    expect(addDaysISODate('2026-12-01', 15)).toBe('2026-12-16');
    expect(addDaysISODate('2026-12-20', 15)).toBe('2027-01-04');
    expect(addDaysISODate('2028-02-20', 10)).toBe('2028-03-01');
    expect(addDaysISODate('2026-02-20', 10)).toBe('2026-03-02');
    expect(addDaysISODate('2026-12-31', 0)).toBe('2026-12-31');
    expect(addDaysISODate('2026-12-31', 1)).toBe('2027-01-01');
  });

  it('B3: createSale due_date defaults to bill_date + 7 and updateSale keeps stored due_date', async () => {
    const now = new Date().toISOString();
    await db.products.add({
      id: 'p-b3',
      name: 'Eggs',
      sku: 'EGG-B3',
      unit: 'pc',
      base_price: 100,
      purchase_price: 80,
      default_sale_rate: 100,
      default_purchase_rate: 80,
      stock_quantity: 1000,
      min_stock_alert: 10,
      reorder_level: 10,
      pack_size: 1,
      category: 'eggs',
      is_active: true,
      created_at: now,
      updated_at: now,
      deleted_at: null,
    } as never);
    const cust = await customerRepo.create(
      { name: 'Cust B3', phone: '0300-1112233', address: 'Addr', opening_balance: 0 },
      USER,
    );

    const s1 = await saleRepo.createSale(
      {
        customer_id: cust.id,
        bill_date: '2026-12-01',
        paid_amount: 0,
        items: [{ product_id: 'p-b3', unit: 'pc', quantity: 10, rate: 100 }],
      },
      USER,
    );
    expect(s1.due_date).toBe('2026-12-08');

    const s2 = await saleRepo.createSale(
      {
        customer_id: cust.id,
        bill_date: '2026-11-10',
        paid_amount: 0,
        items: [{ product_id: 'p-b3', unit: 'pc', quantity: 10, rate: 100 }],
      },
      USER,
    );
    expect(s2.due_date).toBe('2026-11-17');

    const s3 = await saleRepo.createSale(
      {
        customer_id: cust.id,
        bill_date: '2026-12-01',
        due_date: '2026-12-05',
        paid_amount: 0,
        items: [{ product_id: 'p-b3', unit: 'pc', quantity: 10, rate: 100 }],
      },
      USER,
    );
    expect(s3.due_date).toBe('2026-12-05');

    // Characterization: updateSale with no due_date keeps stored due_date unchanged
    const updated = await saleRepo.updateSale(
      s1.id,
      {
        customer_id: cust.id,
        bill_date: '2026-12-02',
        paid_amount: 0,
        items: [{ product_id: 'p-b3', unit: 'pc', quantity: 10, rate: 100 }],
      },
      USER,
    );
    expect(updated.due_date).toBe('2026-12-08');
  });
});
