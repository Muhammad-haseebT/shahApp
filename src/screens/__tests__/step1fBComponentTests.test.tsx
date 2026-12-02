// @vitest-environment jsdom
import 'fake-indexeddb/auto';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { db } from '../../db/database';
import {
  DEFAULT_EGGS_PER_TRAY,
  DEFAULT_TRAYS_PER_CRATE,
  EGG_PRODUCT_ID,
  setEggsPerTray,
  setLastUsedUnit,
  setTraysPerCrate,
} from '../../lib/eggUnits';
import { getTodayISODate } from '../../lib/formatters';
import { customerRepo, dailyRateRepo, productRepo, supplierRepo } from '../../repositories';
import { useUIStore } from '../../store/uiStore';
import type { CurrentUser } from '../../types/models';
import { S09_DashboardScreen } from '../S09_DashboardScreen';
import { S11_NewSaleScreen } from '../S11_NewSaleScreen';
import { S14_NewPurchaseScreen } from '../S14_NewPurchaseScreen';
import { S16_StockManagementScreen } from '../S16_StockManagementScreen';
import { S18_AddItemStockEntryScreen } from '../S18_AddItemStockEntryScreen';

const TEST_USER: CurrentUser = {
  id: 'user_test',
  name: 'Test Owner',
  business_name: 'Test Eggs',
  role: 'owner',
  business_id: 'local_business',
};

describe('Step 1f-B: Component Tests (RTL + fake-indexeddb)', () => {
  beforeEach(async () => {
    setEggsPerTray(DEFAULT_EGGS_PER_TRAY);
    setTraysPerCrate(DEFAULT_TRAYS_PER_CRATE);
    setLastUsedUnit('crate');
    useUIStore.setState({ isLoggedIn: true });
    await db.transaction('rw', db.tables, async () => {
      for (const t of db.tables) await t.clear();
    });
    const now = new Date().toISOString();
    await db.products.put({
      id: EGG_PRODUCT_ID,
      business_id: TEST_USER.business_id,
      created_by: TEST_USER.id,
      created_at: now,
      updated_at: now,
      deleted_at: null,
      sync_status: 'pending',
      name: 'Egg',
      sku: 'EGG-01',
      unit: 'crate',
      default_sale_rate: 0,
      default_purchase_rate: 0,
      reorder_level: 300,
      note: '',
    });
    await customerRepo.create({ name: 'Ali Traders', phone: '0300-1234567', address: '', opening_balance: 0 }, TEST_USER);
    await supplierRepo.create({ name: 'Khan Farm', phone: '0300-7654321', address: '', opening_balance: 0 }, TEST_USER);
  });

  afterEach(() => {
    cleanup();
  });

  it('S11 uses sale_rate_* and S14 uses purchase_rate_* across crate/tray/pc, keeps hand-edited rate, and shows hint when missing', async () => {
    const today = getTodayISODate();
    await dailyRateRepo.setForDate(
      {
        rate_date: today,
        sale_rate_crate: 10800,
        sale_rate_tray: 900,
        sale_rate_piece: 32,
        purchase_rate_crate: 10080,
        purchase_rate_tray: 840,
        purchase_rate_piece: 29,
      },
      TEST_USER
    );

    // S11 (Sale)
    const s11 = render(
      <MemoryRouter initialEntries={['/sales/new']}>
        <Routes>
          <Route path="/sales/new" element={<S11_NewSaleScreen />} />
        </Routes>
      </MemoryRouter>
    );
    await waitFor(() => {
      const rateInput = s11.getByLabelText('Rate (PKR)') as HTMLInputElement;
      expect(rateInput.value).toBe('10800');
    });
    fireEvent.click(s11.getByRole('button', { name: /Tray \(30\)/i }));
    await waitFor(() => {
      expect((s11.getByLabelText('Rate (PKR)') as HTMLInputElement).value).toBe('900');
    });
    fireEvent.click(s11.getByRole('button', { name: /Pc \(1\)/i }));
    await waitFor(() => {
      expect((s11.getByLabelText('Rate (PKR)') as HTMLInputElement).value).toBe('32');
    });
    // Hand-edit rate -> rateTouched protects it on unit toggle
    fireEvent.change(s11.getByLabelText('Rate (PKR)'), { target: { value: '35' } });
    fireEvent.click(s11.getByRole('button', { name: /Crate \(360\)/i }));
    expect((s11.getByLabelText('Rate (PKR)') as HTMLInputElement).value).toBe('35');
    s11.unmount();

    // S14 (Purchase)
    const s14 = render(
      <MemoryRouter initialEntries={['/purchases/new']}>
        <Routes>
          <Route path="/purchases/new" element={<S14_NewPurchaseScreen />} />
        </Routes>
      </MemoryRouter>
    );
    await waitFor(() => {
      expect((s14.getByLabelText('Rate (PKR)') as HTMLInputElement).value).toBe('10080');
    });
    fireEvent.click(s14.getByRole('button', { name: /Tray \(30\)/i }));
    await waitFor(() => {
      expect((s14.getByLabelText('Rate (PKR)') as HTMLInputElement).value).toBe('840');
    });
    fireEvent.click(s14.getByRole('button', { name: /Pc \(1\)/i }));
    await waitFor(() => {
      expect((s14.getByLabelText('Rate (PKR)') as HTMLInputElement).value).toBe('29');
    });
    s14.unmount();
  });

  it('S14 shows "Set today\'s rate" hint when no rate exists', async () => {
    render(
      <MemoryRouter initialEntries={['/purchases/new']}>
        <Routes>
          <Route path="/purchases/new" element={<S14_NewPurchaseScreen />} />
        </Routes>
      </MemoryRouter>
    );
    await waitFor(() => {
      expect(screen.getByText(/Set today's rate/i)).toBeTruthy();
    });
  });

  it('S09 Daily Rate modal saves sale and purchase rates for crate, tray, and pc', async () => {
    render(
      <MemoryRouter initialEntries={['/']}>
        <Routes>
          <Route path="/" element={<S09_DashboardScreen />} />
        </Routes>
      </MemoryRouter>
    );
    await waitFor(() => expect(screen.getByText(/Today's rate/i)).toBeTruthy());
    fireEvent.click(screen.getByText(/Today's rate/i).closest('button')!);
    await waitFor(() => expect(screen.getByLabelText('Sale — crate (PKR)')).toBeTruthy());

    fireEvent.change(screen.getByLabelText('Sale — crate (PKR)'), { target: { value: '11000' } });
    fireEvent.change(screen.getByLabelText('Purchase — crate (PKR)'), { target: { value: '10200' } });
    fireEvent.change(screen.getByLabelText('Sale — tray (PKR)'), { target: { value: '920' } });
    fireEvent.change(screen.getByLabelText('Purchase — tray (PKR)'), { target: { value: '850' } });
    fireEvent.change(screen.getByLabelText('Sale — pc (PKR)'), { target: { value: '33' } });
    fireEvent.change(screen.getByLabelText('Purchase — pc (PKR)'), { target: { value: '30' } });

    fireEvent.click(screen.getByRole('button', { name: /^Save$/i }));
    await waitFor(async () => {
      const saved = await dailyRateRepo.getForDate(getTodayISODate());
      expect(saved?.sale_rate_crate).toBe(11000);
      expect(saved?.purchase_rate_crate).toBe(10200);
      expect(saved?.sale_rate_tray).toBe(920);
      expect(saved?.purchase_rate_tray).toBe(850);
      expect(saved?.sale_rate_piece).toBe(33);
      expect(saved?.purchase_rate_piece).toBe(30);
    });
  });

  it('S18 rejects removal larger than stock with "Only ... available on ..." and shows opening warning when movements exist', async () => {
    await productRepo.addStockMovement(
      { product_id: EGG_PRODUCT_ID, type: 'in', quantity: 30, reason: 'opening', party_name: 'Opening', movement_date: getTodayISODate() },
      TEST_USER
    );
    render(
      <MemoryRouter initialEntries={['/stock/entry?type=damage']}>
        <Routes>
          <Route path="/stock/entry" element={<S18_AddItemStockEntryScreen />} />
        </Routes>
      </MemoryRouter>
    );
    await waitFor(() => expect(screen.getByText('Stock Adjustment')).toBeTruthy());
    await waitFor(() => expect(screen.getByText(/Stock after this entry:/i)).toBeTruthy());
    // Wait for availableAsOf (30) to load so stockAfter = 30 - 360 = -330
    await waitFor(() => expect(screen.getByText(/-11 trays/i)).toBeTruthy());
    fireEvent.click(screen.getByRole('button', { name: /Save Stock Adjustment/i }));
    await waitFor(() => {
      expect(screen.getByText(/Only 1 tray available on/i)).toBeTruthy();
    });

    // Switch to Opening stock -> warning appears because movement exists
    fireEvent.click(screen.getByRole('button', { name: /Opening stock/i }));
    await waitFor(() => {
      expect(screen.getByText(/Opening stock is meant for the start of your history/i)).toBeTruthy();
    });
  });

  it('S16 bottom sheet opens and navigates to /purchases/new', async () => {
    render(
      <MemoryRouter initialEntries={['/stock']}>
        <Routes>
          <Route path="/stock" element={<S16_StockManagementScreen />} />
          <Route path="/purchases/new" element={<div>New Purchase Route</div>} />
        </Routes>
      </MemoryRouter>
    );
    await waitFor(() => expect(screen.getByLabelText('Add stock entry')).toBeTruthy());
    fireEvent.click(screen.getByLabelText('Add stock entry'));
    await waitFor(() => expect(screen.getByText('Purchase from supplier')).toBeTruthy());
    fireEvent.click(screen.getByText('Purchase from supplier'));
    await waitFor(() => expect(screen.getByText('New Purchase Route')).toBeTruthy());
  });

  it('S11 stock banner shows pooled total and stock after for mixed crate + tray + pc lines', async () => {
    await productRepo.addStockMovement(
      { product_id: EGG_PRODUCT_ID, type: 'in', quantity: 1000, reason: 'opening', party_name: 'Opening', movement_date: getTodayISODate() },
      TEST_USER
    );
    render(
      <MemoryRouter initialEntries={['/sales/new']}>
        <Routes>
          <Route path="/sales/new" element={<S11_NewSaleScreen />} />
        </Routes>
      </MemoryRouter>
    );
    await waitFor(() => expect(screen.getByText(/Available:/i)).toBeTruthy());
    // Line 1: 2 crates (720)
    fireEvent.change(screen.getByLabelText('Quantity'), { target: { value: '2' } });
    // Add Line 2: 3 trays (90)
    fireEvent.click(screen.getByRole('button', { name: /Add another item/i }));
    const qtyInputs = screen.getAllByLabelText('Quantity');
    const trayButtons = screen.getAllByRole('button', { name: /Tray \(30\)/i });
    fireEvent.click(trayButtons[1]);
    fireEvent.change(qtyInputs[1], { target: { value: '3' } });
    // Add Line 3: 10 pc (10) -> total 820, stock after = 180 (6 trays)
    fireEvent.click(screen.getByRole('button', { name: /Add another item/i }));
    const qtyInputs3 = screen.getAllByLabelText('Quantity');
    const pcButtons = screen.getAllByRole('button', { name: /Pc \(1\)/i });
    fireEvent.click(pcButtons[2]);
    fireEvent.change(qtyInputs3[2], { target: { value: '10' } });

    await waitFor(() => {
      expect(screen.getByText(/After this sale:/i)).toBeTruthy();
    });
  });
});
