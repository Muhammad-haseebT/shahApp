import { customerRepo } from '../../repositories/index';
import type { CustomerWithBalance, SaleWithComputedStatus } from '../../types/models';

export async function resolveSaleInvoicePreviousBalance(
  sale: SaleWithComputedStatus,
  customer: Pick<CustomerWithBalance, 'id'> | null,
): Promise<number> {
  if (!customer) return 0;
  try {
    return await customerRepo.getBalanceBeforeSale(customer.id, sale);
  } catch {
    return 0;
  }
}
