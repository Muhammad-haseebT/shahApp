import { useState, type FormEvent } from 'react';
import { useNavigate } from 'react-router-dom';
import { C01_MobileShell } from '../components/C01_MobileShell';
import { ScrollToTopButton } from '../components/ScrollToTopButton';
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
import { dailyRateRepo, dashboardRepo, productRepo } from '../repositories';
import type { DailyRateEntryInput } from '../repositories/interfaces';
import { useUIStore } from '../store/uiStore';

export function S09_DashboardScreen() {
  const navigate = useNavigate();
  const user = useCurrentUser();
  const showToast = useUIStore((s) => s.showToast);
  const [kpiPeriod, setKpiPeriod] = useState<'month' | 'today'>('month');
  const { data, loading } = useAsyncData(() => dashboardRepo.getSummary(kpiPeriod), [kpiPeriod]);
  const today = getTodayISODate();
  const { data: products } = useAsyncData(() => productRepo.getAllWithStock(), []);
  const activeProducts = (products ?? []).filter((p) => p.is_active !== false);
  const { data: todayRates, reload: reloadRate } = useAsyncData(
    () => dailyRateRepo.getRatesForDate(today),
    []
  );
  const [showRateModal, setShowRateModal] = useState(false);
  const [draftRates, setDraftRates] = useState<
    Record<string, { sale_crate: string; sale_tray: string; purchase_crate: string; purchase_tray: string }>
  >({});

  const findRate = (productId: string, unit: 'crate' | 'tray', kind: 'sale' | 'purchase') =>
    todayRates?.find((r) => r.product_id === productId && r.unit === unit && r.kind === kind)?.rate ?? 0;

  const openRateModal = () => {
    const next: Record<string, { sale_crate: string; sale_tray: string; purchase_crate: string; purchase_tray: string }> = {};
    for (const p of activeProducts) {
      next[p.id] = {
        sale_crate: String(findRate(p.id, 'crate', 'sale')),
        sale_tray: String(findRate(p.id, 'tray', 'sale')),
        purchase_crate: String(findRate(p.id, 'crate', 'purchase')),
        purchase_tray: String(findRate(p.id, 'tray', 'purchase')),
      };
    }
    setDraftRates(next);
    setShowRateModal(true);
  };

  const handleSaveRate = async (e: FormEvent) => {
    e.preventDefault();
    const entries: DailyRateEntryInput[] = [];
    for (const p of activeProducts) {
      const d = draftRates[p.id];
      if (!d) continue;
      entries.push(
        { product_id: p.id, unit: 'crate', kind: 'sale', rate: toIntegerPKR(d.sale_crate) },
        { product_id: p.id, unit: 'tray', kind: 'sale', rate: toIntegerPKR(d.sale_tray) },
        { product_id: p.id, unit: 'crate', kind: 'purchase', rate: toIntegerPKR(d.purchase_crate) },
        { product_id: p.id, unit: 'tray', kind: 'purchase', rate: toIntegerPKR(d.purchase_tray) }
      );
    }
    await dailyRateRepo.setRatesForDate(today, entries, user);
    await reloadRate();
    showToast("Today's rate saved.");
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
              onClick={() => navigate('/search')}
              aria-label="Search"
              className="min-w-[44px] min-h-[44px] w-11 h-11 rounded-full bg-soft flex items-center justify-center text-primary active:scale-95 transition-transform"
            >
              <Icon name="search" size={18} className="text-primary" />
            </button>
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
        <div className="flex items-center justify-end gap-1.5">
          {(['month', 'today'] as const).map((p) => (
            <button
              key={p}
              type="button"
              onClick={() => setKpiPeriod(p)}
              className={`px-3 py-1 rounded-full text-[12px] font-semibold transition-colors ${
                kpiPeriod === p ? 'bg-primary text-white' : 'bg-surface text-muted border border-border-subtle'
              }`}
            >
              {p === 'month' ? 'This Month' : 'Today'}
            </button>
          ))}
        </div>
        <div className="grid grid-cols-2 gap-3">
          <C08_KpiCard
            label={kpiPeriod === 'today' ? "Today's Sale" : "Month Sale"}
            value={loading || !data ? 'PKR 0' : formatPKR(data.today_sale_amount)}
            accent="primary"
            icon="sales"
            onClick={() => navigate('/sales')}
          />
          <C08_KpiCard
            label={kpiPeriod === 'today' ? "Today's Purchase" : "Month Purchase"}
            value={loading || !data ? 'PKR 0' : formatPKR(data.today_purchase_amount)}
            accent="primary"
            icon="purchase"
            onClick={() => navigate('/purchases')}
          />
          <C08_KpiCard
            label={kpiPeriod === 'today' ? "Today's Expense" : "Month Expense"}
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

        {/* Today's rate (Phase 3 per-product) */}
        <C08_KpiCard
          label="Today's rate"
          value={
            activeProducts[0] && todayRates?.length
              ? `${findRate(activeProducts[0].id, 'crate', 'sale')} / ${findRate(activeProducts[0].id, 'tray', 'sale')}`
              : 'Set rate'
          }
          subtitle={
            activeProducts[0] && todayRates?.length
              ? `${activeProducts[0].name} Crate / Tray • Buy ${findRate(activeProducts[0].id, 'crate', 'purchase')} / ${findRate(activeProducts[0].id, 'tray', 'purchase')}`
              : 'Crate / Tray — tap to update'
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

        {/* Browse */}
        <div className="flex flex-col gap-3 mt-1">
          <C06_SectionHeader title="Browse" />
          <div className="grid grid-cols-3 gap-2">
            {(
              [
                ['Sales', '/sales'],
                ['Purchases', '/purchases'],
                ['Estimates', '/estimates'],
                ['Customers', '/customers'],
                ['Suppliers', '/suppliers'],
                ['Expenses', '/expenses'],
              ] as const
            ).map(([label, route]) => (
              <button
                key={route}
                type="button"
                onClick={() => navigate(route)}
                className="min-h-[44px] px-2 rounded-xl bg-surface border border-border-subtle text-[13px] font-medium text-ink hover:bg-soft transition-colors"
              >
                {label}
              </button>
            ))}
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
            <div className="flex flex-col gap-4 max-h-[60vh] overflow-y-auto pr-1">
              {activeProducts.map((prod) => {
                const d = draftRates[prod.id] ?? {
                  sale_crate: '0',
                  sale_tray: '0',
                  purchase_crate: '0',
                  purchase_tray: '0',
                };
                const updateField = (
                  field: 'sale_crate' | 'sale_tray' | 'purchase_crate' | 'purchase_tray',
                  val: string
                ) => {
                  setDraftRates((prev) => ({
                    ...prev,
                    [prod.id]: { ...d, [field]: val },
                  }));
                };
                return (
                  <div key={prod.id} className="rounded-xl bg-soft/60 p-3 flex flex-col gap-2">
                    <p className="text-[13px] font-bold text-deep">{prod.name}</p>
                    <div className="grid grid-cols-2 gap-2.5">
                      <C10_FormField
                        label="Sale — crate (PKR)"
                        type="number"
                        min={0}
                        value={d.sale_crate}
                        onChange={(e) => updateField('sale_crate', e.target.value)}
                      />
                      <C10_FormField
                        label="Purchase — crate (PKR)"
                        type="number"
                        min={0}
                        value={d.purchase_crate}
                        onChange={(e) => updateField('purchase_crate', e.target.value)}
                      />
                      <C10_FormField
                        label="Sale — tray (PKR)"
                        type="number"
                        min={0}
                        value={d.sale_tray}
                        onChange={(e) => updateField('sale_tray', e.target.value)}
                      />
                      <C10_FormField
                        label="Purchase — tray (PKR)"
                        type="number"
                        min={0}
                        value={d.purchase_tray}
                        onChange={(e) => updateField('purchase_tray', e.target.value)}
                      />
                    </div>
                  </div>
                );
              })}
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
      <ScrollToTopButton />
    </C01_MobileShell>
  );
}
