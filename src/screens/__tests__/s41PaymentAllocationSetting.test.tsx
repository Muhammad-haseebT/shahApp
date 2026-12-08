// @vitest-environment jsdom
import 'fake-indexeddb/auto';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { clearAppSettingsCache } from '../../lib/appSettingsCache';
import {
  DEFAULT_INVOICE_SETTINGS,
  getInvoiceSettings,
  setInvoiceSettings,
} from '../../lib/invoiceSettings';
import { useUIStore } from '../../store/uiStore';
import { S41_SettingsScreen } from '../S41_SettingsScreen';

const LABEL = 'Payments settle: Bills first / Opening balance first';

async function openInvoicesModal(): Promise<HTMLSelectElement> {
  render(
    <MemoryRouter initialEntries={['/settings']}>
      <S41_SettingsScreen />
    </MemoryRouter>
  );
  fireEvent.click(screen.getByRole('button', { name: /Invoices/ }));
  await waitFor(() => expect(screen.getByRole('dialog')).toBeTruthy());
  return screen.getByLabelText(LABEL) as HTMLSelectElement;
}

describe('Settings > Invoices: payment allocation setting', () => {
  beforeEach(() => {
    clearAppSettingsCache();
    setInvoiceSettings({ ...DEFAULT_INVOICE_SETTINGS });
    useUIStore.setState({ isLoggedIn: true });
  });

  afterEach(() => cleanup());

  it(`shows "${LABEL}" with Bills first selected by default`, async () => {
    const select = await openInvoicesModal();
    expect(screen.getByText(LABEL)).toBeTruthy();
    expect(select.value).toBe('last');
    expect(getInvoiceSettings().payment_allocation_opening).toBe('last');
  });

  it('saving "Opening balance first" persists payment_allocation_opening = first', async () => {
    const select = await openInvoicesModal();
    fireEvent.change(select, { target: { value: 'first' } });
    expect(select.value).toBe('first');
    fireEvent.click(screen.getByRole('button', { name: 'Save' }));
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
    expect(getInvoiceSettings().payment_allocation_opening).toBe('first');
  });
});
