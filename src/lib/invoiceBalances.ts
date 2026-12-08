export interface InvoiceBalancesInput {
  total: number;
  initialPaid: number;
  previousBalance: number;
}

export interface InvoiceBalancesResult {
  paidAtBilling: number;
  balanceAtBilling: number;
  netOutstanding: number;
  totalOutstanding: number;
  advanceRemaining: number;
  statusAtBilling: 'paid' | 'partial' | 'unpaid';
}

/**
 * Pure V2 invoice balance calculation at billing time.
 * All monetary inputs must be integers (PKR).
 */
export function computeInvoiceBalances(input: InvoiceBalancesInput): InvoiceBalancesResult {
  const { total, initialPaid, previousBalance } = input;
  if (!Number.isInteger(total) || !Number.isInteger(initialPaid) || !Number.isInteger(previousBalance)) {
    throw new Error('computeInvoiceBalances: all monetary inputs must be integers');
  }
  if (initialPaid < 0 || initialPaid > total) {
    throw new Error(`computeInvoiceBalances: initialPaid (${initialPaid}) must be between 0 and total (${total})`);
  }

  const paidAtBilling = initialPaid;
  const balanceAtBilling = total - initialPaid;
  const netOutstanding = previousBalance + balanceAtBilling;
  const totalOutstanding = Math.max(0, netOutstanding);
  const advanceRemaining = netOutstanding < 0 ? -netOutstanding : 0;
  const statusAtBilling: 'paid' | 'partial' | 'unpaid' =
    balanceAtBilling === 0 ? 'paid' : initialPaid > 0 ? 'partial' : 'unpaid';

  return {
    paidAtBilling,
    balanceAtBilling,
    netOutstanding,
    totalOutstanding,
    advanceRemaining,
    statusAtBilling,
  };
}
