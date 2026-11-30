// @vitest-environment jsdom
import 'fake-indexeddb/auto';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { MemoryRouter, Route, Routes, useLocation } from 'react-router-dom';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { db } from '../../db/database';
import { seedDatabaseIfEmpty } from '../../db/seed';
import { S32_LedgerCustomersScreen } from '../S32_LedgerCustomersScreen';

function LocationProbe() {
  const loc = useLocation();
  return <div data-testid="location-pathname">{loc.pathname}</div>;
}

describe('S32 Ledger segmented tabs in-place switching', () => {
  beforeEach(async () => {
    await db.delete();
    await db.open();
    await seedDatabaseIfEmpty();
  });

  afterEach(() => {
    cleanup();
  });

  it('switches Customers, Suppliers, Sales, and Profit panels in place without changing route pathname', async () => {
    render(
      <MemoryRouter initialEntries={['/ledger']}>
        <LocationProbe />
        <Routes>
          <Route path="/ledger" element={<S32_LedgerCustomersScreen />} />
        </Routes>
      </MemoryRouter>
    );

    // Initial Customers panel
    expect(screen.getByTestId('location-pathname').textContent).toBe('/ledger');
    await waitFor(() => {
      expect(screen.getByText('Total receivable — customers owe you')).toBeTruthy();
    });
    expect(screen.getByRole('button', { name: 'Ledger' }).getAttribute('aria-current')).toBe('page');

    // Click Suppliers tab -> pathname stays /ledger, panel swaps to Suppliers
    fireEvent.click(screen.getByRole('tab', { name: 'Suppliers' }));
    expect(screen.getByTestId('location-pathname').textContent).toBe('/ledger');
    await waitFor(() => {
      expect(screen.getByText('Total payable — you owe suppliers')).toBeTruthy();
    });
    expect(screen.getByRole('button', { name: 'Ledger' }).getAttribute('aria-current')).toBe('page');

    // Click Sales tab -> pathname stays /ledger, panel swaps to Sales
    fireEvent.click(screen.getByRole('tab', { name: 'Sales' }));
    expect(screen.getByTestId('location-pathname').textContent).toBe('/ledger');
    await waitFor(() => {
      expect(screen.getByText('Total Received')).toBeTruthy();
      expect(screen.getByText('Outstanding')).toBeTruthy();
    });
    expect(screen.getByRole('button', { name: 'Ledger' }).getAttribute('aria-current')).toBe('page');

    // Click Profit tab -> pathname stays /ledger, panel swaps to Profit breakdown
    fireEvent.click(screen.getByRole('tab', { name: 'Profit' }));
    expect(screen.getByTestId('location-pathname').textContent).toBe('/ledger');
    await waitFor(() => {
      expect(screen.getByText('Breakdown')).toBeTruthy();
      expect(screen.getByText('Less: Purchases')).toBeTruthy();
      expect(screen.getByText('Less: Expenses')).toBeTruthy();
    });
    expect(screen.getByRole('button', { name: 'Ledger' }).getAttribute('aria-current')).toBe('page');

    // Click back to Customers tab -> pathname stays /ledger, panel swaps back
    fireEvent.click(screen.getByRole('tab', { name: 'Customers' }));
    expect(screen.getByTestId('location-pathname').textContent).toBe('/ledger');
    await waitFor(() => {
      expect(screen.getByText('Total receivable — customers owe you')).toBeTruthy();
    });
  });
});
