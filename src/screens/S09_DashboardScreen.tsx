import { useNavigate } from 'react-router-dom';
import { C01_MobileShell } from '../components/C01_MobileShell';
import { C02_BottomNav } from '../components/C02_BottomNav';
import { C06_SectionHeader } from '../components/C06_SectionHeader';
import { C08_KpiCard } from '../components/C08_KpiCard';
import { C09_RecordCard } from '../components/C09_RecordCard';
import { C11_Button } from '../components/C11_Button';
import { Icon } from '../components/Icon';
import { SyncStatusBadge } from '../components/SyncStatusBadge';
import { useAsyncData } from '../hooks/useAsyncData';
import { useCurrentUser } from '../hooks/useCurrentUser';
import { formatHeaderDatePill, formatPKR, getGreeting } from '../lib/formatters';
import { dashboardRepo } from '../repositories';

export function S09_DashboardScreen() {
  const navigate = useNavigate();
  const user = useCurrentUser();
  const { data, loading } = useAsyncData(() => dashboardRepo.getSummary(), []);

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

      <C02_BottomNav active="home" />
    </C01_MobileShell>
  );
}
