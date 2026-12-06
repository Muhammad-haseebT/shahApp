import 'fake-indexeddb/auto';
import { beforeEach, describe, expect, it } from 'vitest';
import { db } from '../../db/database';
import { computePartyLedger } from '../../lib/money/partyLedger';
import { buildPartyStatement } from '../../lib/statementBuilder';
import {
  customerRepo,
  dashboardRepo,
  paymentRepo,
  purchaseRepo,
  saleRepo,
  supplierRepo,
} from '../index';
import type { CurrentUser } from '../../types/models';

const OWNER: CurrentUser = {
  id: 'owner-1',
  name: 'Owner',
  role: 'owner',
  business_id: 'local_business',
  business_name: 'Kazmi Eggs',
};

async function resetDb() {
  await db.delete();
  await db.open();
  await db.products.add({
    id: 'prod-full',
    business_id: 'local_business',
    created_by: OWNER.id,
    created_at: new Date().toISOString(),
    updated_at: new Date().toISOString(),
    deleted_at: null,
    sync_status: 'pending',
    name: 'Full',
    sku: 'FULL',
    unit: 'pc',
    default_sale_rate: 100,
    default_purchase_rate: 90,
    reorder_level: 10,
    is_active: true,
    note: '',
  });
}

describe('Phase 15-1 Money — Repository Golden & Random-Sequence Tests', () => {
  beforeEach(async () => {
    await resetDb();
  });

  it('G1-G3: customer bills + FIFO payments + overpayment advance', async () => {
    const cust = await customerRepo.create({ name: 'Ali', phone: '0300-1111111', address: 'Chakwal', opening_balance: 0 }, OWNER);
    const prod = { id: 'prod-full' };

    const s1 = await saleRepo.createSale({
      customer_id: cust.id,
      bill_date: '2026-11-01',
      paid_amount: 0,
      items: [{ product_id: prod.id, unit: 'pc', quantity: 10, rate: 100 }],
    }, OWNER);
    const s2 = await saleRepo.createSale({
      customer_id: cust.id,
      bill_date: '2026-11-02',
      paid_amount: 500,
      items: [{ product_id: prod.id, unit: 'pc', quantity: 20, rate: 100 }],
    }, OWNER);
    const s3 = await saleRepo.createSale({
      customer_id: cust.id,
      bill_date: '2026-11-03',
      paid_amount: 0,
      items: [{ product_id: prod.id, unit: 'pc', quantity: 30, rate: 100 }],
    }, OWNER);

    await paymentRepo.recordCustomerPayment({ party_id: cust.id, amount: 2000, payment_date: '2026-11-04', method: 'cash' }, OWNER);
    let ledger = await customerRepo.getPartyLedger(cust.id);
    expect(ledger.balance).toBe(3500);
    expect(ledger.bills.find((b) => b.id === s1.id)?.status).toBe('paid');
    expect(ledger.bills.find((b) => b.id === s2.id)?.balance).toBe(500);
    expect(ledger.bills.find((b) => b.id === s3.id)?.status).toBe('unpaid');

    await paymentRepo.recordCustomerPayment({ party_id: cust.id, amount: 600, payment_date: '2026-11-05', method: 'cash' }, OWNER);
    ledger = await customerRepo.getPartyLedger(cust.id);
    expect(ledger.balance).toBe(2900);
    expect(ledger.bills.find((b) => b.id === s2.id)?.status).toBe('paid');
    expect(ledger.bills.find((b) => b.id === s3.id)?.balance).toBe(2900);

    await paymentRepo.recordCustomerPayment({ party_id: cust.id, amount: 3000, payment_date: '2026-11-06', method: 'cash' }, OWNER);
    ledger = await customerRepo.getPartyLedger(cust.id);
    expect(ledger.balance).toBe(-100);
    expect(ledger.advance).toBe(100);
    expect(ledger.bills.every((b) => b.status === 'paid')).toBe(true);
  });

  it('G4-G6: supplier opening -1000, purchase 2500, payment 2000 -> -500 (advance 500)', async () => {
    const sup = await supplierRepo.create({ name: 'Farm', phone: '0300-2222222', address: 'Chakwal', opening_balance: -1000 }, OWNER);
    const prod = { id: 'prod-full' };

    await purchaseRepo.createPurchase({
      supplier_id: sup.id,
      bill_date: '2026-11-01',
      paid_amount: 0,
      items: [{ product_id: prod.id, unit: 'pc', quantity: 25, rate: 100 }],
    }, OWNER);
    await paymentRepo.recordSupplierPayment({ party_id: sup.id, amount: 2000, payment_date: '2026-11-02', method: 'cash' }, OWNER);

    const ledger = await supplierRepo.getPartyLedger(sup.id);
    expect(ledger.balance).toBe(-500);
    expect(ledger.advance).toBe(500);
  });

  it('300-sequence random-sequence test: repo, profile, statement, and dashboard agree with computePartyLedger', async () => {
    const cust = await customerRepo.create({ name: 'RandCust', phone: '0300-3333333', address: 'Chakwal', opening_balance: 500 }, OWNER);
    const prod = { id: 'prod-full' };

    let seed = 42;
    const rand = (max: number) => {
      seed = (seed * 1664525 + 1013904223) % 4294967296;
      return seed % max;
    };

    for (let i = 0; i < 300; i++) {
      const op = rand(3);
      const day = String(1 + (i % 28)).padStart(2, '0');
      const date = `2026-11-${day}`;
      if (op < 2) {
        const total = (1 + rand(20)) * 100;
        const paid = rand(total + 1);
        await saleRepo.createSale({
          customer_id: cust.id,
          bill_date: date,
          paid_amount: paid,
          items: [{ product_id: prod.id, unit: 'pc', quantity: total / 100, rate: 100 }],
        }, OWNER);
      } else {
        const amt = (1 + rand(15)) * 100;
        await paymentRepo.recordCustomerPayment({ party_id: cust.id, amount: amt, payment_date: date, method: 'cash' }, OWNER);
      }
    }

    const ledger = await customerRepo.getPartyLedger(cust.id);
    const profile = await customerRepo.getByIdWithProfile(cust.id);
    const dash = await dashboardRepo.getSummary('month');
    const stmt = buildPartyStatement({
      party_name: cust.name,
      party_phone: cust.phone,
      party_type: 'customer',
      opening_balance: cust.opening_balance,
      bills: profile!.recent_bills,
      payments: profile!.payments,
      start_date: '2026-11-01',
      end_date: '2026-11-30',
    });

    const rawSales = await db.sales.where('customer_id').equals(cust.id).filter((s) => s.deleted_at === null).toArray();
    const rawPayments = await db.payments.where('party_id').equals(cust.id).filter((p) => p.deleted_at === null).toArray();
    const expected = computePartyLedger(
      cust.opening_balance,
      rawSales.map((s) => ({ id: s.id, date: s.bill_date, createdAt: s.created_at, total: s.total_amount, initialPaid: s.paid_amount })),
      rawPayments.map((p) => ({ id: p.id, date: p.payment_date, createdAt: p.created_at, amount: p.amount }))
    );

    expect(ledger.balance).toBe(expected.balance);
    expect(profile!.customer.balance_receivable).toBe(expected.balance);
    expect(stmt.closing_balance).toBe(expected.balance);
    expect(dash.total_receivable).toBe(Math.max(0, expected.balance));
  });
});
