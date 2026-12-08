/**
 * STEP 1a (MONEY FIX V2) — edit forms read/write `initial_paid`
 * (agent-notes/MONEY_DESIGN_ADDENDUM.md §4 point 1).
 *
 * Evidence rules honoured here:
 *  - REAL repositories on fake-indexeddb (no mocks).
 *  - ORACLE RULE: every expected value is a hand-written literal. The frozen
 *    reference functions under src/lib/money are NEVER imported or called here.
 *
 * Run: npx vitest run src/repositories/__tests__/step1aEditFormsInitialPaid.test.ts
 */
import 'fake-indexeddb/auto';
import { beforeEach, describe, expect, it } from 'vitest';
import { db } from '../../db/database';
import { seedDatabaseIfEmpty } from '../../db/seed';
import { EGG_PRODUCT_ID } from '../../lib/eggUnits';
import { getTodayISODate } from '../../lib/formatters';
import { customerRepo, paymentRepo, purchaseRepo, saleRepo, supplierRepo } from '../index';
import type { CurrentUser } from '../../types/models';

const USER: CurrentUser = {
  id: 'local_owner',
  business_id: 'local_business',
  name: 'Owner',
  business_name: 'Owner',
  role: 'owner',
};

describe('STEP 1a — initial_paid on the edit path (addendum §4 point 1)', () => {
  beforeEach(async () => {
    await db.delete();
    await db.open();
    await seedDatabaseIfEmpty();
    await customerRepo.create(
      { name: 'Edit Form Cust', phone: '0300-1110001', address: 'Chakwal', opening_balance: 0 },
      USER
    );
    await supplierRepo.create(
      { name: 'Edit Form Supp', phone: '0300-1110002', address: 'Chakwal', opening_balance: 0 },
      USER
    );
  });

  it('S1-4: updateSale rejects total lowered below initial_paid with a validation error and writes nothing', async () => {
    const cust = (await customerRepo.getAllWithBalances())[0];
    // 10 x 500 = 5000 total, paid 3000 at billing -> initial_paid 3000
    const sale = await saleRepo.createSale(
      {
        customer_id: cust.id,
        paid_amount: 3000,
        items: [{ product_id: EGG_PRODUCT_ID, unit: 'pc', quantity: 10, rate: 500 }],
      },
      USER
    );
    expect(sale.initial_paid).toBe(3000);

    const before = {
      row: await db.sales.get(sale.id),
      items: await db.sale_items.toArray(),
      movements: await db.stock_movements.toArray(),
      sync: await db.sync_queue.toArray(),
    };

    // Lower the bill to 100 total — below the 3000 recorded at billing.
    await expect(
      saleRepo.updateSale(
        sale.id,
        {
          customer_id: cust.id,
          paid_amount: 100,
          items: [{ product_id: EGG_PRODUCT_ID, unit: 'pc', quantity: 1, rate: 100 }],
        },
        USER
      )
    ).rejects.toThrow(
      'Bill total (PKR 100) cannot be lower than the paid amount recorded at billing (PKR 3000)'
    );

    // Writes nothing: the row (incl. updated_at), items, movements and the
    // sync queue are byte-for-byte what they were before the rejected edit.
    expect(await db.sales.get(sale.id)).toEqual(before.row);
    expect(await db.sale_items.toArray()).toEqual(before.items);
    expect(await db.stock_movements.toArray()).toEqual(before.movements);
    expect(await db.sync_queue.toArray()).toEqual(before.sync);
  });

  it('S1-4: updatePurchase rejects total lowered below initial_paid with a validation error and writes nothing', async () => {
    const supp = (await supplierRepo.getAllWithBalances())[0];
    // 10 x 500 = 5000 total, paid 3000 at billing -> initial_paid 3000
    const purchase = await purchaseRepo.createPurchase(
      {
        supplier_id: supp.id,
        paid_amount: 3000,
        items: [{ product_id: EGG_PRODUCT_ID, unit: 'pc', quantity: 10, rate: 500 }],
      },
      USER
    );
    expect(purchase.initial_paid).toBe(3000);

    const before = {
      row: await db.purchases.get(purchase.id),
      items: await db.purchase_items.toArray(),
      movements: await db.stock_movements.toArray(),
      sync: await db.sync_queue.toArray(),
    };

    await expect(
      purchaseRepo.updatePurchase(
        purchase.id,
        {
          supplier_id: supp.id,
          paid_amount: 100,
          items: [{ product_id: EGG_PRODUCT_ID, unit: 'pc', quantity: 1, rate: 100 }],
        },
        USER
      )
    ).rejects.toThrow(
      'Bill total (PKR 100) cannot be lower than the paid amount recorded at billing (PKR 3000)'
    );

    expect(await db.purchases.get(purchase.id)).toEqual(before.row);
    expect(await db.purchase_items.toArray()).toEqual(before.items);
    expect(await db.stock_movements.toArray()).toEqual(before.movements);
    expect(await db.sync_queue.toArray()).toEqual(before.sync);
  });

  it('create writes initial_paid = paid_amount and an edited paid field persists as initial_paid (sale + purchase)', async () => {
    const cust = (await customerRepo.getAllWithBalances())[0];
    const supp = (await supplierRepo.getAllWithBalances())[0];

    // --- sale ---
    const sale = await saleRepo.createSale(
      {
        customer_id: cust.id,
        paid_amount: 1500,
        items: [{ product_id: EGG_PRODUCT_ID, unit: 'pc', quantity: 10, rate: 500 }],
      },
      USER
    );
    expect(sale.initial_paid).toBe(1500);
    let saleRow = (await db.sales.get(sale.id))!;
    expect(saleRow.initial_paid).toBe(1500);
    expect(saleRow.paid_amount).toBe(1500);
    expect(saleRow.balance_amount).toBe(3500);
    expect(saleRow.status).toBe('partial');

    // Editing the paid field is an economic change: it persists as initial_paid
    // and the derived cache follows (5000 - 2000 = 3000).
    await saleRepo.updateSale(
      sale.id,
      {
        customer_id: cust.id,
        paid_amount: 2000,
        items: [{ product_id: EGG_PRODUCT_ID, unit: 'pc', quantity: 10, rate: 500 }],
      },
      USER
    );
    saleRow = (await db.sales.get(sale.id))!;
    expect(saleRow.initial_paid).toBe(2000);
    expect(saleRow.paid_amount).toBe(2000);
    expect(saleRow.balance_amount).toBe(3000);
    expect(saleRow.status).toBe('partial');
    const saleOps = (await db.sync_queue.where('record_id').equals(sale.id).toArray())
      .map((q) => q.operation)
      .sort();
    expect(saleOps).toEqual(['create', 'update']); // exactly one update per mutation

    // --- purchase ---
    const purchase = await purchaseRepo.createPurchase(
      {
        supplier_id: supp.id,
        paid_amount: 1500,
        items: [{ product_id: EGG_PRODUCT_ID, unit: 'pc', quantity: 10, rate: 500 }],
      },
      USER
    );
    expect(purchase.initial_paid).toBe(1500);
    await purchaseRepo.updatePurchase(
      purchase.id,
      {
        supplier_id: supp.id,
        paid_amount: 2000,
        items: [{ product_id: EGG_PRODUCT_ID, unit: 'pc', quantity: 10, rate: 500 }],
      },
      USER
    );
    const purchaseRow = (await db.purchases.get(purchase.id))!;
    expect(purchaseRow.initial_paid).toBe(2000);
    expect(purchaseRow.paid_amount).toBe(2000);
    expect(purchaseRow.balance_amount).toBe(3000);
    expect(purchaseRow.status).toBe('partial');
  });

  it('edit form prefill reads initial_paid (not the derived paid cache) and a no-change save keeps both', async () => {
    const cust = (await customerRepo.getAllWithBalances())[0];
    const sale = await saleRepo.createSale(
      {
        customer_id: cust.id,
        paid_amount: 0,
        items: [{ product_id: EGG_PRODUCT_ID, unit: 'pc', quantity: 5, rate: 1000 }],
      },
      USER
    );
    // A later payment moves the DERIVED cache only — initial_paid stays 0.
    await paymentRepo.recordCustomerPayment(
      { party_id: cust.id, amount: 1000, payment_date: getTodayISODate(), method: 'cash' },
      USER
    );
    let row = (await db.sales.get(sale.id))!;
    expect(row.initial_paid).toBe(0);
    expect(row.paid_amount).toBe(1000);
    expect(row.balance_amount).toBe(4000);
    expect(row.status).toBe('partial');

    // The S11 edit-form model (S11_NewSaleScreen.tsx:108):
    // prefill = initial_paid ?? paid_amount -> 0, never the derived 1000.
    const formPaid = row.initial_paid ?? row.paid_amount;
    expect(formPaid).toBe(0);

    const before = {
      sales: await db.sales.toArray(),
      sync: await db.sync_queue.toArray(),
    };

    // Saving the unchanged form is a no-op: no row write (incl. updated_at),
    // no sync enqueue, and the derived cache survives untouched.
    await saleRepo.updateSale(
      sale.id,
      {
        customer_id: cust.id,
        bill_date: row.bill_date,
        due_date: row.due_date,
        paid_amount: formPaid,
        discount_amount: row.discount_amount,
        notes: row.notes,
        items: [{ product_id: EGG_PRODUCT_ID, unit: 'pc', quantity: 5, rate: 1000 }],
      },
      USER
    );

    expect(await db.sales.toArray()).toEqual(before.sales);
    expect(await db.sync_queue.toArray()).toEqual(before.sync);
    row = (await db.sales.get(sale.id))!;
    expect(row.initial_paid).toBe(0);
    expect(row.paid_amount).toBe(1000);
    expect(row.balance_amount).toBe(4000);
    expect(row.status).toBe('partial');
  });
});
