import 'fake-indexeddb/auto';
import { describe, it, expect, beforeEach } from 'vitest';
import { db } from '../../src/db/database';
import { getInvoiceSettings, setInvoiceSettings } from '../../src/lib/invoiceSettings';
import { buildPartyStatement } from '../../src/lib/statementBuilder';
import {
  customerRepo,
  dashboardRepo,
  paymentRepo,
  purchaseRepo,
  saleRepo,
  supplierRepo,
} from '../../src/repositories/index';
import type { CurrentUser } from '../../src/types/models';

const USER: CurrentUser = {
  id: 'local_owner',
  business_id: 'local_business',
  name: 'Owner',
  business_name: 'Owner',
  role: 'owner',
};

const tick = () => new Promise((r) => setTimeout(r, 15));

async function freshSeed(): Promise<string> {
  await db.delete();
  await db.open();
  const now = new Date().toISOString();
  await db.products.add({
    id: 'prod-g',
    name: 'Eggs',
    sku: 'EGG-G',
    unit: 'pc',
    base_price: 100,
    purchase_price: 80,
    default_sale_rate: 100,
    default_purchase_rate: 80,
    stock_quantity: 100000,
    min_stock_alert: 10,
    reorder_level: 10,
    pack_size: 1,
    category: 'eggs',
    is_active: true,
    created_at: now,
    updated_at: now,
    deleted_at: null,
  } as never);
  setInvoiceSettings({ ...getInvoiceSettings(), payment_allocation_opening: 'last' });
  await tick();
  return 'prod-g';
}

describe('Step 2b-i — Repository Goldens (G1-G7)', () => {
  let prodId = 'prod-g';

  beforeEach(async () => {
    prodId = await freshSeed();
  });

  it('G1: customer opening -2000; sale 4250 paid-at-billing 2250 -> bal 0, advance 0', async () => {
    const cust = await customerRepo.create(
      { name: 'G1 Cust', phone: '0300-1000001', address: 'Addr', opening_balance: -2000 },
      USER,
    );
    await tick();
    const sale = await saleRepo.createSale(
      {
        customer_id: cust.id,
        bill_date: '2026-12-01',
        paid_amount: 2250,
        items: [{ product_id: prodId, unit: 'pc', quantity: 1, rate: 4250 }],
      },
      USER,
    );
    const prof = await customerRepo.getByIdWithProfile(cust.id);
    const dash = await dashboardRepo.getSummary('month');
    const stored = await db.sales.get(sale.id);
    expect(prof?.customer.balance_receivable).toBe(0);
    expect([stored?.paid_amount, stored?.balance_amount, stored?.status]).toEqual([4250, 0, 'paid']);
    expect(dash.total_customer_advance).toBe(0);
  });

  it('G2: supplier opening -1000; purchase 2500 paid 0; payment 2000 -> bal -500, advance 500', async () => {
    const sup = await supplierRepo.create(
      { name: 'G2 Sup', phone: '0300-1000002', address: 'Addr', opening_balance: -1000 },
      USER,
    );
    await tick();
    const pur = await purchaseRepo.createPurchase(
      {
        supplier_id: sup.id,
        bill_date: '2026-12-01',
        paid_amount: 0,
        items: [{ product_id: prodId, unit: 'pc', quantity: 1, rate: 2500 }],
      },
      USER,
    );
    await tick();
    await paymentRepo.recordSupplierPayment(
      { party_id: sup.id, amount: 2000, payment_date: '2026-12-02', method: 'cash' },
      USER,
    );
    const prof = await supplierRepo.getByIdWithProfile(sup.id);
    const dash = await dashboardRepo.getSummary('month');
    const stored = await db.purchases.get(pur.id);
    expect(prof?.supplier.balance_payable).toBe(-500);
    expect(dash.total_payable).toBe(0);
    expect(dash.total_supplier_advance).toBe(500);
    expect([stored?.paid_amount, stored?.balance_amount, stored?.status]).toEqual([2500, 0, 'paid']);
  });

  it('G3-G5: customer multi-bill FIFO -> partial -> paid -> advance', async () => {
    const cust = await customerRepo.create(
      { name: 'G3 Cust', phone: '0300-1000003', address: 'Addr', opening_balance: 0 },
      USER,
    );
    await tick();
    const b1 = await saleRepo.createSale(
      { customer_id: cust.id, bill_date: '2026-01-01', paid_amount: 0, items: [{ product_id: prodId, unit: 'pc', quantity: 1, rate: 1000 }] },
      USER,
    );
    await tick();
    const b2 = await saleRepo.createSale(
      { customer_id: cust.id, bill_date: '2026-01-02', paid_amount: 500, items: [{ product_id: prodId, unit: 'pc', quantity: 1, rate: 2000 }] },
      USER,
    );
    await tick();
    const b3 = await saleRepo.createSale(
      { customer_id: cust.id, bill_date: '2026-01-03', paid_amount: 0, items: [{ product_id: prodId, unit: 'pc', quantity: 1, rate: 3000 }] },
      USER,
    );
    await tick();
    await paymentRepo.recordCustomerPayment(
      { party_id: cust.id, amount: 2000, payment_date: '2026-01-04', method: 'cash' },
      USER,
    );

    // G3
    expect((await customerRepo.getByIdWithProfile(cust.id))?.customer.balance_receivable).toBe(3500);
    let sb1 = await db.sales.get(b1.id);
    let sb2 = await db.sales.get(b2.id);
    let sb3 = await db.sales.get(b3.id);
    expect([sb1?.paid_amount, sb1?.balance_amount, sb1?.status]).toEqual([1000, 0, 'paid']);
    expect([sb2?.paid_amount, sb2?.balance_amount, sb2?.status]).toEqual([1500, 500, 'partial']);
    expect([sb3?.paid_amount, sb3?.balance_amount, sb3?.status]).toEqual([0, 3000, 'unpaid']);

    // G4
    await tick();
    await paymentRepo.recordCustomerPayment(
      { party_id: cust.id, amount: 600, payment_date: '2026-01-05', method: 'cash' },
      USER,
    );
    expect((await customerRepo.getByIdWithProfile(cust.id))?.customer.balance_receivable).toBe(2900);
    sb1 = await db.sales.get(b1.id);
    sb2 = await db.sales.get(b2.id);
    sb3 = await db.sales.get(b3.id);
    expect([sb1?.paid_amount, sb1?.balance_amount, sb1?.status]).toEqual([1000, 0, 'paid']);
    expect([sb2?.paid_amount, sb2?.balance_amount, sb2?.status]).toEqual([2000, 0, 'paid']);
    expect([sb3?.paid_amount, sb3?.balance_amount, sb3?.status]).toEqual([100, 2900, 'partial']);

    // G5
    await tick();
    await paymentRepo.recordCustomerPayment(
      { party_id: cust.id, amount: 3000, payment_date: '2026-01-06', method: 'cash' },
      USER,
    );
    expect((await customerRepo.getByIdWithProfile(cust.id))?.customer.balance_receivable).toBe(-100);
    for (const id of [b1.id, b2.id, b3.id]) {
      const row = await db.sales.get(id);
      expect(row?.status).toBe('paid');
      expect(row?.balance_amount).toBe(0);
    }
    const dash = await dashboardRepo.getSummary('month');
    expect(dash.total_receivable).toBe(0);
    expect(dash.total_customer_advance).toBe(100);
  });

  it('G6a: customer opening 5000, bill 2000, payment 6000, policy last -> bill paid 2000/0/paid', async () => {
    const cust = await customerRepo.create(
      { name: 'G6a Cust', phone: '0300-1000006', address: 'Addr', opening_balance: 5000 },
      USER,
    );
    await tick();
    const sale = await saleRepo.createSale(
      { customer_id: cust.id, bill_date: '2026-02-01', paid_amount: 0, items: [{ product_id: prodId, unit: 'pc', quantity: 1, rate: 2000 }] },
      USER,
    );
    await tick();
    await paymentRepo.recordCustomerPayment(
      { party_id: cust.id, amount: 6000, payment_date: '2026-02-02', method: 'cash' },
      USER,
    );
    expect((await customerRepo.getByIdWithProfile(cust.id))?.customer.balance_receivable).toBe(1000);
    const s = await db.sales.get(sale.id);
    expect([s?.paid_amount, s?.balance_amount, s?.status]).toEqual([2000, 0, 'paid']);
  });

  it('G6b: same data with policy first -> bill paid 1000/1000/partial', async () => {
    setInvoiceSettings({ ...getInvoiceSettings(), payment_allocation_opening: 'first' });
    await tick();
    const cust = await customerRepo.create(
      { name: 'G6b Cust', phone: '0300-1000066', address: 'Addr', opening_balance: 5000 },
      USER,
    );
    await tick();
    const sale = await saleRepo.createSale(
      { customer_id: cust.id, bill_date: '2026-02-01', paid_amount: 0, items: [{ product_id: prodId, unit: 'pc', quantity: 1, rate: 2000 }] },
      USER,
    );
    await tick();
    await paymentRepo.recordCustomerPayment(
      { party_id: cust.id, amount: 6000, payment_date: '2026-02-02', method: 'cash' },
      USER,
    );
    expect((await customerRepo.getByIdWithProfile(cust.id))?.customer.balance_receivable).toBe(1000);
    const s = await db.sales.get(sale.id);
    expect([s?.paid_amount, s?.balance_amount, s?.status]).toEqual([1000, 1000, 'partial']);
  });

  it('G7: void sale + deleted payment excluded from party balance, live bill, and statement', async () => {
    const cust = await customerRepo.create(
      { name: 'G7 Cust', phone: '0300-1000007', address: 'Addr', opening_balance: 0 },
      USER,
    );
    await tick();
    const voided = await saleRepo.createSale(
      { customer_id: cust.id, bill_date: '2026-03-01', paid_amount: 0, items: [{ product_id: prodId, unit: 'pc', quantity: 1, rate: 1000 }] },
      USER,
    );
    await tick();
    await saleRepo.softDelete(voided.id, USER);
    await tick();
    const live = await saleRepo.createSale(
      { customer_id: cust.id, bill_date: '2026-03-02', paid_amount: 0, items: [{ product_id: prodId, unit: 'pc', quantity: 1, rate: 500 }] },
      USER,
    );
    await tick();
    const pay = await paymentRepo.recordCustomerPayment(
      { party_id: cust.id, amount: 300, payment_date: '2026-03-03', method: 'cash' },
      USER,
    );
    await tick();
    await paymentRepo.softDelete(pay.id, USER);

    const prof = await customerRepo.getByIdWithProfile(cust.id);
    expect(prof?.customer.balance_receivable).toBe(500);
    const storedLive = await db.sales.get(live.id);
    expect([storedLive?.paid_amount, storedLive?.balance_amount, storedLive?.status]).toEqual([0, 500, 'unpaid']);
    const stmt = buildPartyStatement({
      party_name: prof!.customer.name,
      party_phone: prof!.customer.phone,
      party_type: 'customer',
      opening_balance: prof!.customer.opening_balance,
      bills: prof!.recent_bills,
      payments: prof!.payments,
      start_date: '2000-01-01',
      end_date: '2100-12-31',
    });
    expect(stmt.closing_balance).toBe(500);
  });

  it('G8: backdated bill_date beats later created_at in FIFO (policy=last)', async () => {
    const cust = await customerRepo.create(
      { name: 'G8 Cust', phone: '0300-1000008', address: 'Addr', opening_balance: 0 },
      USER,
    );
    await tick();
    const late = await saleRepo.createSale(
      { customer_id: cust.id, bill_date: '2026-02-01', paid_amount: 0, items: [{ product_id: prodId, unit: 'pc', quantity: 1, rate: 1000 }] },
      USER,
    );
    await tick();
    const early = await saleRepo.createSale(
      { customer_id: cust.id, bill_date: '2026-01-01', paid_amount: 0, items: [{ product_id: prodId, unit: 'pc', quantity: 1, rate: 1000 }] },
      USER,
    );
    await tick();
    await paymentRepo.recordCustomerPayment(
      { party_id: cust.id, amount: 700, payment_date: '2026-02-06', method: 'cash' },
      USER,
    );

    const prof = await customerRepo.getByIdWithProfile(cust.id);
    expect(prof?.customer.balance_receivable).toBe(1300);

    const storedEarly = await db.sales.get(early.id);
    const storedLate = await db.sales.get(late.id);
    expect([storedEarly?.paid_amount, storedEarly?.balance_amount, storedEarly?.status]).toEqual([700, 300, 'partial']);
    expect([storedLate?.paid_amount, storedLate?.balance_amount, storedLate?.status]).toEqual([0, 1000, 'unpaid']);

    const fullStmt = buildPartyStatement({
      party_name: prof!.customer.name,
      party_phone: prof!.customer.phone,
      party_type: 'customer',
      opening_balance: prof!.customer.opening_balance,
      bills: prof!.recent_bills,
      payments: prof!.payments,
      start_date: '2000-01-01',
      end_date: '2100-12-31',
    });
    expect(fullStmt.closing_balance).toBe(1300);

    const janStmt = buildPartyStatement({
      party_name: prof!.customer.name,
      party_phone: prof!.customer.phone,
      party_type: 'customer',
      opening_balance: prof!.customer.opening_balance,
      bills: prof!.recent_bills,
      payments: prof!.payments,
      start_date: '2026-01-01',
      end_date: '2026-01-31',
    });
    expect(janStmt.closing_balance).toBe(1000);
  });

  it('G9: backdated bill_date with policy=first settles opening 400 before EARLY', async () => {
    setInvoiceSettings({ ...getInvoiceSettings(), payment_allocation_opening: 'first' });
    await tick();
    const cust = await customerRepo.create(
      { name: 'G9 Cust', phone: '0300-1000009', address: 'Addr', opening_balance: 400 },
      USER,
    );
    await tick();
    const late = await saleRepo.createSale(
      { customer_id: cust.id, bill_date: '2026-02-01', paid_amount: 0, items: [{ product_id: prodId, unit: 'pc', quantity: 1, rate: 1000 }] },
      USER,
    );
    await tick();
    const early = await saleRepo.createSale(
      { customer_id: cust.id, bill_date: '2026-01-01', paid_amount: 0, items: [{ product_id: prodId, unit: 'pc', quantity: 1, rate: 1000 }] },
      USER,
    );
    await tick();
    await paymentRepo.recordCustomerPayment(
      { party_id: cust.id, amount: 700, payment_date: '2026-02-06', method: 'cash' },
      USER,
    );

    const prof = await customerRepo.getByIdWithProfile(cust.id);
    expect(prof?.customer.balance_receivable).toBe(1700);

    const storedEarly = await db.sales.get(early.id);
    const storedLate = await db.sales.get(late.id);
    expect([storedEarly?.paid_amount, storedEarly?.balance_amount, storedEarly?.status]).toEqual([300, 700, 'partial']);
    expect([storedLate?.paid_amount, storedLate?.balance_amount, storedLate?.status]).toEqual([0, 1000, 'unpaid']);
  });
});
