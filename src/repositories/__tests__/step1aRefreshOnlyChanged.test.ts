/**
 * STEP 1a (MONEY FIX V2) — refresh writes only changed rows (addendum §8).
 *
 *  - a mutation that changes one bill's cache writes ONLY that row;
 *  - a no-change save performs ZERO puts (the whole table, including
 *    updated_at, is byte-for-byte identical) and ZERO sync enqueues;
 *  - a voided (soft-deleted) bill is never a refresh write target: its stored
 *    paid/balance/status stay frozen while the rest of the party recomputes.
 *
 * Evidence rules: REAL repositories on fake-indexeddb; every expected value is
 * a hand-written literal (the frozen reference functions are never called here
 * to produce expectations).
 *
 * Run: npx vitest run src/repositories/__tests__/step1aRefreshOnlyChanged.test.ts
 */
import 'fake-indexeddb/auto';
import { beforeEach, describe, expect, it } from 'vitest';
import { db } from '../../db/database';
import { seedDatabaseIfEmpty } from '../../db/seed';
import { EGG_PRODUCT_ID } from '../../lib/eggUnits';
import { addDaysISODate, getTodayISODate } from '../../lib/formatters';
import { customerRepo, paymentRepo, saleRepo } from '../index';
import type { CurrentUser } from '../../types/models';

const USER: CurrentUser = {
  id: 'local_owner',
  business_id: 'local_business',
  name: 'Owner',
  business_name: 'Owner',
  role: 'owner',
};

async function makeParty(): Promise<string> {
  const cust = await customerRepo.create(
    { name: 'Refresh Only', phone: '0300-7770011', address: 'Chakwal', opening_balance: 0 },
    USER
  );
  return cust.id;
}

describe('STEP 1a — refreshPartyCache writes only changed rows (addendum §8)', () => {
  beforeEach(async () => {
    await db.delete();
    await db.open();
    await seedDatabaseIfEmpty();
  });

  it('refreshPartyCache writes only rows whose cache values changed: no-op mutation performs zero puts', async () => {
    const custId = await makeParty();
    const today = getTodayISODate();

    // Three bills on three dates so FIFO order is deterministic by bill_date:
    // B1 1000 (today-2), B2 1500 (today-1), B3 2000 (today) — all paid 0.
    const b1 = await saleRepo.createSale(
      { customer_id: custId, bill_date: addDaysISODate(today, -2), paid_amount: 0, items: [{ product_id: EGG_PRODUCT_ID, unit: 'pc', quantity: 10, rate: 100 }] },
      USER
    );
    const b2 = await saleRepo.createSale(
      { customer_id: custId, bill_date: addDaysISODate(today, -1), paid_amount: 0, items: [{ product_id: EGG_PRODUCT_ID, unit: 'pc', quantity: 15, rate: 100 }] },
      USER
    );
    const b3 = await saleRepo.createSale(
      { customer_id: custId, bill_date: today, paid_amount: 0, items: [{ product_id: EGG_PRODUCT_ID, unit: 'pc', quantity: 20, rate: 100 }] },
      USER
    );

    const beforePayment = {
      sales: await db.sales.toArray(),
      sync: await db.sync_queue.toArray(),
    };

    // One payment of 400 settles ONLY B1 (oldest) — 400/600/partial.
    await paymentRepo.recordCustomerPayment(
      { party_id: custId, amount: 400, payment_date: today, method: 'cash' },
      USER
    );

    const afterPayment = await db.sales.toArray();
    const b1Row = afterPayment.find((r) => r.id === b1.id)!;
    expect(b1Row.paid_amount).toBe(400);
    expect(b1Row.balance_amount).toBe(600);
    expect(b1Row.status).toBe('partial');

    // Untouched rows are byte-identical — same values AND same updated_at
    // (that is what "zero puts" looks like from outside).
    const b2Before = beforePayment.sales.find((r) => r.id === b2.id)!;
    const b2After = afterPayment.find((r) => r.id === b2.id)!;
    expect(b2After).toEqual(b2Before);
    const b3Before = beforePayment.sales.find((r) => r.id === b3.id)!;
    const b3After = afterPayment.find((r) => r.id === b3.id)!;
    expect(b3After).toEqual(b3Before);

    // The only new sync row is the payment itself — cache writes never enqueue.
    const afterSync = await db.sync_queue.toArray();
    const newSync = afterSync.filter((r) => !beforePayment.sync.some((b) => b.id === r.id));
    expect(newSync.map((r) => `${r.table_name}/${r.operation}`)).toEqual(['payments/create']);

    // No-change save through the edit-form model: ZERO puts anywhere
    // (sales incl. updated_at, items, movements) and ZERO new sync rows.
    const beforeSave = {
      sales: await db.sales.toArray(),
      items: await db.sale_items.toArray(),
      movements: await db.stock_movements.toArray(),
      sync: await db.sync_queue.toArray(),
    };
    const row = (await db.sales.get(b1.id))!;
    await saleRepo.updateSale(
      b1.id,
      {
        customer_id: custId,
        bill_date: row.bill_date,
        due_date: row.due_date,
        paid_amount: row.initial_paid ?? row.paid_amount, // form prefill = 0
        discount_amount: row.discount_amount,
        notes: row.notes,
        items: [{ product_id: EGG_PRODUCT_ID, unit: 'pc', quantity: 10, rate: 100 }],
      },
      USER
    );
    expect(await db.sales.toArray()).toEqual(beforeSave.sales);
    expect(await db.sale_items.toArray()).toEqual(beforeSave.items);
    expect(await db.stock_movements.toArray()).toEqual(beforeSave.movements);
    expect(await db.sync_queue.toArray()).toEqual(beforeSave.sync);
  });

  it('void (soft-deleted) bills are never refresh write targets: paid/balance/status stay frozen while the rest of the party refreshes', async () => {
    const custId = await makeParty();
    const today = getTodayISODate();

    const b1 = await saleRepo.createSale(
      { customer_id: custId, bill_date: addDaysISODate(today, -2), paid_amount: 0, items: [{ product_id: EGG_PRODUCT_ID, unit: 'pc', quantity: 10, rate: 100 }] },
      USER
    );
    const b2 = await saleRepo.createSale(
      { customer_id: custId, bill_date: addDaysISODate(today, -1), paid_amount: 0, items: [{ product_id: EGG_PRODUCT_ID, unit: 'pc', quantity: 15, rate: 100 }] },
      USER
    );
    const b3 = await saleRepo.createSale(
      { customer_id: custId, bill_date: today, paid_amount: 0, items: [{ product_id: EGG_PRODUCT_ID, unit: 'pc', quantity: 20, rate: 100 }] },
      USER
    );

    // 400 settles B1: 400/600/partial; B2/B3 untouched.
    await paymentRepo.recordCustomerPayment(
      { party_id: custId, amount: 400, payment_date: today, method: 'cash' },
      USER
    );
    const b1BeforeVoid = (await db.sales.get(b1.id))!;
    expect(b1BeforeVoid.paid_amount).toBe(400);
    expect(b1BeforeVoid.balance_amount).toBe(600);
    expect(b1BeforeVoid.status).toBe('partial');
    const b3BeforeVoid = (await db.sales.get(b3.id))!;

    await saleRepo.softDelete(b1.id, USER);

    // FROZEN: the voided row keeps its pre-void cache values exactly.
    const b1AfterVoid = (await db.sales.get(b1.id))!;
    expect(b1AfterVoid.deleted_at).not.toBeNull();
    expect(b1AfterVoid.paid_amount).toBe(400);
    expect(b1AfterVoid.balance_amount).toBe(600);
    expect(b1AfterVoid.status).toBe('partial');
    expect({
      paid: b1AfterVoid.paid_amount,
      balance: b1AfterVoid.balance_amount,
      status: b1AfterVoid.status,
    }).toEqual({
      paid: b1BeforeVoid.paid_amount,
      balance: b1BeforeVoid.balance_amount,
      status: b1BeforeVoid.status,
    });

    // The rest of the party recomputes: the 400 moves to B2 (1500 -> 400/1100/partial).
    const b2AfterVoid = (await db.sales.get(b2.id))!;
    expect(b2AfterVoid.paid_amount).toBe(400);
    expect(b2AfterVoid.balance_amount).toBe(1100);
    expect(b2AfterVoid.status).toBe('partial');

    // B3 still holds no allocation and was not rewritten (byte-identical).
    expect((await db.sales.get(b3.id))!).toEqual(b3BeforeVoid);

    // Void is a metadata flip for the frozen row: its only sync rows are the
    // original create and the delete — refresh never enqueues an 'update'.
    const b1Queue = await db.sync_queue.where('record_id').equals(b1.id).toArray();
    expect(b1Queue.map((q) => q.operation).sort()).toEqual(['create', 'delete']);
  });
});
