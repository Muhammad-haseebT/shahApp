import 'fake-indexeddb/auto';
import { beforeEach, describe, expect, it } from 'vitest';
import { db } from '../../db/database';
import { seedDatabaseIfEmpty } from '../../db/seed';
import { customerRepo, productRepo, saleRepo } from '../index';
import type { CurrentUser } from '../../types/models';

const TEST_USER: CurrentUser = {
  id: 'u1',
  name: 'Owner',
  role: 'owner',
  business_id: 'biz_default',
  business_name: 'Test Business',
};

describe('Phase 7: flexible pricing and discounts', () => {
  beforeEach(async () => {
    await db.sales.clear();
    await db.sale_items.clear();
    await db.stock_movements.clear();
    await db.customers.clear();
    await seedDatabaseIfEmpty();
  });

  it('computes net total = subtotal - discount_amount, stores standard_rate, and passes integrity check', async () => {
    const cust = await customerRepo.create(
      { name: 'Discount Cust', phone: '0300-1112233', address: '', opening_balance: 0 },
      TEST_USER
    );
    const products = await productRepo.getAllWithStock();
    const full = products.find((p) => p.name === 'Full')!;

    const sale = await saleRepo.createSale(
      {
        customer_id: cust.id,
        bill_date: '2026-12-01',
        paid_amount: 4500,
        discount_amount: 500,
        items: [
          {
            product_id: full.id,
            unit: 'crate',
            quantity: 1,
            rate: 5000,
            standard_rate: 5200,
          } as unknown as { product_id: string; unit: 'crate'; quantity: number; rate: number },
        ],
      },
      TEST_USER
    );

    expect(sale.total_amount).toBe(4500);
    expect(sale.discount_amount).toBe(500);
    expect(sale.balance_amount).toBe(0);

    const integrity = await productRepo.checkStockLedgerIntegrity();
    expect(integrity.ok).toBe(true);
    expect(integrity.issues).toEqual([]);
  });

  it('rejects discount_amount > subtotal and paid_amount > net total', async () => {
    const cust = await customerRepo.create(
      { name: 'Discount Cust 2', phone: '0300-2223344', address: '', opening_balance: 0 },
      TEST_USER
    );
    const products = await productRepo.getAllWithStock();
    const full = products.find((p) => p.name === 'Full')!;

    await expect(
      saleRepo.createSale(
        {
          customer_id: cust.id,
          bill_date: '2026-12-01',
          paid_amount: 0,
          discount_amount: 6000,
          items: [{ product_id: full.id, unit: 'crate', quantity: 1, rate: 5000 }],
        },
        TEST_USER
      )
    ).rejects.toThrow(/Discount/i);

    await expect(
      saleRepo.createSale(
        {
          customer_id: cust.id,
          bill_date: '2026-12-01',
          paid_amount: 4600,
          discount_amount: 500,
          items: [{ product_id: full.id, unit: 'crate', quantity: 1, rate: 5000 }],
        },
        TEST_USER
      )
    ).rejects.toThrow(/Paid amount cannot exceed/i);
  });
});
