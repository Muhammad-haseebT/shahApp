import 'fake-indexeddb/auto';
import { beforeEach, describe, expect, it } from 'vitest';
import { clearAppSettingsCache, setCachedSetting } from '../appSettingsCache';
import {
  DEFAULT_INVOICE_SETTINGS,
  getInvoiceSettings,
  setInvoiceSettings,
} from '../invoiceSettings';

/**
 * payment_allocation_opening (Settings > Invoices):
 *   'last'  = payments settle BILLS first (DEFAULT, today's behaviour)
 *   'first' = payments settle the OPENING balance first
 */
describe('payment_allocation_opening (Settings > Invoices)', () => {
  beforeEach(() => {
    clearAppSettingsCache();
    setInvoiceSettings({ ...DEFAULT_INVOICE_SETTINGS });
  });

  it('defaults to "last" — payments settle bills first (today\'s behaviour)', () => {
    expect(DEFAULT_INVOICE_SETTINGS.payment_allocation_opening).toBe('last');
    expect(getInvoiceSettings().payment_allocation_opening).toBe('last');
  });

  it('maps unknown or missing stored values back to "last"', () => {
    setCachedSetting('invoice_settings', { payment_allocation_opening: 'bogus' });
    expect(getInvoiceSettings().payment_allocation_opening).toBe('last');
    setCachedSetting('invoice_settings', {});
    expect(getInvoiceSettings().payment_allocation_opening).toBe('last');
  });

  it('setInvoiceSettings() round-trips "first" and back through the cache', () => {
    setInvoiceSettings({ ...DEFAULT_INVOICE_SETTINGS, payment_allocation_opening: 'first' });
    expect(getInvoiceSettings().payment_allocation_opening).toBe('first');
    setInvoiceSettings({ ...DEFAULT_INVOICE_SETTINGS, payment_allocation_opening: 'last' });
    expect(getInvoiceSettings().payment_allocation_opening).toBe('last');
  });
});
