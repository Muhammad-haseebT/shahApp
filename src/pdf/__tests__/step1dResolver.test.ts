import { describe, it, expect, vi } from 'vitest';
import { resolveSaleInvoicePreviousBalance } from '../templates/invoicePrevBalance';
import { customerRepo } from '../../repositories/index';
import type { SaleWithComputedStatus } from '../../types/models';

describe('Step 1d — resolveSaleInvoicePreviousBalance (T7)', () => {
  const fakeSale = { id: 'sale-1' } as SaleWithComputedStatus;

  it('T7: propagates error from getBalanceBeforeSale and returns 0 for null customer', async () => {
    expect(await resolveSaleInvoicePreviousBalance(fakeSale, null)).toBe(0);

    const spy = vi.spyOn(customerRepo, 'getBalanceBeforeSale').mockRejectedValueOnce(new Error('DB boom'));
    await expect(resolveSaleInvoicePreviousBalance(fakeSale, { id: 'cust-1' })).rejects.toThrow('DB boom');
    spy.mockRestore();
  });
});
