import { db } from '../../db/database';
import { formatDisplayDateTime, getTodayISODate } from '../../lib/formatters';
import type { DashboardSummary, DashboardTransactionItem, IDashboardRepo } from '../interfaces';
import { DexieCustomerRepo } from './customerRepo';
import { computeSaleStatus } from './helpers';
import { DexieSupplierRepo } from './supplierRepo';

export class DexieDashboardRepo implements IDashboardRepo {
  private customerRepo = new DexieCustomerRepo();
  private supplierRepo = new DexieSupplierRepo();

  async getSummary(): Promise<DashboardSummary> {
    const today = getTodayISODate();

    // Direct reads share one explicit transaction so concurrent table reads
    // cannot commit their implicit transactions out from under each other
    // ("Transaction committed too early").
    const [sales, purchases, expenses] = await db.transaction(
      'r',
      [db.sales, db.purchases, db.expenses],
      async () =>
        Promise.all([
          db.sales.where('bill_date').equals(today).filter((s) => s.deleted_at === null && !s.is_void).toArray(),
          db.purchases.where('bill_date').equals(today).filter((p) => p.deleted_at === null && !p.is_void).toArray(),
          db.expenses.where('expense_date').equals(today).filter((e) => e.deleted_at === null && !e.is_void).toArray(),
        ])
    );

    // Sub-repo calls have their own (now transaction-wrapped) reads; run them
    // sequentially here to avoid nesting explicit transactions.
    const customersWithBal = await this.customerRepo.getAllWithBalances();
    const suppliersWithBal = await this.supplierRepo.getAllWithBalances();

    const todaySaleAmount = sales
      .filter((s) => s.bill_date === today)
      .reduce((sum, s) => sum + s.total_amount, 0);

    const todayPurchaseAmount = purchases
      .filter((p) => p.bill_date === today)
      .reduce((sum, p) => sum + p.total_amount, 0);

    const todayExpenseAmount = expenses
      .filter((e) => e.expense_date === today)
      .reduce((sum, e) => sum + e.amount, 0);

    const totalReceivable = customersWithBal.reduce((sum, c) => sum + Math.max(0, c.balance_receivable), 0);
    const totalPayable = suppliersWithBal.reduce((sum, s) => sum + Math.max(0, s.balance_payable), 0);
    const totalCustomerAdvance = customersWithBal.reduce(
      (sum, c) => sum + (c.balance_receivable < 0 ? Math.abs(c.balance_receivable) : 0),
      0
    );
    const totalSupplierAdvance = suppliersWithBal.reduce(
      (sum, s) => sum + (s.balance_payable < 0 ? Math.abs(s.balance_payable) : 0),
      0
    );

    const totalCombined = totalReceivable + totalPayable;
    const payableRatio = totalCombined > 0 ? Math.min(1, totalPayable / totalCombined) : 0;

    const txItems: (DashboardTransactionItem & { sortKey: string })[] = [
      ...sales.map((s) => ({
        id: s.id,
        type: 'sale' as const,
        title: `Sale - ${s.customer_name}`,
        datetime: formatDisplayDateTime(s.created_at),
        amount: s.total_amount,
        status: computeSaleStatus(s),
        route: `/sales/${s.id}`,
        sortKey: s.created_at,
      })),
      ...purchases.map((p) => ({
        id: p.id,
        type: 'purchase' as const,
        title: `Purchase - ${p.supplier_name}`,
        datetime: formatDisplayDateTime(p.created_at),
        amount: p.total_amount,
        status: p.status,
        route: `/purchases/${p.id}`,
        sortKey: p.created_at,
      })),
      ...expenses.map((e) => ({
        id: e.id,
        type: 'expense' as const,
        title: `Expense - ${e.category}`,
        datetime: formatDisplayDateTime(e.created_at),
        amount: e.amount,
        route: `/expenses/${e.id}`,
        sortKey: e.created_at,
      })),
    ];

    txItems.sort((a, b) => b.sortKey.localeCompare(a.sortKey));

    return {
      today_sale_amount: todaySaleAmount,
      today_purchase_amount: todayPurchaseAmount,
      today_expense_amount: todayExpenseAmount,
      total_receivable: totalReceivable,
      total_payable: totalPayable,
      total_customer_advance: totalCustomerAdvance,
      total_supplier_advance: totalSupplierAdvance,
      payable_ratio: payableRatio,
      recent_transactions: txItems.slice(0, 5).map(({ sortKey: _k, ...rest }) => rest),
    };
  }
}
