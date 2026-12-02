// @vitest-environment jsdom
import 'fake-indexeddb/auto';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { MemoryRouter, Route, Routes, useLocation } from 'react-router-dom';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { db } from '../../db/database';
import { seedDatabaseIfEmpty } from '../../db/seed';
import { formatPKR } from '../../lib/formatters';
import {
  customerRepo,
  expenseRepo,
  purchaseRepo,
  saleRepo,
  settingsRepo,
  supplierRepo,
} from '../../repositories';
import { EGG_PRODUCT_ID } from '../../lib/eggUnits';
import { getTodayISODate } from '../../lib/formatters';
import { S10_SalesListScreen } from '../S10_SalesListScreen';
import { S23_ReceivePaymentScreen } from '../S23_ReceivePaymentScreen';
import { S32_LedgerCustomersScreen } from '../S32_LedgerCustomersScreen';
import { S36_ReportsScreen } from '../S36_ReportsScreen';
import { S38_MonthEndSummaryScreen } from '../S38_MonthEndSummaryScreen';
import { S39_SearchScreen } from '../S39_SearchScreen';
import { S42_ChangePasswordScreen } from '../S42_ChangePasswordScreen';
import type { CurrentUser } from '../../types/models';

const TEST_USER: CurrentUser = {
  id: 'user_owner_1',
  name: 'Owner',
  role: 'owner',
  business_id: 'biz_egg_1',
  business_name: 'Egg Khata Demo',
};

function LocationProbe() {
  const loc = useLocation();
  return <div data-testid="location-pathname">{loc.pathname}</div>;
}

describe('Phase 4 — Integration & Behavioral Tests', () => {
  beforeEach(async () => {
    await db.delete();
    await db.open();
    await seedDatabaseIfEmpty();
    const c1 = await customerRepo.create(
      { name: 'Cust One', phone: '0300-1111111', address: 'Chakwal', opening_balance: 0 },
      TEST_USER
    );
    await customerRepo.create(
      { name: 'Cust Two', phone: '0300-2222222', address: 'Chakwal', opening_balance: 0 },
      TEST_USER
    );
    const s1 = await supplierRepo.create(
      { name: 'Supp One', phone: '0300-3333333', address: 'Chakwal', opening_balance: 0 },
      TEST_USER
    );
    await saleRepo.createSale(
      {
        customer_id: c1.id,
        paid_amount: 500,
        items: [{ product_id: EGG_PRODUCT_ID, unit: 'tray', quantity: 2, rate: 850 }],
      },
      TEST_USER
    );
    await purchaseRepo.createPurchase(
      {
        supplier_id: s1.id,
        paid_amount: 500,
        items: [{ product_id: EGG_PRODUCT_ID, unit: 'tray', quantity: 1, rate: 780 }],
      },
      TEST_USER
    );
    await expenseRepo.create(
      { category: 'Rent', amount: 300, expense_date: getTodayISODate(), note: 'Shop' },
      TEST_USER
    );
  });

  afterEach(() => {
    cleanup();
  });

  it('chips filter lists live on Sales (S10) and Month-End Summary (S38) without changing URL', async () => {
    render(
      <MemoryRouter initialEntries={['/sales']}>
        <LocationProbe />
        <Routes>
          <Route path="/sales" element={<S10_SalesListScreen />} />
        </Routes>
      </MemoryRouter>
    );

    await waitFor(() => {
      expect(screen.getByText(/INV-0001/)).toBeTruthy();
    });

    // Click "Paid" chip — only paid sales should remain, URL stays /sales
    fireEvent.click(screen.getByRole('button', { name: 'Paid' }));
    expect(screen.getByTestId('location-pathname').textContent).toBe('/sales');
    await waitFor(() => {
      expect(screen.queryByText(/INV-0001/)).toBeNull();
    });

    // Switch back to All status
    fireEvent.click(screen.getByRole('button', { name: 'All status' }));
    await waitFor(() => {
      expect(screen.getByText(/INV-0001/)).toBeTruthy();
    });

    cleanup();

    // Also verify S38 month chips switch in place
    render(
      <MemoryRouter initialEntries={['/reports/month-end']}>
        <LocationProbe />
        <Routes>
          <Route path="/reports/month-end" element={<S38_MonthEndSummaryScreen />} />
        </Routes>
      </MemoryRouter>
    );

    const sepTab = screen.getByRole('tab', { name: 'Sep 2026' });
    fireEvent.click(sepTab);
    expect(sepTab.getAttribute('aria-selected')).toBe('true');
    expect(screen.getByTestId('location-pathname').textContent).toBe('/reports/month-end');
  });

  it('reports and ledger numbers match raw data and each other (Net profit = sales - purchases - expenses)', async () => {
    const [sales, purchases, expenses] = await Promise.all([
      saleRepo.getAll(),
      purchaseRepo.getAll(),
      expenseRepo.getAll(),
    ]);

    const rawSalesTotal = sales.reduce((sum, s) => sum + s.total_amount, 0);
    const rawPurchasesTotal = purchases.reduce((sum, p) => sum + p.total_amount, 0);
    const rawExpensesTotal = expenses.reduce((sum, e) => sum + e.amount, 0);
    const rawNetProfit = rawSalesTotal - rawPurchasesTotal - rawExpensesTotal;

    // Render Ledger Profit tab (defaults to 'this_month', switch period to 'All time')
    render(
      <MemoryRouter initialEntries={['/ledger?tab=profit']}>
        <Routes>
          <Route path="/ledger" element={<S32_LedgerCustomersScreen />} />
        </Routes>
      </MemoryRouter>
    );

    await waitFor(() => {
      expect(screen.getByText('Breakdown')).toBeTruthy();
    });

    // Switch Ledger period filter to All time so it covers all seeded records
    fireEvent.click(screen.getByRole('button', { name: 'This month' }));
    await waitFor(() => {
      expect(screen.getByRole('button', { name: 'All time' })).toBeTruthy();
    });
    fireEvent.click(screen.getByRole('button', { name: 'All time' }));

    await waitFor(() => {
      expect(screen.getAllByText(formatPKR(rawNetProfit)).length).toBeGreaterThan(0);
      expect(screen.getByText(formatPKR(rawSalesTotal))).toBeTruthy();
    });

    cleanup();

    // Render Reports (S36) and switch to Year (covers all current-year seeded records)
    const yearPrefix = new Date().toISOString().slice(0, 4);
    const yearSales = sales
      .filter((s) => s.bill_date.startsWith(yearPrefix))
      .reduce((sum, s) => sum + s.total_amount, 0);
    const yearExpenses = expenses
      .filter((e) => e.expense_date.startsWith(yearPrefix))
      .reduce((sum, e) => sum + e.amount, 0);

    render(
      <MemoryRouter initialEntries={['/reports']}>
        <Routes>
          <Route path="/reports" element={<S36_ReportsScreen />} />
        </Routes>
      </MemoryRouter>
    );

    fireEvent.click(screen.getByRole('tab', { name: 'Year' }));
    await waitFor(() => {
      expect(screen.getByText(formatPKR(yearSales))).toBeTruthy();
      expect(screen.getByText(formatPKR(yearExpenses))).toBeTruthy();
    });
  });

  it('search (S39) excludes soft-deleted records and shows S40 no-results state', async () => {
    const customers = await customerRepo.getAllWithBalances();
    const targetCustomer = customers[0];
    const sales = await saleRepo.getAll();
    const targetSale = sales[0];

    await customerRepo.softDelete(targetCustomer.id, TEST_USER);
    await saleRepo.softDelete(targetSale.id, TEST_USER);

    render(
      <MemoryRouter initialEntries={['/search']}>
        <Routes>
          <Route path="/search" element={<S39_SearchScreen />} />
        </Routes>
      </MemoryRouter>
    );

    // Wait for initial populated results (e.g., remaining non-deleted customer)
    await waitFor(() => {
      expect(screen.getByText(customers[1].name)).toBeTruthy();
    });

    // Soft-deleted customer and sale must NOT appear in default list
    expect(screen.queryByText(targetCustomer.name)).toBeNull();
    expect(screen.queryByText(new RegExp(targetSale.bill_no))).toBeNull();

    // Search for the soft-deleted customer -> Customers section must NOT appear
    const input = screen.getByPlaceholderText('Search records...');
    fireEvent.change(input, { target: { value: targetCustomer.name } });

    await waitFor(
      () => {
        expect(screen.queryByText('Customers')).toBeNull();
      },
      { timeout: 1500 }
    );

    // Search for a non-existent query -> triggers S40 No results found
    fireEvent.change(input, { target: { value: 'zzz-nonexistent-999' } });

    await waitFor(
      () => {
        expect(screen.getByText('No results found')).toBeTruthy();
      },
      { timeout: 1500 }
    );

    // Click Clear -> restores default populated results
    fireEvent.click(screen.getByRole('button', { name: 'Clear' }));
    await waitFor(() => {
      expect(screen.getByText(customers[1].name)).toBeTruthy();
    });
  });

  it('success screens (S48 & S49) display modal and route to expected destinations', async () => {
    // Test S42 -> S49 -> /settings
    render(
      <MemoryRouter initialEntries={['/settings/change-password']}>
        <LocationProbe />
        <Routes>
          <Route path="/settings/change-password" element={<S42_ChangePasswordScreen />} />
          <Route path="/settings" element={<div>Settings Landing</div>} />
        </Routes>
      </MemoryRouter>
    );

    const passwordInputs = document.querySelectorAll('input[type="password"]');
    fireEvent.change(passwordInputs[0], { target: { value: 'oldpass1' } });
    fireEvent.change(passwordInputs[1], { target: { value: 'newpass123' } });
    fireEvent.change(passwordInputs[2], { target: { value: 'newpass123' } });
    fireEvent.click(screen.getByRole('button', { name: 'Update password' }));

    await waitFor(
      () => {
        expect(screen.getByText('Changes saved')).toBeTruthy();
      },
      { timeout: 1500 }
    );

    fireEvent.click(screen.getByRole('button', { name: 'Done' }));
    await waitFor(() => {
      expect(screen.getByTestId('location-pathname').textContent).toBe('/settings');
      expect(screen.getByText('Settings Landing')).toBeTruthy();
    });

    cleanup();

    // Test S23 -> S48 -> /customers/:id
    const customers = await customerRepo.getAllWithBalances();
    const cust = customers[0];
    render(
      <MemoryRouter initialEntries={[`/customers/${cust.id}/receive-payment`]}>
        <LocationProbe />
        <Routes>
          <Route path="/customers/:id/receive-payment" element={<S23_ReceivePaymentScreen />} />
          <Route path="/customers/:id" element={<div>Customer Profile Landing</div>} />
        </Routes>
      </MemoryRouter>
    );

    await waitFor(() => {
      expect(screen.getByText(cust.name)).toBeTruthy();
    });

    const amountInput = screen.getByPlaceholderText('10000');
    fireEvent.change(amountInput, { target: { value: '500' } });
    fireEvent.click(screen.getByRole('button', { name: 'Record payment' }));

    await waitFor(() => {
      expect(screen.getByText('Payment recorded')).toBeTruthy();
    });

    fireEvent.click(screen.getByRole('button', { name: 'Back to profile' }));
    await waitFor(() => {
      expect(screen.getByTestId('location-pathname').textContent).toBe(`/customers/${cust.id}`);
      expect(screen.getByText('Customer Profile Landing')).toBeTruthy();
    });
  });

  it('settings data tools (export -> reset -> import) preserve and restore data', async () => {
    const created = await customerRepo.create(
      {
        name: 'Export Test Customer',
        phone: '0300-9998877',
        address: 'Lahore',
        opening_balance: 0,
        notes: '',
      },
      TEST_USER
    );

    const exportedJson = await settingsRepo.exportJSON();
    expect(exportedJson).toContain('Export Test Customer');

    // Reset removes custom customer
    await settingsRepo.eraseAllLocalData();
    const afterReset = await customerRepo.getAllWithBalances();
    expect(afterReset.some((c) => c.id === created.id)).toBe(false);

    // Import restores custom customer
    await settingsRepo.importJSON(exportedJson);
    const afterImport = await customerRepo.getAllWithBalances();
    expect(afterImport.some((c) => c.id === created.id && c.name === 'Export Test Customer')).toBe(
      true
    );
  });
});
