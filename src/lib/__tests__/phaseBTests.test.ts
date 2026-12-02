// @vitest-environment jsdom
import 'fake-indexeddb/auto';
import { beforeEach, describe, expect, it } from 'vitest';
import { db } from '../../db/database';
import { seedDatabaseIfEmpty } from '../../db/seed';
import { EGG_PRODUCT_ID } from '../eggUnits';
import { formatBillNumber } from '../invoiceSettings';
import { generateSaleInvoicePdf, generateStatementPdf } from '../pdfGenerator';
import { buildPartyStatement } from '../statementBuilder';
import { customerRepo, saleRepo, settingsRepo } from '../../repositories';
import type { CurrentUser } from '../../types/models';

const TEST_USER: CurrentUser = {
  id: 'local_owner',
  business_id: 'local_business',
  name: 'Syed Asghar Ali Kazmi',
  business_name: 'Kazmi Eggs Traders',
  role: 'owner',
};

describe('Phase B — Statements, Invoice Numbering & Letterhead PDFs', () => {
  beforeEach(async () => {
    await db.delete();
    await db.open();
    await seedDatabaseIfEmpty();
  });

  it('B5: statement opening + transactions = closing with month-boundary bills (1st and last day)', () => {
    const stmt = buildPartyStatement({
      party_name: 'ملک ایگ ٹریڈرز',
      party_phone: '0300-1234567',
      party_type: 'customer',
      opening_balance: 5000,
      bills: [
        // Before period (Oct 31): +2000 - 500 = +1500 -> period opening = 6500
        { bill_no: 'INV-0001', bill_date: '2026-10-31', total_amount: 2000, paid_amount: 500 },
        // 1st day of Nov: +3000 - 1000 = +2000
        { bill_no: 'INV-0002', bill_date: '2026-11-01', total_amount: 3000, paid_amount: 1000 },
        // Last day of Nov: +4000 - 0 = +4000
        { bill_no: 'INV-0003', bill_date: '2026-11-30', total_amount: 4000, paid_amount: 0 },
        // Next month (Dec 1): excluded
        { bill_no: 'INV-0004', bill_date: '2026-12-01', total_amount: 9999, paid_amount: 0 },
      ],
      payments: [
        // Before period (Oct 20): -500 -> period opening = 6000
        { payment_date: '2026-10-20', amount: 500, method: 'cash' },
        // Mid Nov: -2500
        { payment_date: '2026-11-15', amount: 2500, method: 'bank' },
      ],
      start_date: '2026-11-01',
      end_date: '2026-11-30',
    });

    expect(stmt.period_opening_balance).toBe(6000);
    expect(stmt.rows).toHaveLength(3);
    expect(stmt.total_debit).toBe(7000);
    expect(stmt.total_credit).toBe(3500);
    expect(stmt.period_opening_balance + stmt.total_debit - stmt.total_credit).toBe(
      stmt.closing_balance
    );
    expect(stmt.closing_balance).toBe(9500);
  });

  it('B4: invoice numbering formats INV-0001 and enforces upward-only once invoices exist', async () => {
    expect(formatBillNumber('INV-', 1, 4)).toBe('INV-0001');

    const cust = await customerRepo.create(
      { name: 'Test Buyer', phone: '0300-1111111', address: 'Chakwal', opening_balance: 0 },
      TEST_USER
    );
    const sale = await saleRepo.createSale(
      {
        customer_id: cust.id,
        paid_amount: 0,
        items: [{ product_id: EGG_PRODUCT_ID, quantity: 2, rate: 850, unit: 'tray', pack_size: 30 }],
      },
      TEST_USER
    );
    expect(sale.bill_no).toBe('INV-0001');
    expect(sale.total_amount).toBe(1700);

    // Upward-only: trying to set next_seq back to 1 after INV-0001 exists must throw
    await expect(
      settingsRepo.updateInvoiceCounterInfo(
        { sale_prefix: 'INV-', sale_next_seq: 1, purchase_prefix: 'PU-' },
        TEST_USER
      )
    ).rejects.toThrow();

    // Increasing to 50 succeeds and next invoice is INV-0050
    await settingsRepo.updateInvoiceCounterInfo(
      { sale_prefix: 'INV-', sale_next_seq: 50, purchase_prefix: 'PU-' },
      TEST_USER
    );
    const sale2 = await saleRepo.createSale(
      {
        customer_id: cust.id,
        paid_amount: 0,
        items: [{ product_id: EGG_PRODUCT_ID, unit: 'tray', quantity: 1, rate: 850 }],
      },
      TEST_USER
    );
    expect(sale2.bill_no).toBe('INV-0050');
  });

  it('B5: PDF smoke test for Sale Invoice (Urdu customer + notes) and multi-page Statement', async () => {
    const cust = await customerRepo.create(
      { name: 'ملک ایگ ٹریڈرز', phone: '0300-1234567', address: 'چکوال', opening_balance: 1000 },
      TEST_USER
    );
    const sale = await saleRepo.createSale(
      {
        customer_id: cust.id,
        paid_amount: 500,
        notes: 'صبح کی ترسیل',
        items: [{ product_id: EGG_PRODUCT_ID, quantity: 2, rate: 850, unit: 'tray', pack_size: 30 }],
      },
      TEST_USER
    );
    const detail = await saleRepo.getByIdWithItems(sale.id);
    const profile = await customerRepo.getByIdWithProfile(cust.id);

    const invPdf = await generateSaleInvoicePdf({
      sale: detail!.sale,
      items: detail!.items,
      customer: profile!.customer,
    });
    expect(invPdf.blob.size).toBeGreaterThan(0);
    expect(invPdf.pageCount).toBe(1);

    // Multi-page statement (20 rows -> 2 pages at 16 rows/page)
    const manyBills = Array.from({ length: 20 }, (_, i) => ({
      bill_no: `INV-${String(i + 1).padStart(4, '0')}`,
      bill_date: '2026-11-10',
      total_amount: 1000,
      paid_amount: 200,
    }));
    const stmt = buildPartyStatement({
      party_name: 'ملک ایگ ٹریڈرز',
      party_phone: '0300-1234567',
      party_type: 'customer',
      opening_balance: 0,
      bills: manyBills,
      payments: [],
      start_date: '2026-11-01',
      end_date: '2026-11-30',
    });
    const stmtPdf = await generateStatementPdf(stmt);
    expect(stmtPdf.blob.size).toBeGreaterThan(0);
    expect(stmtPdf.pageCount).toBe(2);
  });
});
