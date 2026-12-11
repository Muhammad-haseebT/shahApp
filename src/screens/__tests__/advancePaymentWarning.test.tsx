// @vitest-environment jsdom
import 'fake-indexeddb/auto';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { db } from '../../db/database';
import { S23_ReceivePaymentScreen } from '../S23_ReceivePaymentScreen';
import { S28_MakePaymentScreen } from '../S28_MakePaymentScreen';
import { customerRepo, paymentRepo, saleRepo, supplierRepo, purchaseRepo } from '../../repositories';

const testUser = {
  id: 'u1',
  email: 'owner@local',
  name: 'Owner',
  role: 'owner' as const,
  business_id: 'b1',
  business_name: 'Test Farm',
};

vi.mock('../../hooks/useCurrentUser', () => ({
  useCurrentUser: () => testUser,
}));

describe('Advance payment warning & in-app confirm (S23 & S28)', () => {
  beforeEach(async () => {
    cleanup();
    await db.delete();
    await db.open();
    const now = new Date().toISOString();
    await db.products.put({
      id: 'p1',
      business_id: 'b1',
      name: 'Full',
      sku: 'FULL',
      unit: 'crate',
      default_sale_rate: 1000,
      default_purchase_rate: 900,
      reorder_level: 0,
      note: '',
      is_active: true,
      created_by: 'u1',
      created_at: now,
      updated_at: now,
      deleted_at: null,
      sync_status: 'pending',
    });
  });

  it('S23 customer: no warning at 1000, warns "PKR 500 advance banega" and requires in-app confirm at 1500', async () => {
    const cust = await customerRepo.create({ name: 'Cust A', phone: '0300-1111111', address: '', opening_balance: 0 }, testUser);
    await saleRepo.createSale(
      {
        customer_id: cust.id,
        bill_date: '2026-12-10',
        paid_amount: 0,
        items: [{ product_id: 'p1', unit: 'crate', quantity: 1, rate: 1000 }],
      },
      testUser,
    );

    render(
      <MemoryRouter initialEntries={[`/customers/${cust.id}/receive-payment`]}>
        <Routes>
          <Route path="/customers/:id/receive-payment" element={<S23_ReceivePaymentScreen />} />
        </Routes>
      </MemoryRouter>,
    );

    await screen.findByText('PKR 1,000');

    const amtInput = screen.getByLabelText('Amount (PKR)');
    fireEvent.change(amtInput, { target: { value: '1000' } });
    expect(screen.queryByText(/advance banega/i)).toBeNull();

    fireEvent.change(amtInput, { target: { value: '1500' } });
    await screen.findByText('PKR 500 advance banega');

    const spy = vi.spyOn(paymentRepo, 'recordCustomerPayment');
    fireEvent.click(screen.getByRole('button', { name: 'Record payment' }));
    expect(spy).not.toHaveBeenCalled();

    const dialog = await screen.findByRole('dialog');
    expect(dialog.textContent).toContain('PKR 500 advance banega');

    fireEvent.click(screen.getByRole('button', { name: 'Confirm' }));
    await waitFor(() => expect(spy).toHaveBeenCalledTimes(1));
    expect(spy.mock.calls[0][0].amount).toBe(1500);
    spy.mockRestore();
  });

  it('S28 supplier: no warning at 1000, warns "PKR 500 advance banega" and requires in-app confirm at 1500', async () => {
    const sup = await supplierRepo.create({ name: 'Sup A', phone: '0311-1111111', address: '', opening_balance: 0 }, testUser);
    await purchaseRepo.createPurchase(
      {
        supplier_id: sup.id,
        bill_date: '2026-12-10',
        paid_amount: 0,
        items: [{ product_id: 'p1', unit: 'crate', quantity: 1, rate: 1000 }],
      },
      testUser,
    );

    render(
      <MemoryRouter initialEntries={[`/suppliers/${sup.id}/make-payment`]}>
        <Routes>
          <Route path="/suppliers/:id/make-payment" element={<S28_MakePaymentScreen />} />
        </Routes>
      </MemoryRouter>,
    );

    await screen.findByText('PKR 1,000');

    const amtInput = screen.getByLabelText('Amount (PKR)');
    fireEvent.change(amtInput, { target: { value: '1000' } });
    expect(screen.queryByText(/advance banega/i)).toBeNull();

    fireEvent.change(amtInput, { target: { value: '1500' } });
    await screen.findByText('PKR 500 advance banega');

    const spy = vi.spyOn(paymentRepo, 'recordSupplierPayment');
    fireEvent.click(screen.getByRole('button', { name: 'Record payment' }));
    expect(spy).not.toHaveBeenCalled();

    const dialog = await screen.findByRole('dialog');
    expect(dialog.textContent).toContain('PKR 500 advance banega');

    fireEvent.click(screen.getByRole('button', { name: 'Confirm' }));
    await waitFor(() => expect(spy).toHaveBeenCalledTimes(1));
    expect(spy.mock.calls[0][0].amount).toBe(1500);
    spy.mockRestore();
  });
});
