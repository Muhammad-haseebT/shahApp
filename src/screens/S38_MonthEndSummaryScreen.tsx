import { useMemo, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { C01_MobileShell } from '../components/C01_MobileShell';
import { C03_Header } from '../components/C03_Header';
import { C08_KpiCard } from '../components/C08_KpiCard';
import { C11_Button } from '../components/C11_Button';
import { useAsyncData } from '../hooks/useAsyncData';
import { formatPKR } from '../lib/formatters';
import { expenseRepo, purchaseRepo, saleRepo } from '../repositories';

// OPEN_QUESTIONS: S38 breakdown uses no comma grouping in the design mockup.
// We use the app's standard formatPKR (comma-grouped) and note the discrepancy.

type MonthKey = 'Sep 2026' | 'Oct 2026' | 'Nov 2026';
const MONTHS: MonthKey[] = ['Sep 2026', 'Oct 2026', 'Nov 2026'];

function monthPrefix(label: MonthKey): string {
  const [mon, yr] = label.split(' ');
  const monthIdx = ['Jan','Feb','Mar','Apr','May','Jun','Jul','Aug','Sep','Oct','Nov','Dec'].indexOf(mon);
  if (monthIdx < 0) return '';
  return `${yr}-${String(monthIdx + 1).padStart(2, '0')}`;
}

export function S38_MonthEndSummaryScreen() {
  const navigate = useNavigate();
  // Default to the last chip (most recent)
  const [activeMonth, setActiveMonth] = useState<MonthKey>('Nov 2026');

  const { data: allSales } = useAsyncData(() => saleRepo.getAll(), []);
  const { data: allPurchases } = useAsyncData(() => purchaseRepo.getAll(), []);
  const { data: allExpenses } = useAsyncData(() => expenseRepo.getAll(), []);

  const prefix = monthPrefix(activeMonth);

  const totalSale = useMemo(
    () => (allSales ?? []).filter((s) => s.bill_date.startsWith(prefix)).reduce((sum, s) => sum + s.total_amount, 0),
    [allSales, prefix]
  );
  const totalPurchase = useMemo(
    () => (allPurchases ?? []).filter((p) => p.bill_date.startsWith(prefix)).reduce((sum, p) => sum + p.total_amount, 0),
    [allPurchases, prefix]
  );
  const totalExpense = useMemo(
    () => (allExpenses ?? []).filter((e) => e.expense_date.startsWith(prefix)).reduce((sum, e) => sum + e.amount, 0),
    [allExpenses, prefix]
  );
  const netProfit = totalSale - totalPurchase - totalExpense;

  const maxBar = Math.max(totalSale, 1);

  return (
    <C01_MobileShell>
      <C03_Header title="Month-End Summary" backTo="/reports" />

      <div className="flex-1 px-4 pb-8 flex flex-col gap-5">
        {/* Month chips — switch in place */}
        <div className="flex gap-2 overflow-x-auto pb-1" role="tablist" aria-label="Month">
          {MONTHS.map((m) => {
            const isActive = m === activeMonth;
            return (
              <button
                key={m}
                type="button"
                role="tab"
                aria-selected={isActive}
                onClick={() => setActiveMonth(m)}
                className={`shrink-0 min-h-[44px] flex items-center gap-1.5 px-4 rounded-full border text-[12px] font-semibold transition-colors whitespace-nowrap ${
                  isActive
                    ? 'border-primary bg-soft text-primary'
                    : 'border-border-subtle bg-surface text-muted'
                }`}
              >
                <span className={`w-2 h-2 rounded-full ${isActive ? 'bg-primary' : 'bg-muted'}`} />
                {m}
              </button>
            );
          })}
        </div>

        {/* 2×2 KPI cards */}
        <div className="grid grid-cols-2 gap-3">
          <C08_KpiCard label="Total Sale" value={formatPKR(totalSale)} accent="primary" icon="sales" />
          <C08_KpiCard label="Total Purchase" value={formatPKR(totalPurchase)} accent="primary" icon="purchase" />
          <C08_KpiCard label="Total Expense" value={formatPKR(totalExpense)} accent="warning" icon="expense" />
          <C08_KpiCard label="Net Profit" value={formatPKR(netProfit)} accent={netProfit >= 0 ? 'primary' : 'danger'} icon="profit" />
        </div>

        {/* Breakdown card */}
        <div className="bg-surface rounded-2xl p-4 shadow-card">
          <p className="text-[14px] font-semibold text-ink mb-4">Breakdown</p>
          {[
            { label: 'Sale', amount: totalSale, color: 'bg-primary' },
            { label: 'Purchase', amount: totalPurchase, color: 'bg-info' },
            { label: 'Expense', amount: totalExpense, color: 'bg-warning' },
          ].map((row) => (
            <div key={row.label} className="flex items-center gap-3 mb-3">
              <span className="w-16 text-[12px] font-medium text-muted shrink-0">{row.label}</span>
              <div className="flex-1 h-2 bg-soft rounded-full overflow-hidden">
                <div
                  className={`h-full rounded-full ${row.color}`}
                  style={{ width: `${Math.round((row.amount / maxBar) * 100)}%` }}
                />
              </div>
              {/* spec shows no comma grouping in breakdown; we use formatPKR — logged in OPEN_QUESTIONS */}
              <span className="text-[12px] font-semibold text-ink shrink-0 w-24 text-right">
                {formatPKR(row.amount)}
              </span>
            </div>
          ))}
        </div>

        {/* Banner */}
        <div className="bg-soft rounded-2xl p-4">
          <p className="text-[13px] font-semibold text-primary">App net-profit summary</p>
          <p className="text-[12px] text-muted mt-1">Net profit = Sale − Purchase − Expense</p>
        </div>

        {/* Back button */}
        <div className="mt-auto">
          <C11_Button variant="primary" onClick={() => navigate('/reports')}>
            Back to reports
          </C11_Button>
        </div>
      </div>
    </C01_MobileShell>
  );
}
