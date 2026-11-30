import { useMemo, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { C01_MobileShell } from '../components/C01_MobileShell';
import { C02_BottomNav } from '../components/C02_BottomNav';
import { C03_Header } from '../components/C03_Header';
import { C08_KpiCard } from '../components/C08_KpiCard';
import { C11_Button } from '../components/C11_Button';
import { ReportsBarChart, type ChartBar } from '../components/ReportsBarChart';
import { useAsyncData } from '../hooks/useAsyncData';
import { addDaysISODate, formatPKR, getTodayISODate } from '../lib/formatters';
import { buildPeriodSummary } from '../lib/periodSummary';
import { generateSalesReportPdf, shareOrDownloadPdf } from '../lib/pdfGenerator';
import { useUIStore } from '../store/uiStore';

type ReportPeriod = 'month' | 'week' | 'year' | 'customer';

const PERIOD_PILLS: { label: string; value: ReportPeriod }[] = [
  { label: 'Month', value: 'month' },
  { label: 'Week', value: 'week' },
  { label: 'Year', value: 'year' },
  { label: 'Customer', value: 'customer' },
];

function toLocalISO(d: Date): string {
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}

export function getPeriodBounds(
  period: ReportPeriod,
  offset: number
): { startDate: string; endDate: string; label: string } {
  const today = new Date();
  if (period === 'week') {
    const endIso = addDaysISODate(getTodayISODate(), offset * 7);
    const startIso = addDaysISODate(endIso, -6);
    const s = new Date(`${startIso}T00:00:00`);
    const e = new Date(`${endIso}T00:00:00`);
    const label = `${s.getDate()} ${s.toLocaleString('en-PK', { month: 'short' })}–${e.getDate()} ${e.toLocaleString('en-PK', { month: 'short' })} ${e.getFullYear()}`;
    return { startDate: startIso, endDate: endIso, label };
  }
  if (period === 'month') {
    const target = new Date(today.getFullYear(), today.getMonth() + offset, 1);
    const end = new Date(target.getFullYear(), target.getMonth() + 1, 0);
    const label = target.toLocaleString('en-PK', { month: 'short', year: 'numeric' });
    return { startDate: toLocalISO(target), endDate: toLocalISO(end), label };
  }
  if (period === 'year') {
    const year = today.getFullYear() + offset;
    return { startDate: `${year}-01-01`, endDate: `${year}-12-31`, label: String(year) };
  }
  return { startDate: '2000-01-01', endDate: '2099-12-31', label: 'All time (Top 5)' };
}

export function S36_ReportsScreen() {
  const navigate = useNavigate();
  const showToast = useUIStore((s) => s.showToast);
  const chartWrapRef = useRef<HTMLDivElement | null>(null);
  const [period, setPeriod] = useState<ReportPeriod>('month');
  const [offset, setOffset] = useState(0);
  const [pdfBusy, setPdfBusy] = useState(false);

  const bounds = useMemo(() => getPeriodBounds(period, offset), [period, offset]);

  const { data: summary } = useAsyncData(
    () => buildPeriodSummary({ ...bounds, period }),
    [bounds.startDate, bounds.endDate, bounds.label, period]
  );

  const totalSale = summary?.totalSale ?? 0;
  const totalExpense = summary?.totalExpense ?? 0;

  const chartBars = useMemo<ChartBar[]>(() => {
    const buckets = summary?.chartBuckets ?? [];
    return buckets.map((b, idx) => ({
      key: b.key,
      label: b.label,
      fullLabel: b.fullLabel,
      amount: b.saleAmount,
      highlight: period === 'customer' ? idx === 0 : Boolean(b.isToday),
    }));
  }, [summary, period]);

  const handleSelectPeriod = (next: ReportPeriod) => {
    setPeriod(next);
    setOffset(0);
  };

  const handleExportPdf = async (preferShare: boolean) => {
    setPdfBusy(true);
    try {
      const latest = summary ?? (await buildPeriodSummary({ ...bounds, period }));
      const res = await generateSalesReportPdf(latest);
      const outcome = await shareOrDownloadPdf(res, preferShare);
      showToast(outcome === 'shared' ? 'Report shared.' : `Downloaded ${res.filename}`);
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Report PDF failed.');
    } finally {
      setPdfBusy(false);
    }
  };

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
                onClick={() => handleSelectPeriod(p.value)}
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

        {/* Period navigation */}
        <div className="flex items-center justify-between bg-surface rounded-xl px-3 py-1.5 shadow-card">
          <button
            type="button"
            disabled={period === 'customer'}
            onClick={() => setOffset((o) => o - 1)}
            aria-label="Previous period"
            className="min-w-[40px] min-h-[36px] rounded-lg text-[16px] font-bold text-primary disabled:opacity-30"
          >
            ‹
          </button>
          <span className="text-[13px] font-semibold text-ink">{bounds.label}</span>
          <button
            type="button"
            disabled={period === 'customer' || offset >= 0}
            onClick={() => setOffset((o) => Math.min(0, o + 1))}
            aria-label="Next period"
            className="min-w-[40px] min-h-[36px] rounded-lg text-[16px] font-bold text-primary disabled:opacity-30"
          >
            ›
          </button>
        </div>

        {/* Chart card */}
        <div ref={chartWrapRef} className="bg-surface rounded-2xl p-4 shadow-card">
          <div className="flex items-center justify-between mb-2">
            <span className="text-[14px] font-semibold text-ink">
              {period === 'customer' ? 'Top 5 customers' : 'Sales overview'}
            </span>
            <span className="text-[12px] text-muted">PKR</span>
          </div>
          <ReportsBarChart bars={chartBars} />
        </div>

        {/* KPI cards */}
        <C08_KpiCard label="Total sale" value={formatPKR(totalSale)} accent="primary" icon="sales" />
        <C08_KpiCard label="Total expense" value={formatPKR(totalExpense)} accent="warning" icon="expense" />

        {/* Action row */}
        <div className="grid grid-cols-2 gap-3">
          <C11_Button variant="primary" disabled={pdfBusy} onClick={() => handleExportPdf(false)} className="min-h-[48px]">
            {pdfBusy ? 'Generating...' : 'Download PDF'}
          </C11_Button>
          <C11_Button variant="soft" disabled={pdfBusy} onClick={() => handleExportPdf(true)} className="min-h-[48px]">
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
      </div>

      <C02_BottomNav active="reports" />
    </C01_MobileShell>
  );
}
