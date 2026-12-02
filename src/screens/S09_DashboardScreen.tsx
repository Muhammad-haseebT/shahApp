import { useState, type FormEvent } from 'react';
import { useNavigate } from 'react-router-dom';
import { C01_MobileShell } from '../components/C01_MobileShell';
import { C02_BottomNav } from '../components/C02_BottomNav';
import { C06_SectionHeader } from '../components/C06_SectionHeader';
import { C08_KpiCard } from '../components/C08_KpiCard';
import { C09_RecordCard } from '../components/C09_RecordCard';
import { C10_FormField } from '../components/C10_FormField';
import { C11_Button } from '../components/C11_Button';
import { Icon } from '../components/Icon';
import { SyncStatusBadge } from '../components/SyncStatusBadge';
import { useAsyncData } from '../hooks/useAsyncData';
import { useCurrentUser } from '../hooks/useCurrentUser';
import { formatHeaderDatePill, formatPKR, getGreeting, getTodayISODate, toIntegerPKR } from '../lib/formatters';
import { formatPerEggRate, getUnitPackSize } from '../lib/eggUnits';
import { dailyRateRepo, dashboardRepo } from '../repositories';
import { useUIStore } from '../store/uiStore';

export function S09_DashboardScreen() {
  const navigate = useNavigate();
  const user = useCurrentUser();
  const showToast = useUIStore((s) => s.showToast);
  const { data, loading } = useAsyncData(() => dashboardRepo.getSummary(), []);
  const today = getTodayISODate();
  const { data: todayRate, reload: reloadRate } = useAsyncData(
    () => dailyRateRepo.getForDate(today),
    []
  );
  const [showRateModal, setShowRateModal] = useState(false);
  const [draftRate, setDraftRate] = useState({
    sale_rate_crate: '0',
    sale_rate_tray: '0',
    sale_rate_piece: '0',
    purchase_rate_crate: '0',
    purchase_rate_tray: '0',
    purchase_rate_piece: '0',
  });
  const [perEggSide, setPerEggSide] = useState<'sale' | 'purchase'>('sale');
  const [perEggInput, setPerEggInput] = useState('');

  const openRateModal = () => {
    setDraftRate({
      sale_rate_crate: String(todayRate?.sale_rate_crate ?? 0),
      sale_rate_tray: String(todayRate?.sale_rate_tray ?? 0),
      sale_rate_piece: String(todayRate?.sale_rate_piece ?? 0),
      purchase_rate_crate: String(todayRate?.purchase_rate_crate ?? 0),
      purchase_rate_tray: String(todayRate?.purchase_rate_tray ?? 0),
      purchase_rate_piece: String(todayRate?.purchase_rate_piece ?? 0),
    });
    setPerEggInput('');
    setShowRateModal(true);
  };

  const applyPerEggRate = () => {
    const val = Number.parseFloat(perEggInput);
    if (!Number.isFinite(val) || val < 0) return;
    const crateRate = Math.round(val * getUnitPackSize('crate'));
    const trayRate = Math.round(val * getUnitPackSize('tray'));
    const pcRate = Math.round(val * getUnitPackSize('pc'));
    if (perEggSide === 'sale') {
      setDraftRate((p) => ({
        ...p,
        sale_rate_crate: String(crateRate),
        sale_rate_tray: String(trayRate),
        sale_rate_piece: String(pcRate),
      }));
    } else {
      setDraftRate((p) => ({
        ...p,
        purchase_rate_crate: String(crateRate),
        purchase_rate_tray: String(trayRate),
        purchase_rate_piece: String(pcRate),
      }));
    }
  };

  const handleSaveRate = async (e: FormEvent) => {
    e.preventDefault();
    await dailyRateRepo.setForDate(
      {
        rate_date: today,
        sale_rate_crate: toIntegerPKR(draftRate.sale_rate_crate),
        sale_rate_tray: toIntegerPKR(draftRate.sale_rate_tray),
        sale_rate_piece: toIntegerPKR(draftRate.sale_rate_piece),
        purchase_rate_crate: toIntegerPKR(draftRate.purchase_rate_crate),
        purchase_rate_tray: toIntegerPKR(draftRate.purchase_rate_tray),
        purchase_rate_piece: toIntegerPKR(draftRate.purchase_rate_piece),
      },
      user
    );
    await reloadRate();
    showToast('Today\'s rate saved.');
    setShowRateModal(false);
  };

  return (
    <C01_MobileShell>
      <div className="flex-1 px-4 pt-3 pb-24 flex flex-col gap-4">
        {/* Top Row: Date Pill + Settings Circle */}
        <div className="flex items-center justify-between">
          <div className="inline-flex items-center gap-2 px-3.5 h-8 rounded-full bg-surface border border-border-subtle">
            <Icon name="calendar" size={14} className="text-primary" />
            <span className="text-[12px] font-semibold text-ink">
              {formatHeaderDatePill()}
            </span>
          </div>

          <div className="flex items-center gap-1.5">
            <SyncStatusBadge />
            <button
              type="button"
              onClick={() => navigate('/settings')}
              aria-label="Open Settings"
              className="min-w-[44px] min-h-[44px] w-11 h-11 rounded-full bg-soft flex items-center justify-center text-primary active:scale-95 transition-transform"
            >
              <Icon name="settings" size={18} className="text-primary" />
            </button>
          </div>
        </div>

        {/* Greeting Block */}
        <div>
          <p className="text-[14px] text-muted">{getGreeting()}</p>
          <h1 className="text-[28px] font-bold text-deep leading-tight mt-0.5">
            {user.business_name}
          </h1>
          <p className="text-[12px] text-muted mt-0.5">Here is your business today</p>
        </div>

        {/* 2x2 KPI Grid */}
        <div className="grid grid-cols-2 gap-3">
          <C08_KpiCard
            label="Today's Sale"
            value={loading || !data ? 'PKR 0' : formatPKR(data.today_sale_amount)}
            accent="primary"
            icon="sales"
            onClick={() => navigate('/sales')}
          />
          <C08_KpiCard
            label="Today's Purchase"
            value={loading || !data ? 'PKR 0' : formatPKR(data.today_purchase_amount)}
            accent="primary"
            icon="purchase"
            onClick={() => navigate('/purchases')}
          />
          <C08_KpiCard
            label="Today's Expense"
            value={loading || !data ? 'PKR 0' : formatPKR(data.today_expense_amount)}
            accent="warning"
            icon="expense"
            onClick={() => navigate('/expenses')}
          />
          <C08_KpiCard
            label="Total Receivable"
            value={loading || !data ? 'PKR 0' : formatPKR(data.total_receivable)}
            subtitle={
              data && data.total_customer_advance > 0
                ? `Advances held: ${formatPKR(data.total_customer_advance)}`
                : 'Positive balances'
            }
            accent="primary"
            icon="receivable"
            onClick={() => navigate('/ledger')}
          />
        </div>

        {/* Full-width Total Payable */}
        <C08_KpiCard
          label="Total Payable"
          value={loading || !data ? 'PKR 0' : formatPKR(data.total_payable)}
          subtitle={
            data && data.total_supplier_advance > 0
              ? `Supplier advances: ${formatPKR(data.total_supplier_advance)}`
              : 'Positive balances'
          }
          accent="danger"
          icon="payable"
          progressRatio={data?.payable_ratio ?? 0}
          onClick={() => navigate('/ledger?tab=suppliers')}
        />

        {/* Today's rate (Phase 4.1) */}
        <C08_KpiCard
          label="Today's rate"
          value={
            todayRate
              ? `${todayRate.sale_rate_tray} / ${todayRate.sale_rate_piece}`
              : 'Set rate'
          }
          subtitle={
            todayRate
              ? `Tray / piece • Buy ${todayRate.purchase_rate_tray} / ${todayRate.purchase_rate_piece}`
              : 'Sale tray / piece — tap to update'
          }
          accent="warning"
          icon="item"
          onClick={openRateModal}
        />

        {/* Quick Actions */}
        <div className="flex flex-col gap-3 mt-1">
          <C06_SectionHeader title="Quick actions" />
          <div className="grid grid-cols-2 gap-2.5">
            <C11_Button size="md" onClick={() => navigate('/sales/new')}>
              New Sale
            </C11_Button>
            <C11_Button size="md" variant="soft" onClick={() => navigate('/purchases/new')}>
              Purchase
            </C11_Button>
            <C11_Button size="md" variant="soft" onClick={() => navigate('/expenses/new')}>
              Expense
            </C11_Button>
            <C11_Button size="md" variant="soft" onClick={() => navigate('/estimates/new')}>
              Estimate
            </C11_Button>
          </div>
        </div>

        {/* Recent Transactions */}
        <div className="flex flex-col gap-3 mt-1">
          <C06_SectionHeader title="Recent transactions" />
          {loading ? (
            <div className="bg-surface rounded-2xl p-4 text-sm text-muted">Loading...</div>
          ) : !data || data.recent_transactions.length === 0 ? (
            <div className="bg-surface rounded-2xl p-4 text-sm text-muted">
              No transactions yet.
            </div>
          ) : (
            <div className="flex flex-col gap-2.5">
              {data.recent_transactions.map((tx) => (
                <C09_RecordCard
                  key={tx.id}
                  title={tx.title}
                  subtitle={tx.datetime}
                  rightAmount={formatPKR(tx.amount)}
                  status={tx.status}
                  icon={tx.type === 'sale' ? 'sale' : tx.type === 'purchase' ? 'purchase' : 'expense'}
                  tint={
                    tx.status === 'overdue' || tx.status === 'unpaid'
                      ? 'danger'
                      : tx.status === 'partial'
                        ? 'warning'
                        : 'success'
                  }
                  onClick={() => navigate(tx.route)}
                />
              ))}
            </div>
          )}
        </div>
      </div>

      {/* Today's rate editor (Phase 4.1) */}
      {showRateModal && (
        <div
          className="fixed inset-0 z-50 bg-black/40 flex items-end sm:items-center justify-center p-4"
          role="dialog"
          aria-modal="true"
          aria-label="Today's rate"
        >
          <form
            onSubmit={handleSaveRate}
            className="bg-surface w-full max-w-[400px] rounded-2xl p-5 shadow-xl flex flex-col gap-3"
          >
            <h2 className="text-[18px] font-bold text-deep">Today's rate</h2>
            <p className="text-[12px] text-muted">
              {formatHeaderDatePill()} — used to prefill new sales and purchases. Always editable.
            </p>
            <div className="bg-soft/60 rounded-xl p-2.5 flex flex-col gap-2">
              <div className="flex items-center justify-between gap-2">
                <span className="text-[11px] font-semibold text-ink">Enter per-egg rate</span>
                <div className="flex gap-1">
                  <button
                    type="button"
                    onClick={() => setPerEggSide('sale')}
                    className={`px-2 py-0.5 rounded text-[11px] font-semibold ${perEggSide === 'sale' ? 'bg-primary text-white' : 'bg-surface text-muted'}`}
                  >
                    Sale
                  </button>
                  <button
                    type="button"
                    onClick={() => setPerEggSide('purchase')}
                    className={`px-2 py-0.5 rounded text-[11px] font-semibold ${perEggSide === 'purchase' ? 'bg-primary text-white' : 'bg-surface text-muted'}`}
                  >
                    Purchase
                  </button>
                </div>
              </div>
              <div className="flex items-center gap-2">
                <input
                  type="number"
                  step="0.1"
                  min={0}
                  placeholder="e.g. 28.5"
                  value={perEggInput}
                  onChange={(e) => setPerEggInput(e.target.value)}
                  className="flex-1 h-8 px-2.5 rounded-lg bg-surface border border-border-subtle text-[12px]"
                />
                <C11_Button type="button" size="md" variant="soft" onClick={applyPerEggRate}>
                  Apply
                </C11_Button>
              </div>
              {Number.parseFloat(perEggInput) > 0 && (
                <p className="text-[10px] text-muted">
                  Crate: PKR {Math.round(Number.parseFloat(perEggInput) * getUnitPackSize('crate'))} · Tray: PKR {Math.round(Number.parseFloat(perEggInput) * getUnitPackSize('tray'))} · Pc: PKR {Math.round(Number.parseFloat(perEggInput))}
                </p>
              )}
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div>
                <C10_FormField
                  label="Sale — crate (PKR)"
                  type="number"
                  min={0}
                  value={draftRate.sale_rate_crate}
                  onChange={(e) => setDraftRate((p) => ({ ...p, sale_rate_crate: e.target.value }))}
                />
                <p className="text-[10px] text-muted mt-0.5">about PKR {formatPerEggRate(toIntegerPKR(draftRate.sale_rate_crate), getUnitPackSize('crate'))} per egg</p>
              </div>
              <div>
                <C10_FormField
                  label="Purchase — crate (PKR)"
                  type="number"
                  min={0}
                  value={draftRate.purchase_rate_crate}
                  onChange={(e) => setDraftRate((p) => ({ ...p, purchase_rate_crate: e.target.value }))}
                />
                <p className="text-[10px] text-muted mt-0.5">about PKR {formatPerEggRate(toIntegerPKR(draftRate.purchase_rate_crate), getUnitPackSize('crate'))} per egg</p>
              </div>
              <div>
                <C10_FormField
                  label="Sale — tray (PKR)"
                  type="number"
                  min={0}
                  value={draftRate.sale_rate_tray}
                  onChange={(e) => setDraftRate((p) => ({ ...p, sale_rate_tray: e.target.value }))}
                />
                <p className="text-[10px] text-muted mt-0.5">about PKR {formatPerEggRate(toIntegerPKR(draftRate.sale_rate_tray), getUnitPackSize('tray'))} per egg</p>
              </div>
              <div>
                <C10_FormField
                  label="Purchase — tray (PKR)"
                  type="number"
                  min={0}
                  value={draftRate.purchase_rate_tray}
                  onChange={(e) =>
                    setDraftRate((p) => ({ ...p, purchase_rate_tray: e.target.value }))
                  }
                />
                <p className="text-[10px] text-muted mt-0.5">about PKR {formatPerEggRate(toIntegerPKR(draftRate.purchase_rate_tray), getUnitPackSize('tray'))} per egg</p>
              </div>
              <div>
                <C10_FormField
                  label="Sale — pc (PKR)"
                  type="number"
                  min={0}
                  value={draftRate.sale_rate_piece}
                  onChange={(e) => setDraftRate((p) => ({ ...p, sale_rate_piece: e.target.value }))}
                />
                <p className="text-[10px] text-muted mt-0.5">about PKR {formatPerEggRate(toIntegerPKR(draftRate.sale_rate_piece), 1)} per egg</p>
              </div>
              <div>
                <C10_FormField
                  label="Purchase — pc (PKR)"
                  type="number"
                  min={0}
                  value={draftRate.purchase_rate_piece}
                  onChange={(e) =>
                    setDraftRate((p) => ({ ...p, purchase_rate_piece: e.target.value }))
                  }
                />
                <p className="text-[10px] text-muted mt-0.5">about PKR {formatPerEggRate(toIntegerPKR(draftRate.purchase_rate_piece), 1)} per egg</p>
              </div>
            </div>
            <div className="grid grid-cols-2 gap-3 pt-2">
              <C11_Button type="button" variant="soft" size="md" onClick={() => setShowRateModal(false)}>
                Cancel
              </C11_Button>
              <C11_Button type="submit" size="md">
                Save
              </C11_Button>
            </div>
          </form>
        </div>
      )}

      <C02_BottomNav active="home" />
    </C01_MobileShell>
  );
}
