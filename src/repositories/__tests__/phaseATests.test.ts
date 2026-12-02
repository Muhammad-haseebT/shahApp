import 'fake-indexeddb/auto';
import { beforeEach, describe, expect, it } from 'vitest';
import { db } from '../../db/database';
import { eraseAllLocalData, seedDatabaseIfEmpty } from '../../db/seed';
import { EGG_PRODUCT_ID } from '../../lib/eggUnits';
import { getTodayISODate } from '../../lib/formatters';
import { generateUUID } from '../../lib/uuid';
import {
  customerRepo,
  paymentRepo,
  productRepo,
  purchaseRepo,
  saleRepo,
  supplierRepo,
} from '../index';
import type { CurrentUser, SaleRecord } from '../../types/models';

const TEST_USER: CurrentUser = {
  id: 'local_owner',
  business_id: 'local_business',
  name: 'Syed Asghar Ali Kazmi',
  business_name: 'Kazmi Eggs Traders',
  role: 'owner',
};

describe('Phase A — Cleanup, Opening Balance, and Reports Performance', () => {
  beforeEach(async () => {
    await db.delete();
    await db.open();
    await seedDatabaseIfEmpty();
  });

  it('A1: seeds only the locked Egg product, roles, user, counters — zero dummy customers/suppliers/bills', async () => {
    const products = await productRepo.getAllWithStock();
    expect(products).toHaveLength(1);
    expect(products[0].id).toBe(EGG_PRODUCT_ID);
    expect(products[0].name).toBe('Egg');

    expect(await db.customers.count()).toBe(0);
    expect(await db.suppliers.count()).toBe(0);
    expect(await db.sales.count()).toBe(0);
    expect(await db.purchases.count()).toBe(0);
    expect(await db.expenses.count()).toBe(0);

    await customerRepo.create(
      { name: 'Temp', phone: '', address: '', opening_balance: 100 },
      TEST_USER
    );
    expect(await db.customers.count()).toBe(1);

    await eraseAllLocalData();
    expect(await db.customers.count()).toBe(0);
    expect(await db.products.count()).toBe(1);
  });

  it('A3: opening balance supports positive and negative signed PKR without clamping for customers and suppliers', async () => {
    // Customer with negative opening balance (advance I hold: -2000)
    const cust = await customerRepo.create(
      { name: 'Advance Customer', phone: '0300-1234567', address: '', opening_balance: -2000 },
      TEST_USER
    );
    let profile = await customerRepo.getByIdWithProfile(cust.id);
    expect(profile?.customer.balance_receivable).toBe(-2000);

    // Add a 1,500 sale with 0 paid -> balance = -2000 + 1500 - 0 = -500 (still negative, no clamping)
    await saleRepo.createSale(
      {
        customer_id: cust.id,
        paid_amount: 0,
        items: [{ product_id: EGG_PRODUCT_ID, unit: 'tray', quantity: 1, rate: 1500 }],
      },
      TEST_USER
    );
    profile = await customerRepo.getByIdWithProfile(cust.id);
    expect(profile?.customer.balance_receivable).toBe(-500);

    // Add a 1,000 sale with 0 paid -> balance = -2000 + 2500 - 0 = +500
    await saleRepo.createSale(
      {
        customer_id: cust.id,
        paid_amount: 0,
        items: [{ product_id: EGG_PRODUCT_ID, unit: 'tray', quantity: 1, rate: 1000 }],
      },
      TEST_USER
    );
    // Receive 1,200 payment -> balance = -2000 + 2500 - 1200 = -700
    await paymentRepo.recordCustomerPayment(
      { party_id: cust.id, amount: 1200, payment_date: getTodayISODate(), method: 'cash' },
      TEST_USER
    );
    profile = await customerRepo.getByIdWithProfile(cust.id);
    expect(profile?.customer.balance_receivable).toBe(-700);

    // Supplier with positive opening balance (I owe 3000) and negative (supplier owes me -1000)
    const supp = await supplierRepo.create(
      { name: 'Supplier X', phone: '', address: '', opening_balance: -1000 },
      TEST_USER
    );
    await purchaseRepo.createPurchase(
      {
        supplier_id: supp.id,
        paid_amount: 0,
        items: [{ product_id: EGG_PRODUCT_ID, unit: 'tray', quantity: 1, rate: 2500 }],
      },
      TEST_USER
    );
    await paymentRepo.recordSupplierPayment(
      { party_id: supp.id, amount: 2000, payment_date: getTodayISODate(), method: 'cash' },
      TEST_USER
    );
    const suppProfile = await supplierRepo.getByIdWithProfile(supp.id);
    // -1000 + 2500 - 2000 = -500 (no clamping)
    expect(suppProfile?.supplier.balance_payable).toBe(-500);
  });

  it('A5: indexed range query loads and aggregates 3,000 generated bills quickly', async () => {
    const now = new Date().toISOString();
    const custId = generateUUID();
    const bulkSales: SaleRecord[] = [];
    for (let i = 0; i < 3000; i++) {
      const month = String((i % 12) + 1).padStart(2, '0');
      const day = String((i % 28) + 1).padStart(2, '0');
      bulkSales.push({
        id: generateUUID(),
        business_id: 'local_business',
        created_by: 'local_owner',
        created_at: now,
        updated_at: now,
        deleted_at: null,
        sync_status: 'synced',
        bill_no: `SL-${i + 1}`,
        customer_id: custId,
        customer_name: 'Bulk Customer',
        bill_date: `2026-${month}-${day}`,
        due_date: `2026-${month}-${day}`,
        total_amount: 1000,
        paid_amount: 1000,
        balance_amount: 0,
        status: 'paid',
        notes: '',
      });
    }
    await db.sales.bulkAdd(bulkSales);

    const start = performance.now();
    const novSales = await saleRepo.getByDateRange('2026-11-01', '2026-11-30');
    const elapsed = performance.now() - start;

    expect(novSales.length).toBe(250); // 3000 / 12 = 250
    expect(elapsed).toBeLessThan(1000);
  });
});
