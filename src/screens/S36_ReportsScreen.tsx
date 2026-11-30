import { useMemo, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { C01_MobileShell } from '../components/C01_MobileShell';
import { C02_BottomNav } from '../components/C02_BottomNav';
import { C03_Header } from '../components/C03_Header';
import { C08_KpiCard } from '../components/C08_KpiCard';
import { C11_Button } from '../components/C11_Button';
import { useAsyncData } from '../hooks/useAsyncData';
import { addDaysISODate, formatPKR, getTodayISODate } from '../lib/formatters';
import { expenseRepo, saleRepo } from '../repositories';

type ReportPeriod = 'month' | 'week' | 'year' | 'customer';

const PERIOD_PILLS: { label: string; value: ReportPeriod }[] = [
  { label: 'Month', value: 'month' },
  { label: 'Week', value: 'week' },
  { label: 'Year', value: 'year' },
  { label: 'Customer', value: 'customer' },
];

function matchesPeriod(isoDate: string, period: ReportPeriod): boolean {
  const today = getTodayISODate();
  if (period === 'week') return isoDate >= addDaysISODate(today, -6);
  if (period === 'month') return isoDate.startsWith(today.slice(0, 7));
  if (period === 'year') return isoDate.startsWith(today.slice(0, 4));
  return true; // 'customer' — show all; filtering by customer [NA in spec]
}

function getPeriodLabel(period: ReportPeriod): string {
  const today = new Date();
  if (period === 'month') {
    return `1–${today.getDate()} ${today.toLocaleString('en-PK', { month: 'short' })} ${today.getFullYear()}`;
  }
  if (period === 'week') {
    const start = new Date(today);
    start.setDate(today.getDate() - 6);
    return `${start.getDate()} ${start.toLocaleString('en-PK', { month: 'short' })}–${today.getDate()} ${today.toLocaleString('en-PK', { month: 'short' })} ${today.getFullYear()}`;
  }
  if (period === 'year') {
    return `Jan–${today.toLocaleString('en-PK', { month: 'short' })} ${today.getFullYear()}`;
  }
  return 'All time';
}

/** Returns daily sales totals for Mon-Sun (last 7 days) for the bar chart */
function useDailySales(allSales: { bill_date: string; total_amount: number }[] | null) {
  return useMemo(() => {
    const today = new Date();
    const days: { label: string; amount: number }[] = [];
    for (let i = 6; i >= 0; i--) {
      const d = new Date(today);
      d.setDate(today.getDate() - i);
      const iso = d.toISOString().slice(0, 10);
      const label = d.toLocaleString('en-PK', { weekday: 'short' }).slice(0, 3);
      const amount = (allSales ?? [])
        .filter((s) => s.bill_date === iso)
        .reduce((sum, s) => sum + s.total_amount, 0);
      days.push({ label, amount });
    }
    return days;
  }, [allSales]);
}

export function S36_ReportsScreen() {
  const navigate = useNavigate();
  const [period, setPeriod] = useState<ReportPeriod>('month');

  const { data: allSales } = useAsyncData(() => saleRepo.getAll(), []);
  const { data: allExpenses } = useAsyncData(() => expenseRepo.getAll(), []);

  const periodSales = useMemo(
    () => (allSales ?? []).filter((s) => matchesPeriod(s.bill_date, period)),
    [allSales, period]
  );
  const periodExpenses = useMemo(
    () => (allExpenses ?? []).filter((e) => matchesPeriod(e.expense_date, period)),
    [allExpenses, period]
  );

  const totalSale = periodSales.reduce((sum, s) => sum + s.total_amount, 0);
  const totalExpense = periodExpenses.reduce((sum, e) => sum + e.amount, 0);
  const periodLabel = getPeriodLabel(period);

  const dailySales = useDailySales(allSales);
  const maxDayAmt = Math.max(...dailySales.map((d) => d.amount), 1);

  const handleDownload = () => navigate('/reports/ready');
  const handleShare = () => navigate('/reports/ready');

  return (
    <C01_MobileShell>
      <C03_Header title="Reports" variant="list" />

      <div className="flex-1 px-4 pb-24 flex flex-col gap-4">
        {/* Period pills — switch in place */}
        <div className="flex gap-2 overflow-x-auto pb-1" role="tablist" aria-label="Report period">
          {PERIOD_PILLS.map((p) => {
            const isActive = period === p.value;
            return (
              <button
                key={p.value}
                type="button"
                role="tab"
                aria-selected={isActive}
                onClick={() => setPeriod(p.value)}
                className={`shrink-0 min-h-[44px] px-4 rounded-full text-[14px] font-semibold border transition-colors whitespace-nowrap ${
                  isActive
                    ? 'border-primary text-primary bg-soft'
                    : 'border-border-subtle text-muted bg-surface'
                }`}
              >
                {p.label}
              </button>
            );
          })}
        </div>

        {/* Chart card */}
        <div className="bg-surface rounded-2xl p-4 shadow-card">
          <div className="flex items-center justify-between mb-3">
            <span className="text-[14px] font-semibold text-ink">Sales overview</span>
            <span className="text-[12px] text-muted">PKR</span>
          </div>
          <div className="flex items-end gap-1.5 h-20">
            {dailySales.map((d, i) => {
              const heightPct = maxDayAmt > 0 ? (d.amount / maxDayAmt) * 100 : 4;
              const isToday = i === dailySales.length - 1;
              return (
                <div key={i} className="flex-1 flex flex-col items-center gap-1">
                  <div
                    className={`w-full rounded-t-sm transition-all ${isToday ? 'bg-primary' : 'bg-mint'}`}
                    style={{ height: `${Math.max(4, heightPct)}%` }}
                    aria-label={`${d.label}: ${formatPKR(d.amount)}`}
                  />
                  <span className={`text-[10px] font-medium ${isToday ? 'text-primary' : 'text-muted'}`}>
                    {d.label}
                  </span>
                </div>
              );
            })}
          </div>
        </div>

        {/* KPI cards */}
        <C08_KpiCard label="Total sale" value={formatPKR(totalSale)} accent="primary" icon="sales" />
        <C08_KpiCard label="Total expense" value={formatPKR(totalExpense)} accent="warning" icon="expense" />

        {/* Action row */}
        <div className="grid grid-cols-2 gap-3">
          <C11_Button variant="primary" onClick={handleDownload} className="min-h-[48px]">
            Download PDF
          </C11_Button>
          <C11_Button variant="soft" onClick={handleShare} className="min-h-[48px]">
            Share
          </C11_Button>
        </div>

        {/* Month-end link */}
        <button
          type="button"
          onClick={() => navigate('/reports/month-end')}
          className="text-center text-[12px] font-semibold text-primary min-h-[44px] flex items-center justify-center"
        >
          View month-end summary →
        </button>

        {/* Period label */}
        <p className="text-center text-[12px] text-muted">Report period: {periodLabel}</p>
      </div>

      <C02_BottomNav active="reports" />
    </C01_MobileShell>
  );
}
