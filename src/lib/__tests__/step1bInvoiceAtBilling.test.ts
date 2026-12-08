import 'fake-indexeddb/auto';
// @ts-expect-error node:fs is available in vitest
import fs from 'node:fs';
// @ts-expect-error node:path is available in vitest
import path from 'node:path';
import { describe, it, expect, beforeEach } from 'vitest';
import { computeInvoiceBalances } from '../invoiceBalances';
import { resolveSaleInvoicePreviousBalance } from '../../pdf/templates/invoicePrevBalance';
import { db } from '../../db/database';
import { customerRepo, saleRepo, paymentRepo } from '../../repositories/index';

const USER = {
  id: 'test-user',
  name: 'Test User',
  role: 'owner' as const,
  business_id: 'biz-1',
  business_name: 'Kazmi Eggs',
};

describe('Step 1b — Invoice at Billing', () => {
  beforeEach(async () => {
    await db.delete();
    await db.open();
  });

  it('INV1 paid at billing with previous balance', () => {
    const res = computeInvoiceBalances({ total: 3000, initialPaid: 3000, previousBalance: 6000 });
    expect(res).toEqual({
      paidAtBilling: 3000,
      balanceAtBilling: 0,
      netOutstanding: 6000,
      totalOutstanding: 6000,
      advanceRemaining: 0,
      statusAtBilling: 'paid',
    });
  });

  it('INV2 unpaid with negative previous balance (advance)', () => {
    const res = computeInvoiceBalances({ total: 300, initialPaid: 0, previousBalance: -500 });
    expect(res.balanceAtBilling).toBe(300);
    expect(res.netOutstanding).toBe(-200);
    expect(res.totalOutstanding).toBe(0);
    expect(res.advanceRemaining).toBe(200);
    expect(res.statusAtBilling).toBe('unpaid');
  });

  it('INV3 partial payment at billing', () => {
    const res = computeInvoiceBalances({ total: 1000, initialPaid: 400, previousBalance: 0 });
    expect(res.balanceAtBilling).toBe(600);
    expect(res.statusAtBilling).toBe('partial');
  });

  it('INV4 invalid input throws', () => {
    expect(() => computeInvoiceBalances({ total: 100, initialPaid: 150, previousBalance: 0 })).toThrow();
    expect(() => computeInvoiceBalances({ total: 100.5, initialPaid: 0, previousBalance: 0 })).toThrow();
  });

  it('INV5 reprint is stable after later payments', async () => {
    const now = new Date().toISOString();
    const prod = {
      id: 'prod-inv5',
      name: 'Eggs',
      sku: 'EGG-1',
      unit: 'pc' as const,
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
    };
    await db.products.add(prod as never);
    const cust = await customerRepo.create(
      { name: 'Cust INV5', phone: '0300-1111111', address: 'Addr', opening_balance: 1000 },
      USER,
    );
    await saleRepo.createSale(
      {
        customer_id: cust.id,
        bill_date: '2026-11-01',
        paid_amount: 0,
        items: [{ product_id: prod.id, unit: 'pc', quantity: 50, rate: 100 }],
      },
      USER,
    );
    await new Promise((r) => setTimeout(r, 15));
    const inv2 = await saleRepo.createSale(
      {
        customer_id: cust.id,
        bill_date: '2026-11-02',
        paid_amount: 3000,
        items: [{ product_id: prod.id, unit: 'pc', quantity: 30, rate: 100 }],
      },
      USER,
    );
    await new Promise((r) => setTimeout(r, 15));
    await paymentRepo.recordCustomerPayment(
      { party_id: cust.id, amount: 2000, payment_date: '2026-11-05', method: 'cash' },
      USER,
    );
    const inv2View = { ...inv2, computed_status: inv2.status };
    const prev1 = await resolveSaleInvoicePreviousBalance(inv2View, cust);
    const bal1 = computeInvoiceBalances({
      total: inv2.total_amount,
      initialPaid: inv2.initial_paid ?? inv2.paid_amount,
      previousBalance: prev1,
    });
    expect(prev1).toBe(6000);
    expect(bal1.paidAtBilling).toBe(3000);
    expect(bal1.balanceAtBilling).toBe(0);
    expect(bal1.totalOutstanding).toBe(6000);

    await paymentRepo.recordCustomerPayment(
      { party_id: cust.id, amount: 10000, payment_date: '2026-11-06', method: 'cash' },
      USER,
    );
    const prev2 = await resolveSaleInvoicePreviousBalance(inv2View, cust);
    const bal2 = computeInvoiceBalances({
      total: inv2.total_amount,
      initialPaid: inv2.initial_paid ?? inv2.paid_amount,
      previousBalance: prev2,
    });
    expect(prev2).toBe(6000);
    expect(bal2.paidAtBilling).toBe(3000);
    expect(bal2.balanceAtBilling).toBe(0);
    expect(bal2.totalOutstanding).toBe(6000);
  });

  it('INV6 grep-proof templates use computeInvoiceBalances and not stale fields', () => {
    const invText = fs.readFileSync(path.resolve('src/pdf/templates/invoiceTemplate.ts'), 'utf8');
    const purText = fs.readFileSync(path.resolve('src/pdf/templates/purchaseTemplate.ts'), 'utf8');
    for (const [name, text] of [['invoiceTemplate.ts', invText], ['purchaseTemplate.ts', purText]] as const) {
      expect(text, `${name} should call computeInvoiceBalances`).toContain('computeInvoiceBalances');
      expect(text, `${name} should not contain balance_receivable`).not.toContain('balance_receivable');
      expect(text, `${name} should not contain computed_status`).not.toContain('computed_status');
      expect(text, `${name} should not contain .balance_amount`).not.toContain('.balance_amount');
      expect(text, `${name} should not contain paymentsCoverBillPaid`).not.toContain('paymentsCoverBillPaid');
    }
  });
});
