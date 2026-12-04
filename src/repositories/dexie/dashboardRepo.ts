import { db } from '../../db/database';
import { formatDisplayDateTime, getTodayISODate } from '../../lib/formatters';
import type { DashboardSummary, DashboardTransactionItem, IDashboardRepo } from '../interfaces';
import { DexieCustomerRepo } from './customerRepo';
import { computeSaleStatus } from './helpers';
import { DexieSupplierRepo } from './supplierRepo';

export class DexieDashboardRepo implements IDashboardRepo {
  private customerRepo = new DexieCustomerRepo();
  private supplierRepo = new DexieSupplierRepo();

  async getSummary(period: 'today' | 'month' = 'month'): Promise<DashboardSummary> {
    const today = getTodayISODate();
    const monthPrefix = today.slice(0, 7);

    // Direct reads share one explicit transaction so concurrent table reads
    // cannot commit their implicit transactions out from under each other
    // ("Transaction committed too early").
    const [sales, purchases, expenses] = await db.transaction(
      'r',
      [db.sales, db.purchases, db.expenses],
      async () =>
        Promise.all([
          db.sales.filter((s) => s.deleted_at === null).toArray(),
          db.purchases.filter((p) => p.deleted_at === null).toArray(),
          db.expenses.filter((e) => e.deleted_at === null).toArray(),
        ])
    );

    // Sub-repo calls have their own (now transaction-wrapped) reads; run them
    // sequentially here to avoid nesting explicit transactions.
    const customersWithBal = await this.customerRepo.getAllWithBalances();
    const suppliersWithBal = await this.supplierRepo.getAllWithBalances();

    const inPeriod = (date: string) =>
      period === 'today' ? date === today : date.startsWith(monthPrefix);

    const todaySaleAmount = sales
      .filter((s) => inPeriod(s.bill_date))
      .reduce((sum, s) => sum + s.total_amount, 0);

    const todayPurchaseAmount = purchases
      .filter((p) => inPeriod(p.bill_date))
      .reduce((sum, p) => sum + p.total_amount, 0);

    const todayExpenseAmount = expenses
      .filter((e) => inPeriod(e.expense_date))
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
        sortKey: `${s.bill_date}|${s.created_at}`,
      })),
      ...purchases.map((p) => ({
        id: p.id,
        type: 'purchase' as const,
        title: `Purchase - ${p.supplier_name}`,
        datetime: formatDisplayDateTime(p.created_at),
        amount: p.total_amount,
        status: p.status,
        route: `/purchases/${p.id}`,
        sortKey: `${p.bill_date}|${p.created_at}`,
      })),
      ...expenses.map((e) => ({
        id: e.id,
        type: 'expense' as const,
        title: `Expense - ${e.category}`,
        datetime: formatDisplayDateTime(e.created_at),
        amount: e.amount,
        route: `/expenses/${e.id}`,
        sortKey: `${e.expense_date}|${e.created_at}`,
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
      recent_transactions: txItems.slice(0, 20).map(({ sortKey: _k, ...rest }) => rest),
    };
  }
}
