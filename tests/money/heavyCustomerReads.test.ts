import 'fake-indexeddb/auto';
import { beforeEach, describe, expect, it } from 'vitest';
import { db } from '../../src/db/database';
import { getInvoiceSettings, setInvoiceSettings } from '../../src/lib/invoiceSettings';
import { buildPartyStatement } from '../../src/lib/statementBuilder';
import { generateUUID } from '../../src/lib/uuid';
import {
  customerRepo,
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

describe('Step 2d-ii — Heavy single-party read equivalence (deleted & party_type filtering)', () => {
  let prodId = 'prod-g';

  beforeEach(async () => {
    prodId = await freshSeed();
  });

  it('customer: excludes voided bills, deleted payments, and wrong-type payments', async () => {
    const cust = await customerRepo.create(
      { name: 'Eq Cust', phone: '0300-2000001', address: 'Addr', opening_balance: 1000 },
      USER,
    );
    await tick();

    const billA = await saleRepo.createSale(
      { customer_id: cust.id, bill_date: '2026-03-01', paid_amount: 0, items: [{ product_id: prodId, unit: 'pc', quantity: 1, rate: 500 }] },
      USER,
    );
    await tick();

    const billB = await saleRepo.createSale(
      { customer_id: cust.id, bill_date: '2026-03-02', paid_amount: 0, items: [{ product_id: prodId, unit: 'pc', quantity: 1, rate: 700 }] },
      USER,
    );
    await tick();

    const billC = await saleRepo.createSale(
      { customer_id: cust.id, bill_date: '2026-02-28', paid_amount: 0, items: [{ product_id: prodId, unit: 'pc', quantity: 1, rate: 900 }] },
      USER,
    );
    await tick();
    await saleRepo.softDelete(billC.id, USER);
    await tick();

    const payKeep = await paymentRepo.recordCustomerPayment(
      { party_id: cust.id, amount: 300, payment_date: '2026-03-03', method: 'cash' },
      USER,
    );
    await tick();

    const payDel = await paymentRepo.recordCustomerPayment(
      { party_id: cust.id, amount: 200, payment_date: '2026-03-03', method: 'cash' },
      USER,
    );
    await tick();
    await paymentRepo.softDelete(payDel.id, USER);
    await tick();

    const wrongTypePayId = generateUUID();
    const now = new Date().toISOString();
    await db.payments.add({
      id: wrongTypePayId,
      business_id: USER.business_id,
      party_type: 'supplier',
      party_id: cust.id,
      party_name: cust.name,
      direction: 'out',
      amount: 999,
      payment_date: '2026-03-03',
      method: 'cash',
      reference_bill_id: null,
      note: 'wrong-type',
      created_by: USER.id,
      created_at: now,
      updated_at: now,
      deleted_at: null,
      sync_status: 'pending',
    });

    const prof = await customerRepo.getByIdWithProfile(cust.id);
    expect(prof?.customer.balance_receivable).toBe(1900);

    const storedA = await db.sales.get(billA.id);
    const storedB = await db.sales.get(billB.id);
    expect([storedA?.paid_amount, storedA?.balance_amount, storedA?.status]).toEqual([300, 200, 'partial']);
    expect([storedB?.paid_amount, storedB?.balance_amount, storedB?.status]).toEqual([0, 700, 'unpaid']);

    // C, deleted payment, and wrong-type payment appear nowhere in profile or statement
    expect(prof?.recent_bills.map((b) => b.id)).not.toContain(billC.id);
    expect(prof?.payments.map((p) => p.id)).toEqual([payKeep.id]);
    expect(prof?.payments.map((p) => p.id)).not.toContain(payDel.id);
    expect(prof?.payments.map((p) => p.id)).not.toContain(wrongTypePayId);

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
    expect(stmt.closing_balance).toBe(1900);
    expect(stmt.rows.some((r) => r.ref === billC.bill_no)).toBe(false);
    expect(stmt.rows.some((r) => r.credit === 200 || r.credit === 999)).toBe(false);
  });

  it('supplier: excludes voided bills, deleted payments, and wrong-type payments', async () => {
    const sup = await supplierRepo.create(
      { name: 'Eq Sup', phone: '0311-2000001', address: 'Addr', opening_balance: 1000 },
      USER,
    );
    await tick();

    const billA = await purchaseRepo.createPurchase(
      { supplier_id: sup.id, bill_date: '2026-03-01', paid_amount: 0, items: [{ product_id: prodId, unit: 'pc', quantity: 1, rate: 500 }] },
      USER,
    );
    await tick();

    const billB = await purchaseRepo.createPurchase(
      { supplier_id: sup.id, bill_date: '2026-03-02', paid_amount: 0, items: [{ product_id: prodId, unit: 'pc', quantity: 1, rate: 700 }] },
      USER,
    );
    await tick();

    const billC = await purchaseRepo.createPurchase(
      { supplier_id: sup.id, bill_date: '2026-02-28', paid_amount: 0, items: [{ product_id: prodId, unit: 'pc', quantity: 1, rate: 900 }] },
      USER,
    );
    await tick();
    await purchaseRepo.softDelete(billC.id, USER);
    await tick();

    const payKeep = await paymentRepo.recordSupplierPayment(
      { party_id: sup.id, amount: 300, payment_date: '2026-03-03', method: 'cash' },
      USER,
    );
    await tick();

    const payDel = await paymentRepo.recordSupplierPayment(
      { party_id: sup.id, amount: 200, payment_date: '2026-03-03', method: 'cash' },
      USER,
    );
    await tick();
    await paymentRepo.softDelete(payDel.id, USER);
    await tick();

    const wrongTypePayId = generateUUID();
    const now = new Date().toISOString();
    await db.payments.add({
      id: wrongTypePayId,
      business_id: USER.business_id,
      party_type: 'customer',
      party_id: sup.id,
      party_name: sup.name,
      direction: 'in',
      amount: 999,
      payment_date: '2026-03-03',
      method: 'cash',
      reference_bill_id: null,
      note: 'wrong-type',
      created_by: USER.id,
      created_at: now,
      updated_at: now,
      deleted_at: null,
      sync_status: 'pending',
    });

    const prof = await supplierRepo.getByIdWithProfile(sup.id);
    expect(prof?.supplier.balance_payable).toBe(1900);

    const storedA = await db.purchases.get(billA.id);
    const storedB = await db.purchases.get(billB.id);
    expect([storedA?.paid_amount, storedA?.balance_amount, storedA?.status]).toEqual([300, 200, 'partial']);
    expect([storedB?.paid_amount, storedB?.balance_amount, storedB?.status]).toEqual([0, 700, 'unpaid']);

    expect(prof?.recent_bills.map((b) => b.id)).not.toContain(billC.id);
    expect(prof?.payments.map((p) => p.id)).toEqual([payKeep.id]);
    expect(prof?.payments.map((p) => p.id)).not.toContain(payDel.id);
    expect(prof?.payments.map((p) => p.id)).not.toContain(wrongTypePayId);

    const stmt = buildPartyStatement({
      party_name: prof!.supplier.name,
      party_phone: prof!.supplier.phone,
      party_type: 'supplier',
      opening_balance: prof!.supplier.opening_balance,
      bills: prof!.recent_bills,
      payments: prof!.payments,
      start_date: '2000-01-01',
      end_date: '2100-12-31',
    });
    expect(stmt.closing_balance).toBe(1900);
    expect(stmt.rows.some((r) => r.ref === billC.bill_no)).toBe(false);
    expect(stmt.rows.some((r) => r.credit === 200 || r.credit === 999)).toBe(false);
  });
});
