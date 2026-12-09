import { EGG_PRODUCT_ID } from './eggUnits';
import { addDaysISODate, formatDisplayDate, getTodayISODate } from './formatters';
import {
  customerRepo,
  expenseRepo,
  productRepo,
  purchaseRepo,
  saleRepo,
  supplierRepo,
} from '../repositories';
import { balancesAsOf } from '../repositories/dexie/partyCache';
import type {
  CustomerWithBalance,
  ExpenseRecord,
  PurchaseRecord,
  SaleWithComputedStatus,
  StockMovementRecord,
  SupplierWithBalance,
} from '../types/models';

export type SummaryPeriodKind = 'week' | 'month' | 'year' | 'customer';

export interface PeriodSummaryRange {
  startDate: string;
  endDate: string;
  label: string;
  period?: SummaryPeriodKind;
}

export interface PeriodChartBucket {
  key: string;
  label: string;
  fullLabel: string;
  saleAmount: number;
  expenseAmount: number;
  isToday?: boolean;
}

export interface TopCustomerRow {
  rank: number;
  name: string;
  bills: number;
  amount: number;
}

export interface ExpenseCategoryRow {
  category: string;
  amount: number;
  percent: number;
}

export interface EggStockPeriodSummary {
  openingPieces: number;
  purchasedPieces: number;
  soldPieces: number;
  adjustedPieces: number;
  closingPieces: number;
}

export interface OutstandingCustomerRow {
  name: string;
  phone: string;
  balance: number;
}

export interface PeriodSummary {
  periodLabel: string;
  startDate: string;
  endDate: string;
  generatedDate: string;
  periodKind: SummaryPeriodKind;
  totalSale: number;
  discountGiven: number;
  totalPurchase: number;
  totalExpense: number;
  netProfit: number;
  billsIssued: number;
  eggsSoldPieces: number;
  receivableAtEnd: number;
  customerAdvanceAtEnd: number;
  payableAtEnd: number;
  supplierAdvanceAtEnd: number;
  top5Customers: TopCustomerRow[];
  top3OutstandingCustomers: OutstandingCustomerRow[];
  expensesByCategory: ExpenseCategoryRow[];
  stockSummary: EggStockPeriodSummary;
  chartBuckets: PeriodChartBucket[];
}

export function computePeriodSummaryFromData(params: {
  range: PeriodSummaryRange;
  sales: SaleWithComputedStatus[];
  purchases: PurchaseRecord[];
  expenses: ExpenseRecord[];
  customers: CustomerWithBalance[];
  suppliers: SupplierWithBalance[];
  movements: StockMovementRecord[];
  asOfBalances?: {
    customers: Array<{ id: string; balance: number }>;
    suppliers: Array<{ id: string; balance: number }>;
  };
}): PeriodSummary {
  const { range, sales, purchases, expenses, customers, suppliers, movements, asOfBalances } = params;
  const periodKind: SummaryPeriodKind = range.period ?? 'month';

  const periodSales = sales.filter(
    (s) => s.bill_date >= range.startDate && s.bill_date <= range.endDate
  );
  const periodPurchases = purchases.filter(
    (p) => p.bill_date >= range.startDate && p.bill_date <= range.endDate
  );
  const periodExpenses = expenses.filter(
    (e) => e.expense_date >= range.startDate && e.expense_date <= range.endDate
  );

  const totalSale = periodSales.reduce((sum, s) => sum + s.total_amount, 0);
  const totalPurchase = periodPurchases.reduce((sum, p) => sum + p.total_amount, 0);
  const totalExpense = periodExpenses.reduce((sum, e) => sum + e.amount, 0);
  const netProfit = totalSale - totalPurchase - totalExpense;
  const billsIssued = periodSales.length;

  // Stock summary from stock_movements by date
  let openingPieces = 0;
  let purchasedPieces = 0;
  let soldPieces = 0;
  let adjustedPieces = 0;

  for (const m of movements) {
    if (m.movement_date < range.startDate) {
      openingPieces += m.quantity;
    } else if (m.movement_date <= range.endDate) {
      if (m.reason === 'purchase') {
        purchasedPieces += m.quantity;
      } else if (m.reason === 'sale') {
        soldPieces += Math.abs(m.quantity);
      } else {
        adjustedPieces += m.quantity;
      }
    }
  }
  const closingPieces = openingPieces + purchasedPieces - soldPieces + adjustedPieces;

  const custEnd = asOfBalances
    ? asOfBalances.customers
    : customers.map((c) => ({ id: c.id, balance: c.balance_receivable }));
  const supEnd = asOfBalances
    ? asOfBalances.suppliers
    : suppliers.map((s) => ({ id: s.id, balance: s.balance_payable }));
  const receivableAtEnd = custEnd.reduce((sum, c) => sum + Math.max(0, c.balance), 0);
  const customerAdvanceAtEnd = custEnd.reduce((sum, c) => sum + Math.max(0, -c.balance), 0);
  const payableAtEnd = supEnd.reduce((sum, s) => sum + Math.max(0, s.balance), 0);
  const supplierAdvanceAtEnd = supEnd.reduce((sum, s) => sum + Math.max(0, -s.balance), 0);

  // Top 5 customers by sales in period
  const custAgg = new Map<string, { name: string; bills: number; amount: number }>();
  for (const s of periodSales) {
    const prev = custAgg.get(s.customer_name) ?? { name: s.customer_name, bills: 0, amount: 0 };
    prev.bills += 1;
    prev.amount += s.total_amount;
    custAgg.set(s.customer_name, prev);
  }
  const top5Customers: TopCustomerRow[] = [...custAgg.values()]
    .sort((a, b) => b.amount - a.amount)
    .slice(0, 5)
    .map((c, idx) => ({ rank: idx + 1, ...c }));

  const top3OutstandingCustomers: OutstandingCustomerRow[] = [...customers]
    .filter((c) => c.balance_receivable > 0)
    .sort((a, b) => b.balance_receivable - a.balance_receivable)
    .slice(0, 3)
    .map((c) => ({ name: c.name, phone: c.phone, balance: c.balance_receivable }));

  // Expenses by category
  const expAgg = new Map<string, number>();
  for (const e of periodExpenses) {
    expAgg.set(e.category, (expAgg.get(e.category) ?? 0) + e.amount);
  }
  const expensesByCategory: ExpenseCategoryRow[] = [...expAgg.entries()]
    .sort((a, b) => b[1] - a[1])
    .map(([category, amount]) => ({
      category,
      amount,
      percent: totalExpense > 0 ? Math.round((amount / totalExpense) * 100) : 0,
    }));

  // Chart buckets
  const todayIso = getTodayISODate();
  const chartBuckets: PeriodChartBucket[] = [];

  if (periodKind === 'week') {
    const saleByDate = new Map<string, number>();
    const expByDate = new Map<string, number>();
    for (const s of periodSales) saleByDate.set(s.bill_date, (saleByDate.get(s.bill_date) ?? 0) + s.total_amount);
    for (const e of periodExpenses) expByDate.set(e.expense_date, (expByDate.get(e.expense_date) ?? 0) + e.amount);
    for (let i = 0; i < 7; i++) {
      const iso = addDaysISODate(range.startDate, i);
      const d = new Date(`${iso}T00:00:00`);
      const label = d.toLocaleString('en-PK', { weekday: 'short' }).slice(0, 3);
      chartBuckets.push({
        key: iso,
        label,
        fullLabel: `${label} (${iso})`,
        saleAmount: saleByDate.get(iso) ?? 0,
        expenseAmount: expByDate.get(iso) ?? 0,
        isToday: iso === todayIso,
      });
    }
  } else if (periodKind === 'month') {
    const saleByDate = new Map<string, number>();
    const expByDate = new Map<string, number>();
    for (const s of periodSales) saleByDate.set(s.bill_date, (saleByDate.get(s.bill_date) ?? 0) + s.total_amount);
    for (const e of periodExpenses) expByDate.set(e.expense_date, (expByDate.get(e.expense_date) ?? 0) + e.amount);
    const start = new Date(`${range.startDate}T00:00:00`);
    const daysInMonth = new Date(start.getFullYear(), start.getMonth() + 1, 0).getDate();
    const ym = range.startDate.slice(0, 7);
    for (let day = 1; day <= daysInMonth; day++) {
      const iso = `${ym}-${String(day).padStart(2, '0')}`;
      chartBuckets.push({
        key: iso,
        label: String(day),
        fullLabel: `${day} ${range.label}`,
        saleAmount: saleByDate.get(iso) ?? 0,
        expenseAmount: expByDate.get(iso) ?? 0,
        isToday: iso === todayIso,
      });
    }
  } else if (periodKind === 'year') {
    const saleByMonth = new Map<string, number>();
    const expByMonth = new Map<string, number>();
    for (const s of periodSales) {
      const ym = s.bill_date.slice(0, 7);
      saleByMonth.set(ym, (saleByMonth.get(ym) ?? 0) + s.total_amount);
    }
    for (const e of periodExpenses) {
      const ym = e.expense_date.slice(0, 7);
      expByMonth.set(ym, (expByMonth.get(ym) ?? 0) + e.amount);
    }
    const year = range.startDate.slice(0, 4);
    const names = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
    for (let m = 0; m < 12; m++) {
      const ym = `${year}-${String(m + 1).padStart(2, '0')}`;
      chartBuckets.push({
        key: ym,
        label: names[m],
        fullLabel: `${names[m]} ${year}`,
        saleAmount: saleByMonth.get(ym) ?? 0,
        expenseAmount: expByMonth.get(ym) ?? 0,
        isToday: ym === todayIso.slice(0, 7),
      });
    }
  } else {
    for (const c of top5Customers) {
      chartBuckets.push({
        key: c.name,
        label: c.name.slice(0, 10),
        fullLabel: c.name,
        saleAmount: c.amount,
        expenseAmount: 0,
      });
    }
  }

  return {
    periodLabel: range.label,
    startDate: range.startDate,
    endDate: range.endDate,
    generatedDate: formatDisplayDate(todayIso),
    discountGiven: sales.reduce((sum, s) => sum + (s.discount_amount ?? 0), 0),
    periodKind,
    totalSale,
    totalPurchase,
    totalExpense,
    netProfit,
    billsIssued,
    eggsSoldPieces: soldPieces,
    receivableAtEnd,
    customerAdvanceAtEnd,
    payableAtEnd,
    supplierAdvanceAtEnd,
    top5Customers,
    top3OutstandingCustomers,
    expensesByCategory,
    stockSummary: {
      openingPieces,
      purchasedPieces,
      soldPieces,
      adjustedPieces,
      closingPieces,
    },
    chartBuckets,
  };
}

export async function buildPeriodSummary(range: PeriodSummaryRange): Promise<PeriodSummary> {
  const [sales, purchases, expenses, customers, suppliers, movements, asOfBalances] = await Promise.all([
    saleRepo.getByDateRange(range.startDate, range.endDate),
    purchaseRepo.getByDateRange(range.startDate, range.endDate),
    expenseRepo.getByDateRange(range.startDate, range.endDate),
    customerRepo.getAllWithBalances(),
    supplierRepo.getAllWithBalances(),
    productRepo.getMovementsByProduct(EGG_PRODUCT_ID),
    balancesAsOf(range.endDate),
  ]);

  return computePeriodSummaryFromData({
    range,
    sales,
    purchases,
    expenses,
    customers,
    suppliers,
    movements,
    asOfBalances,
  });
}
