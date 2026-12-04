import { getTodayISODate } from '../lib/formatters';
import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { C01_MobileShell } from '../components/C01_MobileShell';
import { C03_Header } from '../components/C03_Header';
import { C08_KpiCard } from '../components/C08_KpiCard';
import { C11_Button } from '../components/C11_Button';
import { useAsyncData } from '../hooks/useAsyncData';
import { formatPKR } from '../lib/formatters';
import { buildPeriodSummary } from '../lib/periodSummary';
import { generateMonthEndPdf, shareOrDownloadPdf } from '../lib/pdfGenerator';
import { useUIStore } from '../store/uiStore';

// OPEN_QUESTIONS: S38 breakdown uses no comma grouping in the design mockup.
// We use the app's standard formatPKR (comma-grouped) and note the discrepancy.

type MonthKey = 'Sep 2026' | 'Oct 2026' | 'Nov 2026';
const MONTH_NAMES = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

export function buildMonthRangeLabels(earliestYM: string | null, currentYM: string): string[] {
  const startYM = earliestYM && earliestYM <= currentYM ? earliestYM : currentYM;
  const [sy, sm] = startYM.split('-').map(Number);
  const [cy, cm] = currentYM.split('-').map(Number);
  const out: string[] = [];
  let y = cy;
  let m = cm;
  while (y > sy || (y === sy && m >= sm)) {
    out.push(`${MONTH_NAMES[m - 1]} ${y}`);
    m -= 1;
    if (m === 0) {
      m = 12;
      y -= 1;
    }
    if (out.length > 120) break;
  }
  return out;
}

const MONTHS: MonthKey[] = buildMonthRangeLabels('2026-09', getTodayISODate().slice(0, 7)) as MonthKey[];

function monthRange(label: MonthKey): { startDate: string; endDate: string } {
  const [mon, yr] = label.split(' ');
  const monthIdx = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'].indexOf(mon);
  if (monthIdx < 0) return { startDate: '2026-11-01', endDate: '2026-11-30' };
  const yearNum = Number(yr);
  const lastDay = new Date(yearNum, monthIdx + 1, 0).getDate();
  const ym = `${yr}-${String(monthIdx + 1).padStart(2, '0')}`;
  return { startDate: `${ym}-01`, endDate: `${ym}-${String(lastDay).padStart(2, '0')}` };
}

export function S38_MonthEndSummaryScreen() {
  const navigate = useNavigate();
  const showToast = useUIStore((s) => s.showToast);
  const [pdfBusy, setPdfBusy] = useState(false);
  const [activeMonth, setActiveMonth] = useState<string>(() => {
    const [y, m] = getTodayISODate().slice(0, 7).split('-').map(Number);
    return `${MONTH_NAMES[m - 1]} ${y}`;
  });
  const activeYM = (() => {
    const [mon, yr] = activeMonth.split(' ');
    const idx = MONTH_NAMES.indexOf(mon);
    if (idx < 0) return getTodayISODate().slice(0, 7);
    return `${yr}-${String(idx + 1).padStart(2, '0')}`;
  })();

  const bounds = monthRange(activeMonth as MonthKey);
  const { data: summary } = useAsyncData(
    () => buildPeriodSummary({ ...bounds, label: activeMonth, period: 'month' }),
    [bounds.startDate, bounds.endDate, activeMonth]
  );

  const totalSale = summary?.totalSale ?? 0;
  const totalPurchase = summary?.totalPurchase ?? 0;
  const totalExpense = summary?.totalExpense ?? 0;
  const netProfit = summary?.netProfit ?? 0;

  const maxBar = Math.max(totalSale, 1);

  return (
    <C01_MobileShell>
      <C03_Header title="Month-End Summary" backTo="/reports" />

      <div className="flex-1 px-4 pb-8 flex flex-col gap-5">
        {/* Calendar Month & Year Picker */}
        <label className="flex items-center justify-between gap-3 bg-surface rounded-2xl px-4 py-2.5 shadow-card border border-border-subtle">
          <span className="text-[13px] font-semibold text-ink">Select month & year</span>
          <input
            type="month"
            value={activeYM}
            max={getTodayISODate().slice(0, 7)}
            onChange={(e) => {
              const val = e.target.value;
              if (!val) return;
              const [y, m] = val.split('-').map(Number);
              if (y && m) setActiveMonth(`${MONTH_NAMES[m - 1]} ${y}`);
            }}
            className="text-[13px] font-semibold text-primary bg-transparent outline-none"
          />
        </label>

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

        {/* Action & Back buttons */}
        <div className="mt-auto flex flex-col gap-3">
          <div className="grid grid-cols-2 gap-3">
            <C11_Button
              variant="primary"
              disabled={pdfBusy}
              onClick={async () => {
                setPdfBusy(true);
                try {
                  const latest =
                    summary ??
                    (await buildPeriodSummary({ ...bounds, label: activeMonth, period: 'month' }));
                  const res = await generateMonthEndPdf(latest);
                  const outcome = await shareOrDownloadPdf(res, false);
                  showToast(outcome === 'shared' ? 'Summary shared.' : `Downloaded ${res.filename}`);
                } catch (err) {
                  showToast(err instanceof Error ? err.message : 'PDF failed.');
                } finally {
                  setPdfBusy(false);
                }
              }}
            >
              {pdfBusy ? 'Generating...' : 'Download PDF'}
            </C11_Button>
            <C11_Button
              variant="soft"
              disabled={pdfBusy}
              onClick={async () => {
                setPdfBusy(true);
                try {
                  const latest =
                    summary ??
                    (await buildPeriodSummary({ ...bounds, label: activeMonth, period: 'month' }));
                  const res = await generateMonthEndPdf(latest);
                  const outcome = await shareOrDownloadPdf(res, true);
                  showToast(outcome === 'shared' ? 'Summary shared.' : `Downloaded ${res.filename}`);
                } catch (err) {
                  showToast(err instanceof Error ? err.message : 'Share failed.');
                } finally {
                  setPdfBusy(false);
                }
              }}
            >
              Share
            </C11_Button>
          </div>
          <C11_Button variant="soft" onClick={() => navigate('/reports')}>
            Back to reports
          </C11_Button>
        </div>
      </div>
    </C01_MobileShell>
  );
}
