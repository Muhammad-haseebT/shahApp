import 'fake-indexeddb/auto';
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { db } from '../../db/database';
import { buildPeriodSummary } from '../periodSummary';
import {
  customerRepo,
  paymentRepo,
  purchaseRepo,
  saleRepo,
  supplierRepo,
} from '../../repositories/index';
import { moneyGuardEvents, moneyGuardSkipped, resetMoneyGuard } from '../../repositories/dexie/partyCache';

const USER = {
  id: 'test-user',
  name: 'Test User',
  role: 'owner' as const,
  business_id: 'biz-1',
  business_name: 'Kazmi Eggs',
};

async function seedFixture() {
  const now = new Date().toISOString();
  await db.products.add({
    id: 'p-pe',
    name: 'Eggs',
    sku: 'EGG-PE',
    unit: 'pc',
    base_price: 100,
    purchase_price: 80,
    default_sale_rate: 100,
    default_purchase_rate: 80,
    stock_quantity: 10000,
    min_stock_alert: 10,
    reorder_level: 10,
    pack_size: 1,
    category: 'eggs',
    is_active: true,
    created_at: now,
    updated_at: now,
    deleted_at: null,
  } as never);

  const custA = await customerRepo.create(
    { name: 'Cust A', phone: '0300-1111111', address: 'Addr A', opening_balance: 1000 },
    USER,
  );
  const custB = await customerRepo.create(
    { name: 'Cust B', phone: '0300-2222222', address: 'Addr B', opening_balance: 0 },
    USER,
  );
  const supS = await supplierRepo.create(
    { name: 'Sup S', phone: '0300-3333333', address: 'Addr S', opening_balance: 0 },
    USER,
  );

  const saleA1 = await saleRepo.createSale(
    {
      customer_id: custA.id,
      bill_date: '2026-11-10',
      paid_amount: 0,
      items: [{ product_id: 'p-pe', unit: 'pc', quantity: 40, rate: 100 }],
    },
    USER,
  );
  await paymentRepo.recordCustomerPayment(
    { party_id: custA.id, amount: 1500, payment_date: '2026-11-20', method: 'cash' },
    USER,
  );
  await saleRepo.createSale(
    {
      customer_id: custA.id,
      bill_date: '2026-12-05',
      paid_amount: 0,
      items: [{ product_id: 'p-pe', unit: 'pc', quantity: 20, rate: 100 }],
    },
    USER,
  );
  await paymentRepo.recordCustomerPayment(
    { party_id: custA.id, amount: 500, payment_date: '2026-12-06', method: 'cash' },
    USER,
  );

  await saleRepo.createSale(
    {
      customer_id: custB.id,
      bill_date: '2026-11-05',
      paid_amount: 0,
      items: [{ product_id: 'p-pe', unit: 'pc', quantity: 10, rate: 100 }],
    },
    USER,
  );
  await paymentRepo.recordCustomerPayment(
    { party_id: custB.id, amount: 1500, payment_date: '2026-11-25', method: 'cash' },
    USER,
  );

  await purchaseRepo.createPurchase(
    {
      supplier_id: supS.id,
      bill_date: '2026-11-15',
      paid_amount: 0,
      items: [{ product_id: 'p-pe', unit: 'pc', quantity: 30, rate: 100 }],
    },
    USER,
  );
  await paymentRepo.recordSupplierPayment(
    { party_id: supS.id, amount: 1000, payment_date: '2026-12-02', method: 'cash' },
    USER,
  );

  return { custA, custB, supS, saleA1 };
}

describe('Step 2a — period-end figures as of end date (PE1-PE6)', () => {
  beforeEach(async () => {
    await db.delete();
    await db.open();
    resetMoneyGuard();
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  it('PE1: November 2026 period-end balances', async () => {
    await seedFixture();
    const s = await buildPeriodSummary({
      startDate: '2026-11-01',
      endDate: '2026-11-30',
      label: 'Nov 2026',
      period: 'month',
    });
    expect(s.receivableAtEnd).toBe(3500);
    expect(s.customerAdvanceAtEnd).toBe(500);
    expect(s.payableAtEnd).toBe(3000);
  });

  it('PE2: December 2026 period-end balances', async () => {
    await seedFixture();
    const s = await buildPeriodSummary({
      startDate: '2026-12-01',
      endDate: '2026-12-31',
      label: 'Dec 2026',
      period: 'month',
    });
    expect(s.receivableAtEnd).toBe(5000);
    expect(s.customerAdvanceAtEnd).toBe(500);
    expect(s.payableAtEnd).toBe(2000);
  });

  it('PE3: October 2026 period-end balances (before any bill)', async () => {
    await seedFixture();
    const s = await buildPeriodSummary({
      startDate: '2026-10-01',
      endDate: '2026-10-31',
      label: 'Oct 2026',
      period: 'month',
    });
    expect(s.receivableAtEnd).toBe(1000);
    expect(s.customerAdvanceAtEnd).toBe(0);
    expect(s.payableAtEnd).toBe(0);
  });

  it('PE4: result does not depend on today date', async () => {
    await seedFixture();
    vi.useFakeTimers({ toFake: ['Date'] });
    vi.setSystemTime(new Date('2026-12-20T12:00:00.000Z'));
    const s1 = await buildPeriodSummary({
      startDate: '2026-11-01',
      endDate: '2026-11-30',
      label: 'Nov 2026',
      period: 'month',
    });
    vi.setSystemTime(new Date('2027-06-01T12:00:00.000Z'));
    const s2 = await buildPeriodSummary({
      startDate: '2026-11-01',
      endDate: '2026-11-30',
      label: 'Nov 2026',
      period: 'month',
    });
    expect([s1.receivableAtEnd, s1.customerAdvanceAtEnd, s1.payableAtEnd]).toEqual([3500, 500, 3000]);
    expect([s2.receivableAtEnd, s2.customerAdvanceAtEnd, s2.payableAtEnd]).toEqual([3500, 500, 3000]);
  });

  it('PE5: other period figures of PE1 (totalSale, received, totalPurchase) unchanged', async () => {
    await seedFixture();
    const s = await buildPeriodSummary({
      startDate: '2026-11-01',
      endDate: '2026-11-30',
      label: 'Nov 2026',
      period: 'month',
    });
    const novCustPayments = await db.payments
      .filter((p) => p.deleted_at === null && p.party_type === 'customer' && p.payment_date >= '2026-11-01' && p.payment_date <= '2026-11-30')
      .toArray();
    const received = novCustPayments.reduce((sum, p) => sum + p.amount, 0);
    expect(s.totalSale).toBe(5000);
    expect(received).toBe(3000);
    expect(s.totalPurchase).toBe(3000);
  });

  it('PE6: corrupt row on customer A does not throw; other party figures intact; guardEvents >= 1', async () => {
    const { saleA1, custB } = await seedFixture();
    await db.sales.update(saleA1.id, { initial_paid: 99999 });
    const s = await buildPeriodSummary({
      startDate: '2026-11-01',
      endDate: '2026-11-30',
      label: 'Nov 2026',
      period: 'month',
    });
    const { balancesAsOf } = await import('../../repositories/dexie/partyCache');
    const asOf = await balancesAsOf('2026-11-30');
    expect(asOf.customers.find((c) => c.id === custB.id)?.balance).toBe(-500);
    expect(s.payableAtEnd).toBe(3000);
    expect(moneyGuardSkipped()).toBeGreaterThanOrEqual(1);
    expect(moneyGuardEvents().length).toBeGreaterThanOrEqual(1);
  });
});
