import 'fake-indexeddb/auto';
import { describe, it, expect, beforeEach } from 'vitest';
import { db } from '../../db/database';
import { customerRepo, paymentRepo, purchaseRepo, saleRepo, supplierRepo } from '../../repositories/index';

const USER = {
  id: 'test-user',
  name: 'Test User',
  role: 'owner' as const,
  business_id: 'biz-1',
  business_name: 'Kazmi Eggs',
};

describe('Step 1d — stored status follows cache (T11, T12)', () => {
  beforeEach(async () => {
    await db.delete();
    await db.open();
    const now = new Date().toISOString();
    await db.products.add({
      id: 'p-st',
      name: 'Eggs',
      sku: 'EGG-ST',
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
  });

  it('T11: customer bill 1000 -> payment 500 (partial) -> payment 500 (paid) on db.sales', async () => {
    const cust = await customerRepo.create(
      { name: 'Cust T11', phone: '0300-1110011', address: 'Addr', opening_balance: 0 },
      USER,
    );
    const sale = await saleRepo.createSale(
      {
        customer_id: cust.id,
        bill_date: '2026-12-01',
        paid_amount: 0,
        items: [{ product_id: 'p-st', unit: 'pc', quantity: 10, rate: 100 }],
      },
      USER,
    );
    await paymentRepo.recordCustomerPayment(
      { party_id: cust.id, amount: 500, payment_date: '2026-12-01', method: 'cash' },
      USER,
    );
    expect((await db.sales.get(sale.id))?.status).toBe('partial');

    await paymentRepo.recordCustomerPayment(
      { party_id: cust.id, amount: 500, payment_date: '2026-12-02', method: 'cash' },
      USER,
    );
    expect((await db.sales.get(sale.id))?.status).toBe('paid');
  });

  it('T12: supplier bill 1000 -> payment 500 (partial) -> payment 500 (paid) on db.purchases', async () => {
    const sup = await supplierRepo.create(
      { name: 'Sup T12', phone: '0300-2220022', address: 'Addr', opening_balance: 0 },
      USER,
    );
    const pur = await purchaseRepo.createPurchase(
      {
        supplier_id: sup.id,
        bill_date: '2026-12-01',
        paid_amount: 0,
        items: [{ product_id: 'p-st', unit: 'pc', quantity: 10, rate: 100 }],
      },
      USER,
    );
    await paymentRepo.recordSupplierPayment(
      { party_id: sup.id, amount: 500, payment_date: '2026-12-01', method: 'cash' },
      USER,
    );
    expect((await db.purchases.get(pur.id))?.status).toBe('partial');

    await paymentRepo.recordSupplierPayment(
      { party_id: sup.id, amount: 500, payment_date: '2026-12-02', method: 'cash' },
      USER,
    );
    expect((await db.purchases.get(pur.id))?.status).toBe('paid');
  });
});
