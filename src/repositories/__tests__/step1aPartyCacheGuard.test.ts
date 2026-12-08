/**
 * STEP 1a (MONEY FIX V2) — throw safety (addendum §4 point 3).
 *
 * One invalid row must never blank the dashboard/lists: the bad party's refresh
 * is skipped by the guard (its previous cache is kept, no partial write), every
 * other party still computes, and getSummary() returns.
 *
 * Evidence rules: REAL repositories on fake-indexeddb; every expected value is
 * a hand-written literal (the frozen reference functions are never called here
 * to produce expectations).
 *
 * Run: npx vitest run src/repositories/__tests__/step1aPartyCacheGuard.test.ts
 */
import 'fake-indexeddb/auto';
import { beforeEach, describe, expect, it } from 'vitest';
import { db } from '../../db/database';
import { seedDatabaseIfEmpty } from '../../db/seed';
import { EGG_PRODUCT_ID } from '../../lib/eggUnits';
import { getTodayISODate } from '../../lib/formatters';
import { moneyGuardEvents, moneyGuardSkipped, resetMoneyGuard } from '../dexie/partyCache';
import { customerRepo, dashboardRepo, paymentRepo, saleRepo } from '../index';
import type { CurrentUser } from '../../types/models';

const USER: CurrentUser = {
  id: 'local_owner',
  business_id: 'local_business',
  name: 'Owner',
  business_name: 'Owner',
  role: 'owner',
};

describe('STEP 1a — money guard (addendum §4 point 3)', () => {
  beforeEach(async () => {
    await db.delete();
    await db.open();
    await seedDatabaseIfEmpty();
    resetMoneyGuard();
  });

  it('one bad row cannot blank dashboard/lists: the bad party keeps its old cache, every other party refreshes, getSummary() still returns', async () => {
    const good = await customerRepo.create(
      { name: 'Guard Good', phone: '0300-7770001', address: 'Chakwal', opening_balance: 0 },
      USER
    );
    const bad = await customerRepo.create(
      { name: 'Guard Bad', phone: '0300-7770002', address: 'Chakwal', opening_balance: 0 },
      USER
    );

    // Good: 30 x 100 = 3000 total, paid 0. Bad: 20 x 100 = 2000 total, paid 500.
    const goodSale = await saleRepo.createSale(
      { customer_id: good.id, paid_amount: 0, items: [{ product_id: EGG_PRODUCT_ID, unit: 'pc', quantity: 30, rate: 100 }] },
      USER
    );
    const badSale = await saleRepo.createSale(
      { customer_id: bad.id, paid_amount: 500, items: [{ product_id: EGG_PRODUCT_ID, unit: 'pc', quantity: 20, rate: 100 }] },
      USER
    );

    // Both caches start correct after create (refresh ran inside createSale).
    let badRow = (await db.sales.get(badSale.id))!;
    expect(badRow.paid_amount).toBe(500);
    expect(badRow.balance_amount).toBe(1500);
    expect(badRow.status).toBe('partial');
    let goodRow = (await db.sales.get(goodSale.id))!;
    expect(goodRow.paid_amount).toBe(0);
    expect(goodRow.balance_amount).toBe(3000);
    expect(goodRow.status).toBe('unpaid');

    // Corrupt ONE row: initial_paid 5000 > total 2000 — the frozen reference
    // throws (`partyLedger.ts:73-75`), so the guard must trip for this party.
    await db.sales.update(badSale.id, { initial_paid: 5000 });
    resetMoneyGuard();

    // 1) the bad party's refresh is skipped: its cache stays exactly as it was
    //    (no partial write — the row keeps its pre-corruption values).
    await paymentRepo.recordCustomerPayment(
      { party_id: bad.id, amount: 300, payment_date: getTodayISODate(), method: 'cash' },
      USER
    );
    badRow = (await db.sales.get(badSale.id))!;
    expect(badRow.paid_amount).toBe(500);
    expect(badRow.balance_amount).toBe(1500);
    expect(badRow.status).toBe('partial');
    expect(moneyGuardSkipped()).toBeGreaterThanOrEqual(1);
    expect(moneyGuardEvents().some((e) => e.kind === 'customer' && e.partyId === bad.id)).toBe(true);

    // 2) every OTHER party still refreshes AFTER the guard trip
    //    (3000 - 1000 = 2000 receivable, partial).
    await paymentRepo.recordCustomerPayment(
      { party_id: good.id, amount: 1000, payment_date: getTodayISODate(), method: 'cash' },
      USER
    );
    goodRow = (await db.sales.get(goodSale.id))!;
    expect(goodRow.paid_amount).toBe(1000);
    expect(goodRow.balance_amount).toBe(2000);
    expect(goodRow.status).toBe('partial');

    // 3) list read path never throws: both parties come back. The bad party is
    //    computed by the non-throwing arithmetic fallback:
    //    0 + 2000 - 5000 - 300 = -3300.
    const list = await customerRepo.getAllWithBalances();
    expect(list).toHaveLength(2);
    const goodBal = list.find((c) => c.id === good.id)!.balance_receivable;
    const badBal = list.find((c) => c.id === bad.id)!.balance_receivable;
    expect(goodBal).toBe(2000);
    expect(badBal).toBe(-3300);

    // 4) the dashboard still returns: good party receivable 2000,
    //    bad party fallback -3300 shows up as an advance of 3300.
    const summary = await dashboardRepo.getSummary();
    expect(summary.total_receivable).toBe(2000);
    expect(summary.total_customer_advance).toBe(3300);

    // 5) derived cache writes (and guard skips) never enqueue: the only 'sales'
    //    sync rows are the two creates — refresh wrote rows without enqueueing.
    const salesQueue = await db.sync_queue.where('table_name').equals('sales').toArray();
    expect(salesQueue).toHaveLength(2);
    expect(salesQueue.map((q) => q.operation).sort()).toEqual(['create', 'create']);
  });
});
