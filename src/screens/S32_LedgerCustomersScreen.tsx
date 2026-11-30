import { useMemo, useState } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import { C01_MobileShell } from '../components/C01_MobileShell';
import { C02_BottomNav } from '../components/C02_BottomNav';
import { C03_Header } from '../components/C03_Header';
import { C05_FilterChip } from '../components/C05_FilterChip';
import { C06_SectionHeader } from '../components/C06_SectionHeader';
import { C08_KpiCard } from '../components/C08_KpiCard';
import { C09_RecordCard } from '../components/C09_RecordCard';
import { C13_PickerModal, type PickerOption } from '../components/C13_PickerModal';
import { C14_SummaryCard } from '../components/C14_SummaryCard';
import { C16_EmptyState } from '../components/C16_EmptyState';
import { useAsyncData } from '../hooks/useAsyncData';
import { addDaysISODate, formatDisplayDate, formatPKR, getTodayISODate } from '../lib/formatters';
import { customerRepo, expenseRepo, purchaseRepo, saleRepo, supplierRepo } from '../repositories';

export type LedgerSegment = 'customers' | 'suppliers' | 'sales' | 'profit';
type CustomerFilter = 'all_due' | 'overdue' | 'all_customers';
type SupplierFilter = 'all_due' | 'unpaid' | 'all_suppliers';
type PeriodFilter = 'this_week' | 'this_month' | 'all';

const CUSTOMER_FILTER_OPTIONS: PickerOption[] = [
  { value: 'all_due', label: 'With balance due' },
  { value: 'overdue', label: 'Overdue only' },
  { value: 'all_customers', label: 'All customers' },
];

const SUPPLIER_FILTER_OPTIONS: PickerOption[] = [
  { value: 'all_due', label: 'With payable due' },
  { value: 'unpaid', label: 'Unpaid only' },
  { value: 'all_suppliers', label: 'All suppliers' },
];

const PERIOD_OPTIONS: PickerOption[] = [
  { value: 'this_week', label: 'This week' },
  { value: 'this_month', label: 'This month' },
  { value: 'all', label: 'All time' },
];

function isLedgerSegment(val: string | null): val is LedgerSegment {
  return val === 'customers' || val === 'suppliers' || val === 'sales' || val === 'profit';
}

function matchesPeriod(isoDate: string, period: PeriodFilter): boolean {
  if (period === 'all') return true;
  const today = getTodayISODate();
  if (period === 'this_week') return isoDate >= addDaysISODate(today, -6);
  return isoDate.startsWith(today.slice(0, 7));
}

export function S32_LedgerCustomersScreen({
  initialSegment = 'customers',
}: {
  initialSegment?: LedgerSegment;
}) {
  const navigate = useNavigate();
  const [searchParams, setSearchParams] = useSearchParams();
  const paramTab = searchParams.get('tab');
  const activeSegment: LedgerSegment = isLedgerSegment(paramTab) ? paramTab : initialSegment;

  const [customerFilter, setCustomerFilter] = useState<CustomerFilter>('all_due');
  const [supplierFilter, setSupplierFilter] = useState<SupplierFilter>('all_due');
  const [periodFilter, setPeriodFilter] = useState<PeriodFilter>('this_month');
  const [pickerType, setPickerType] = useState<'customer' | 'supplier' | 'period' | null>(null);

  const { data: customers, loading: loadingCustomers } = useAsyncData(
    () => customerRepo.getAllWithBalances(),
    []
  );
  const { data: suppliers, loading: loadingSuppliers } = useAsyncData(
    () => supplierRepo.getAllWithBalances(),
    []
  );
  const { data: sales, loading: loadingSales } = useAsyncData(() => saleRepo.getAll(), []);
  const { data: purchases, loading: loadingPurchases } = useAsyncData(
    () => purchaseRepo.getAll(),
    []
  );
  const { data: expenses, loading: loadingExpenses } = useAsyncData(
    () => expenseRepo.getAll(),
    []
  );

  const handleSegment = (next: LedgerSegment) => {
    setSearchParams({ tab: next }, { replace: true });
  };

  // Customers panel data
  const filteredCustomers = useMemo(() => {
    return (customers ?? []).filter((c) => {
      if (customerFilter === 'overdue') return c.computed_status === 'overdue';
      if (customerFilter === 'all_due') return c.balance_receivable > 0;
      return true;
    });
  }, [customers, customerFilter]);
  const totalReceivable = customers?.reduce((sum, c) => sum + c.balance_receivable, 0) ?? 0;

  // Suppliers panel data
  const filteredSuppliers = useMemo(() => {
    return (suppliers ?? []).filter((s) => {
      if (supplierFilter === 'unpaid') return s.computed_status === 'unpaid';
      if (supplierFilter === 'all_due') return s.balance_payable > 0;
      return true;
    });
  }, [suppliers, supplierFilter]);
  const totalPayable = suppliers?.reduce((sum, s) => sum + s.balance_payable, 0) ?? 0;

  // Sales panel data (PROVISIONAL)
  const periodSales = useMemo(
    () => (sales ?? []).filter((s) => matchesPeriod(s.bill_date, periodFilter)),
    [sales, periodFilter]
  );
  const totalSalesAmt = periodSales.reduce((sum, s) => sum + s.total_amount, 0);
  const totalReceivedAmt = periodSales.reduce((sum, s) => sum + s.paid_amount, 0);
  const totalOutstandingAmt = periodSales.reduce((sum, s) => sum + s.balance_amount, 0);

  // Profit panel data (PROVISIONAL)
  const periodPurchases = useMemo(
    () => (purchases ?? []).filter((p) => matchesPeriod(p.bill_date, periodFilter)),
    [purchases, periodFilter]
  );
  const periodExpenses = useMemo(
    () => (expenses ?? []).filter((e) => matchesPeriod(e.expense_date, periodFilter)),
    [expenses, periodFilter]
  );
  const totalPurchasesAmt = periodPurchases.reduce((sum, p) => sum + p.total_amount, 0);
  const totalExpensesAmt = periodExpenses.reduce((sum, e) => sum + e.amount, 0);
  const netProfit = totalSalesAmt - totalPurchasesAmt - totalExpensesAmt;

  const periodLabel = PERIOD_OPTIONS.find((o) => o.value === periodFilter)?.label ?? 'This month';

  return (
    <C01_MobileShell>
      <C03_Header
        title="Ledger"
        variant="list"
        rightIcon={activeSegment === 'suppliers' ? 'supplier' : 'customer'}
        onRightClick={() =>
          navigate(activeSegment === 'suppliers' ? '/suppliers' : '/customers')
        }
        rightAriaLabel={activeSegment === 'suppliers' ? 'All suppliers' : 'All customers'}
      />

      <div className="flex-1 px-4 pb-24 flex flex-col gap-4">
        {/* Segment Tabs — always switch content in place */}
        <div role="tablist" aria-label="Ledger sections" className="flex gap-2 overflow-x-auto pb-1">
          {(['customers', 'suppliers', 'sales', 'profit'] as LedgerSegment[]).map((s) => {
            const isActive = activeSegment === s;
            return (
              <button
                key={s}
                type="button"
                role="tab"
                aria-selected={isActive}
                onClick={() => handleSegment(s)}
                className={`shrink-0 px-4 min-h-[44px] rounded-full text-[14px] font-semibold transition-colors whitespace-nowrap ${
                  isActive
                    ? 'bg-primary text-white'
                    : 'bg-surface border border-border-subtle text-muted'
                }`}
              >
                {s.charAt(0).toUpperCase() + s.slice(1)}
              </button>
            );
          })}
        </div>

        {/* CUSTOMERS PANEL */}
        {activeSegment === 'customers' && (
          <>
            <div className="flex items-center justify-between gap-2">
              <C05_FilterChip
                label={
                  CUSTOMER_FILTER_OPTIONS.find((o) => o.value === customerFilter)?.label ??
                  'With balance due'
                }
                active={customerFilter !== 'all_customers'}
                dotColor={customerFilter === 'overdue' ? 'danger' : 'primary'}
                onClick={() => setPickerType('customer')}
              />
              <button
                type="button"
                onClick={() => navigate('/customers')}
                className="min-h-[44px] px-2 text-[12px] font-semibold text-primary whitespace-nowrap"
              >
                All customers →
              </button>
            </div>

            <div className="bg-surface rounded-2xl p-4 shadow-card relative overflow-hidden">
              <span className="absolute left-0 top-0 bottom-0 w-1 bg-primary rounded-l-full" />
              <p className="text-[12px] text-muted pl-2">Total receivable — customers owe you</p>
              <p className="text-[32px] font-bold text-primary pl-2 mt-1">
                {formatPKR(totalReceivable)}
              </p>
              <p className="text-[12px] text-muted pl-2 mt-1">Customer balances are receivables.</p>
            </div>

            {loadingCustomers ? (
              <div className="bg-surface rounded-2xl p-4 text-sm text-muted">Loading...</div>
            ) : filteredCustomers.length === 0 ? (
              <C16_EmptyState
                title="No matching customers"
                description="All customer balances are settled or try another filter."
                icon="customer"
                actionLabel="Manage Customers"
                onAction={() => navigate('/customers')}
              />
            ) : (
              <div className="flex flex-col gap-3">
                {filteredCustomers.map((c) => (
                  <C09_RecordCard
                    key={c.id}
                    title={c.name}
                    subtitle={c.latest_bill_ref}
                    rightAmount={formatPKR(c.balance_receivable)}
                    status={c.computed_status}
                    icon="customer"
                    tint={
                      c.computed_status === 'paid'
                        ? 'success'
                        : c.computed_status === 'partial'
                          ? 'warning'
                          : 'danger'
                    }
                    onClick={() => navigate(`/customers/${c.id}`)}
                  />
                ))}
              </div>
            )}
          </>
        )}

        {/* SUPPLIERS PANEL */}
        {activeSegment === 'suppliers' && (
          <>
            <div className="flex items-center justify-between gap-2">
              <C05_FilterChip
                label={
                  SUPPLIER_FILTER_OPTIONS.find((o) => o.value === supplierFilter)?.label ??
                  'With payable due'
                }
                active={supplierFilter !== 'all_suppliers'}
                dotColor={supplierFilter === 'unpaid' ? 'danger' : 'primary'}
                onClick={() => setPickerType('supplier')}
              />
              <button
                type="button"
                onClick={() => navigate('/suppliers')}
                className="min-h-[44px] px-2 text-[12px] font-semibold text-primary whitespace-nowrap"
              >
                All suppliers →
              </button>
            </div>

            <div className="bg-surface rounded-2xl p-4 shadow-card relative overflow-hidden">
              <span className="absolute left-0 top-0 bottom-0 w-1 bg-danger rounded-l-full" />
              <p className="text-[12px] text-muted pl-2">Total payable — you owe suppliers</p>
              <p className="text-[32px] font-bold text-danger pl-2 mt-1">
                {formatPKR(totalPayable)}
              </p>
              <p className="text-[12px] text-muted pl-2 mt-1">Supplier balances are payables.</p>
            </div>

            {loadingSuppliers ? (
              <div className="bg-surface rounded-2xl p-4 text-sm text-muted">Loading...</div>
            ) : filteredSuppliers.length === 0 ? (
              <C16_EmptyState
                title="No matching suppliers"
                description="All supplier payables are settled or try another filter."
                icon="supplier"
                actionLabel="Manage Suppliers"
                onAction={() => navigate('/suppliers')}
              />
            ) : (
              <div className="flex flex-col gap-3">
                {filteredSuppliers.map((s) => (
                  <C09_RecordCard
                    key={s.id}
                    title={s.name}
                    subtitle={s.latest_bill_ref}
                    rightAmount={formatPKR(s.balance_payable)}
                    status={s.computed_status}
                    icon="supplier"
                    tint={
                      s.computed_status === 'paid'
                        ? 'success'
                        : s.computed_status === 'partial'
                          ? 'warning'
                          : 'danger'
                    }
                    onClick={() => navigate(`/suppliers/${s.id}`)}
                  />
                ))}
              </div>
            )}
          </>
        )}

        {/* SALES PANEL (PROVISIONAL — S34 spec pending) */}
        {activeSegment === 'sales' && (
          <>
            <div className="flex items-center justify-between gap-2">
              <C05_FilterChip
                label={periodLabel}
                icon="calendar"
                active={periodFilter !== 'all'}
                onClick={() => setPickerType('period')}
              />
              <span className="text-[11px] font-medium text-muted">
                {periodSales.length} {periodSales.length === 1 ? 'bill' : 'bills'}
              </span>
            </div>

            <C08_KpiCard
              label={`Total Sales (${periodLabel})`}
              value={formatPKR(totalSalesAmt)}
              accent="primary"
              icon="sales"
            />

            <div className="grid grid-cols-2 gap-3">
              <C08_KpiCard
                label="Total Received"
                value={formatPKR(totalReceivedAmt)}
                accent="primary"
                icon="cash"
              />
              <C08_KpiCard
                label="Outstanding"
                value={formatPKR(totalOutstandingAmt)}
                accent={totalOutstandingAmt > 0 ? 'warning' : 'primary'}
                icon="receivable"
              />
            </div>

            <C06_SectionHeader title="Sales bills" />

            {loadingSales ? (
              <div className="bg-surface rounded-2xl p-4 text-sm text-muted">Loading...</div>
            ) : periodSales.length === 0 ? (
              <C16_EmptyState
                title="No sales in this period"
                description="Try switching to All time or create a new sale."
                icon="sale"
                actionLabel="New Sale"
                onAction={() => navigate('/sales/new')}
              />
            ) : (
              <div className="flex flex-col gap-3">
                {periodSales.map((sale) => (
                  <C09_RecordCard
                    key={sale.id}
                    title={sale.customer_name}
                    subtitle={`${sale.bill_no} - ${formatDisplayDate(sale.bill_date)}`}
                    rightAmount={formatPKR(sale.total_amount)}
                    status={sale.computed_status}
                    icon="sale"
                    tint={
                      sale.computed_status === 'overdue' || sale.computed_status === 'unpaid'
                        ? 'danger'
                        : sale.computed_status === 'partial'
                          ? 'warning'
                          : 'success'
                    }
                    onClick={() => navigate(`/sales/${sale.id}`)}
                  />
                ))}
              </div>
            )}
          </>
        )}

        {/* PROFIT PANEL (PROVISIONAL — S35 spec pending) */}
        {activeSegment === 'profit' && (
          <>
            <div className="flex items-center justify-between gap-2">
              <C05_FilterChip
                label={periodLabel}
                icon="calendar"
                active={periodFilter !== 'all'}
                onClick={() => setPickerType('period')}
              />
            </div>

            {loadingSales || loadingPurchases || loadingExpenses ? (
              <div className="bg-surface rounded-2xl p-4 text-sm text-muted">Calculating...</div>
            ) : (
              <>
                <C08_KpiCard
                  label={`Net Profit (${periodLabel})`}
                  value={formatPKR(netProfit)}
                  accent={netProfit >= 0 ? 'primary' : 'danger'}
                  icon="profit"
                />

                <C06_SectionHeader title="Breakdown" />

                <C14_SummaryCard
                  rows={[
                    { label: 'Total Sales', value: formatPKR(totalSalesAmt), tone: 'primary' },
                    { label: 'Less: Purchases', value: formatPKR(totalPurchasesAmt), tone: 'warning' },
                    { label: 'Less: Expenses', value: formatPKR(totalExpensesAmt), tone: 'danger' },
                    {
                      label: 'Net Profit',
                      value: formatPKR(netProfit),
                      tone: netProfit >= 0 ? 'primary' : 'danger',
                    },
                  ]}
                />
              </>
            )}
          </>
        )}
      </div>

      <C02_BottomNav active="ledger" />

      <C13_PickerModal
        open={pickerType === 'customer'}
        title="Filter Customers"
        options={CUSTOMER_FILTER_OPTIONS}
        selectedValue={customerFilter}
        onSelect={(o) => setCustomerFilter(o.value as CustomerFilter)}
        onClose={() => setPickerType(null)}
      />
      <C13_PickerModal
        open={pickerType === 'supplier'}
        title="Filter Suppliers"
        options={SUPPLIER_FILTER_OPTIONS}
        selectedValue={supplierFilter}
        onSelect={(o) => setSupplierFilter(o.value as SupplierFilter)}
        onClose={() => setPickerType(null)}
      />
      <C13_PickerModal
        open={pickerType === 'period'}
        title="Filter by Period"
        options={PERIOD_OPTIONS}
        selectedValue={periodFilter}
        onSelect={(o) => setPeriodFilter(o.value as PeriodFilter)}
        onClose={() => setPickerType(null)}
      />
    </C01_MobileShell>
  );
}
