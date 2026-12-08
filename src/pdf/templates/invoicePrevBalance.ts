import { customerRepo } from '../../repositories/index';
import type { CustomerWithBalance, SaleWithComputedStatus } from '../../types/models';

export async function resolveSaleInvoicePreviousBalance(
  sale: SaleWithComputedStatus,
  customer: Pick<CustomerWithBalance, 'id'> | null,
): Promise<number> {
  if (!customer) return 0;
  return customerRepo.getBalanceBeforeSale(customer.id, sale);
}
