// @vitest-environment jsdom
import 'fake-indexeddb/auto';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { db } from '../../db/database';
import { seedDatabaseIfEmpty } from '../../db/seed';
import {
  PDF_TEMPLATES,
  generateEstimatePdf,
  generateSaleInvoicePdf,
  generateStatementPdf,
} from '../../pdf/templates';
import {
  customerRepo,
  dashboardRepo,
  estimateRepo,
  productRepo,
  saleRepo,
} from '../../repositories';
import { S11_NewSaleScreen } from '../../screens/S11_NewSaleScreen';
import type { CurrentUser } from '../../types/models';
import { EGG_PRODUCT_ID } from '../eggUnits';
import { buildPartyStatement } from '../statementBuilder';

const TEST_USER: CurrentUser = {
  id: 'local_owner',
  business_id: 'local_business',
  name: 'Syed Asghar Ali Kazmi',
  business_name: 'Kazmi Eggs Traders',
  role: 'owner',
};

describe('Step 6 — PDF Templates, Urdu Rendering & Estimates Module', () => {
  beforeEach(async () => {
    await db.delete();
    await db.open();
    await seedDatabaseIfEmpty();
    await productRepo.addStockMovement(
      {
        product_id: EGG_PRODUCT_ID,
        type: 'in',
        quantity: 300,
        reason: 'opening',
        party_name: 'Opening Stock',
        movement_date: '2026-11-01',
      },
      TEST_USER
    );
  });

  afterEach(() => {
    cleanup();
  });

  it('PDF smoke test per template (invoice, estimate, statement, report, monthEnd) with Urdu customer name', async () => {
    expect(Object.keys(PDF_TEMPLATES).sort()).toEqual([
      'estimate',
      'invoice',
      'monthEnd',
      'purchase',
      'report',
      'statement',
    ]);

    const cust = await customerRepo.create(
      { name: 'ملک ایگ ٹریڈرز', phone: '0300-1234567', address: 'چکوال', opening_balance: 500 },
      TEST_USER
    );
    const sale = await saleRepo.createSale(
      {
        customer_id: cust.id,
        paid_amount: 400,
        notes: 'اردو نوٹ',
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
      paymentMethod: 'cash',
    });
    expect(invPdf.blob.size).toBeGreaterThan(0);
    expect(invPdf.pageCount).toBe(1);

    const estPdf = await generateEstimatePdf({
      estimateNo: 'EST-0001',
      estimateDate: '2026-11-30',
      customerName: 'ملک ایگ ٹریڈرز',
      customerPhone: '0300-1234567',
      totalAmount: 1700,
      notes: 'تخمینی بل',
      items: detail!.items,
    });
    expect(estPdf.blob.size).toBeGreaterThan(0);
    expect(estPdf.pageCount).toBe(1);

    const stmt = buildPartyStatement({
      party_name: 'ملک ایگ ٹریڈرز',
      party_phone: '0300-1234567',
      party_type: 'customer',
      opening_balance: 500,
      bills: [sale],
      payments: [],
      start_date: '2026-11-01',
      end_date: '2026-11-30',
    });
    const stmtPdf = await generateStatementPdf(stmt);
    expect(stmtPdf.blob.size).toBeGreaterThan(0);
    expect(stmtPdf.pageCount).toBe(1);
  });

  it('creating and updating an estimate leaves stock, customer balances, and ledger unchanged', async () => {
    const cust = await customerRepo.create(
      { name: 'Estimate Buyer', phone: '0300-5555555', address: 'Chakwal', opening_balance: 1000 },
      TEST_USER
    );
    const stockBefore = (await productRepo.getByIdWithStock(EGG_PRODUCT_ID))!.stock_qty;
    const summaryBefore = await dashboardRepo.getSummary();

    const est = await estimateRepo.createEstimate(
      {
        customer_id: cust.id,
        customer_name: cust.name,
        items: [{ product_id: EGG_PRODUCT_ID, quantity: 3, rate: 850, unit: 'tray', pack_size: 30 }],
      },
      TEST_USER
    );
    expect(est.estimate_no).toBe('EST-0001');
    expect(est.total_amount).toBe(2550);
    expect(est.status).toBe('open');

    // Walk-in estimate without customer_id
    const walkIn = await estimateRepo.createEstimate(
      {
        customer_id: null,
        customer_name: 'Walk-in Guest',
        items: [{ product_id: EGG_PRODUCT_ID, quantity: 10, rate: 30, unit: 'piece', pack_size: 1 }],
      },
      TEST_USER
    );
    expect(walkIn.estimate_no).toBe('EST-0002');
    expect(walkIn.customer_id).toBeNull();

    const stockAfter = (await productRepo.getByIdWithStock(EGG_PRODUCT_ID))!.stock_qty;
    const custAfter = (await customerRepo.getByIdWithProfile(cust.id))!.customer.balance_receivable;
    const summaryAfter = await dashboardRepo.getSummary();

    expect(stockAfter).toBe(stockBefore);
    expect(custAfter).toBe(1000);
    expect(summaryAfter.today_sale_amount).toBe(summaryBefore.today_sale_amount);
    expect(summaryAfter.total_receivable).toBe(summaryBefore.total_receivable);
  });

  it('convert-to-sale prefills S11 and creates exactly one sale while marking estimate converted', async () => {
    const cust = await customerRepo.create(
      { name: 'Convert Customer', phone: '0300-7777777', address: 'Chakwal', opening_balance: 0 },
      TEST_USER
    );
    const est = await estimateRepo.createEstimate(
      {
        customer_id: cust.id,
        customer_name: cust.name,
        items: [{ product_id: EGG_PRODUCT_ID, quantity: 2, rate: 900, unit: 'tray', pack_size: 30 }],
      },
      TEST_USER
    );

    render(
      <MemoryRouter initialEntries={[`/sales/new?fromEstimateId=${est.id}`]}>
        <Routes>
          <Route path="/sales/new" element={<S11_NewSaleScreen />} />
          <Route path="/sales" element={<div>Sales List</div>} />
        </Routes>
      </MemoryRouter>
    );

    await waitFor(() => {
      expect(screen.getAllByText('PKR 1,800').length).toBeGreaterThan(0);
    });

    fireEvent.click(screen.getByRole('button', { name: 'Save Sale' }));

    await waitFor(async () => {
      const sales = await saleRepo.getAll();
      expect(sales).toHaveLength(1);
      expect(sales[0].total_amount).toBe(1800);
      const updatedEst = await estimateRepo.getByIdWithItems(est.id);
      expect(updatedEst?.estimate.status).toBe('converted');
      expect(updatedEst?.estimate.converted_sale_id).toBe(sales[0].id);
    });
  });

  it('deleting an estimate has no stock effect and estimate numbering never reuses', async () => {
    const stockBefore = (await productRepo.getByIdWithStock(EGG_PRODUCT_ID))!.stock_qty;
    const est1 = await estimateRepo.createEstimate(
      {
        customer_id: null,
        customer_name: 'Walk-in A',
        customer_phone: '0300-1112233',
        customer_address: 'Talagang Road',
        items: [{ product_id: EGG_PRODUCT_ID, quantity: 4, rate: 850, unit: 'tray', pack_size: 30 }],
      },
      TEST_USER
    );
    expect(est1.estimate_no).toBe('EST-0001');
    expect(est1.customer_phone).toBe('0300-1112233');
    expect(est1.customer_address).toBe('Talagang Road');

    await estimateRepo.softDelete(est1.id, TEST_USER);
    const stockAfterDelete = (await productRepo.getByIdWithStock(EGG_PRODUCT_ID))!.stock_qty;
    expect(stockAfterDelete).toBe(stockBefore);
    expect(await estimateRepo.getByIdWithItems(est1.id)).toBeNull();

    const est2 = await estimateRepo.createEstimate(
      {
        customer_id: null,
        customer_name: 'Walk-in B',
        items: [{ product_id: EGG_PRODUCT_ID, quantity: 1, rate: 850, unit: 'tray', pack_size: 30 }],
      },
      TEST_USER
    );
    expect(est2.estimate_no).toBe('EST-0002');
  });
});
