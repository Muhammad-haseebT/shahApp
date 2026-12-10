// @vitest-environment jsdom
import 'fake-indexeddb/auto';
import { cleanup, render, screen } from '@testing-library/react';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { db } from '../../db/database';
import { S11_NewSaleScreen } from '../S11_NewSaleScreen';
import { S14_NewPurchaseScreen } from '../S14_NewPurchaseScreen';

describe('Step 2f (F5) — S11 & S14 edit prefill blocks bills missing initial_paid', () => {
  beforeEach(async () => {
    db.close();
    await db.delete();
    await db.open();
    const now = '2026-12-01T10:00:00.000Z';
    await db.customers.add({
      id: 'c1',
      business_id: 'biz-1',
      name: 'Cust 1',
      phone: '0300-1111111',
      address: 'Addr',
      opening_balance: 0,
      notes: '',
      status: 'active',
      created_by: 'u1',
      created_at: now,
      updated_at: now,
      deleted_at: null,
      sync_status: 'synced',
    });
    await db.suppliers.add({
      id: 'sup1',
      business_id: 'biz-1',
      name: 'Sup 1',
      phone: '0311-1111111',
      address: 'Addr',
      opening_balance: 0,
      notes: '',
      status: 'active',
      created_by: 'u1',
      created_at: now,
      updated_at: now,
      deleted_at: null,
      sync_status: 'synced',
    });
    await db.sales.add({
      id: 's-no-ip',
      business_id: 'biz-1',
      bill_no: 'INV-1',
      customer_id: 'c1',
      customer_name: 'Cust 1',
      bill_date: '2026-12-01',
      due_date: '2026-12-08',
      total_amount: 1000,
      discount_amount: 0,
      paid_amount: 500,
      balance_amount: 500,
      status: 'partial',
      notes: '',
      created_by: 'u1',
      created_at: now,
      updated_at: now,
      deleted_at: null,
      sync_status: 'synced',
    });
    await db.purchases.add({
      id: 'p-no-ip',
      business_id: 'biz-1',
      bill_no: 'PU-1',
      supplier_id: 'sup1',
      supplier_name: 'Sup 1',
      bill_date: '2026-12-01',
      total_amount: 1000,
      paid_amount: 500,
      balance_amount: 500,
      status: 'partial',
      notes: '',
      created_by: 'u1',
      created_at: now,
      updated_at: now,
      deleted_at: null,
      sync_status: 'synced',
    });
  });

  afterEach(() => {
    cleanup();
  });

  it('S11 edit prefill shows error and disables save when initial_paid is missing', async () => {
    render(
      <MemoryRouter initialEntries={['/sales/s-no-ip/edit']}>
        <Routes>
          <Route path="/sales/:id/edit" element={<S11_NewSaleScreen />} />
        </Routes>
      </MemoryRouter>,
    );

    await screen.findByText(/initial_paid is missing/i);
    const saveBtn = screen.getByRole('button', { name: /Update Sale/i }) as HTMLButtonElement;
    expect(saveBtn.disabled).toBe(true);
  });

  it('S14 edit prefill shows error and disables save when initial_paid is missing', async () => {
    render(
      <MemoryRouter initialEntries={['/purchases/p-no-ip/edit']}>
        <Routes>
          <Route path="/purchases/:id/edit" element={<S14_NewPurchaseScreen />} />
        </Routes>
      </MemoryRouter>,
    );

    await screen.findByText(/initial_paid is missing/i);
    const saveBtn = screen.getByRole('button', { name: /Update Purchase/i }) as HTMLButtonElement;
    expect(saveBtn.disabled).toBe(true);
  });
});
