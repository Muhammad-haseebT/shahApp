// @vitest-environment jsdom
import 'fake-indexeddb/auto';
import { beforeEach, describe, expect, it } from 'vitest';
import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { db } from '../../db/database';
import { seedDatabaseIfEmpty } from '../../db/seed';
import { customerRepo, productRepo } from '../../repositories';
import { S11_NewSaleScreen } from '../S11_NewSaleScreen';
import type { CurrentUser } from '../../types/models';

const TEST_USER: CurrentUser = {
  id: 'u1',
  name: 'Owner',
  role: 'owner',
  business_id: 'biz_default',
  business_name: 'Test Business',
};

describe('Phase 13A-1: S11 stock banner uses registry conversion (crates = 360)', () => {
  beforeEach(async () => {
    await db.sales.clear();
    await db.sale_items.clear();
    await db.stock_movements.clear();
    await db.customers.clear();
    await seedDatabaseIfEmpty();
  });

  it('shows oversell shortfall when Full has 600 eggs and line is 2 crates (720 eggs)', async () => {
    await customerRepo.create(
      { name: 'Test Cust', phone: '0300-1112233', address: '', opening_balance: 0 },
      TEST_USER
    );
    const products = await productRepo.getAllWithStock();
    const full = products.find((p) => p.name === 'Full')!;
    await productRepo.addStockMovement(
      { product_id: full.id, type: 'in', quantity: 600, reason: 'opening', party_name: 'Opening', movement_date: '2026-12-01' },
      TEST_USER
    );

    render(
      <MemoryRouter initialEntries={['/sales/new']}>
        <Routes>
          <Route path="/sales/new" element={<S11_NewSaleScreen />} />
        </Routes>
      </MemoryRouter>
    );

    // Wait for Crate button and quantity input
    const crateBtn = await screen.findByRole('button', { name: /Crate \(360\)/i });
    fireEvent.click(crateBtn);
    const qtyInput = screen.getByLabelText('Quantity');
    fireEvent.change(qtyInput, { target: { value: '2' } });

    await waitFor(() => {
      expect(screen.getByText(/Not enough stock: short by 4 trays/i)).toBeTruthy();
    });
  });
});
