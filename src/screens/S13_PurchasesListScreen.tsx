import { useMemo, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { C01_MobileShell } from '../components/C01_MobileShell';
import { C02_BottomNav } from '../components/C02_BottomNav';
import { C03_Header } from '../components/C03_Header';
import { C04_SearchInput } from '../components/C04_SearchInput';
import { C05_FilterChip } from '../components/C05_FilterChip';
import { C06_SectionHeader } from '../components/C06_SectionHeader';
import { C09_RecordCard } from '../components/C09_RecordCard';
import { C12_FabButton } from '../components/C12_FabButton';
import { C13_PickerModal, type PickerOption } from '../components/C13_PickerModal';
import { C16_EmptyState } from '../components/C16_EmptyState';
import { useAsyncData } from '../hooks/useAsyncData';
import { useDebounce } from '../hooks/useDebounce';
import { addDaysISODate, formatDisplayDate, formatPKR, getTodayISODate } from '../lib/formatters';
import { purchaseRepo } from '../repositories';
import type { StoredBillStatus } from '../types/models';

const STATUS_TINT = { paid: 'success', partial: 'warning', unpaid: 'danger' } as const;

type PeriodFilter = 'this_week' | 'this_month' | 'all';
type StatusFilter = 'all' | StoredBillStatus;

const PERIOD_OPTIONS: PickerOption[] = [
  { value: 'this_week', label: 'This week' },
  { value: 'this_month', label: 'This month' },
  { value: 'all', label: 'All time' },
];

export function S13_PurchasesListScreen() {
  const navigate = useNavigate();
  const [query, setQuery] = useState('');
  const debouncedQuery = useDebounce(query, 200);
  const [periodFilter, setPeriodFilter] = useState<PeriodFilter>('this_month');
  const [statusFilter, setStatusFilter] = useState<StatusFilter>('all');
  const [periodPickerOpen, setPeriodPickerOpen] = useState(false);
  const { data: purchases, loading } = useAsyncData(() => purchaseRepo.getAll(true), []);

  const filtered = useMemo(() => {
    if (!purchases) return [];
    const today = getTodayISODate();
    const weekStart = addDaysISODate(today, -6);
    const monthPrefix = today.slice(0, 7);
    const q = debouncedQuery.trim().toLowerCase();

    return purchases.filter((p) => {
      const isVoid = p.deleted_at !== null;
      if (periodFilter === 'this_week' && p.bill_date < weekStart) return false;
      if (periodFilter === 'this_month' && !p.bill_date.startsWith(monthPrefix)) return false;
      // Voided bills only show under the "all" status filter.
      if (isVoid && statusFilter !== 'all') return false;
      if (statusFilter !== 'all' && p.status !== statusFilter) return false;
      if (!q) return true;
      return p.supplier_name.toLowerCase().includes(q) || p.bill_no.toLowerCase().includes(q);
    });
  }, [purchases, debouncedQuery, periodFilter, statusFilter]);

  const activeRows = useMemo(() => filtered.filter((p) => p.deleted_at === null), [filtered]);
  const voidCount = filtered.length - activeRows.length;
  const totalAmount = useMemo(() => activeRows.reduce((s, p) => s + p.total_amount, 0), [activeRows]);
  const periodLabel = PERIOD_OPTIONS.find((o) => o.value === periodFilter)?.label ?? 'This month';

  return (
    <C01_MobileShell>
      <C03_Header title="Purchases" variant="list" onRightClick={() => navigate('/settings')} rightAriaLabel="Settings" />
      <div className="flex-1 px-4 pb-28 flex flex-col gap-3.5">
        <C04_SearchInput value={query} onChange={setQuery} />
        <div className="flex gap-2 overflow-x-auto pb-0.5">
          <C05_FilterChip
            label={periodLabel}
            icon="calendar"
            active={periodFilter !== 'all'}
            onClick={() => setPeriodPickerOpen(true)}
          />
          {(['all', 'paid', 'partial', 'unpaid'] as StatusFilter[]).map((st) => (
            <C05_FilterChip
              key={st}
              label={st === 'all' ? 'All status' : st.charAt(0).toUpperCase() + st.slice(1)}
              active={statusFilter === st}
              dotColor={st === 'unpaid' ? 'danger' : st === 'partial' ? 'warning' : 'primary'}
              onClick={() => setStatusFilter(st)}
            />
          ))}
        </div>
        <C06_SectionHeader title="Records" />
        <p className="text-[12px] text-muted -mt-1">
          {activeRows.length} {activeRows.length === 1 ? 'purchase' : 'purchases'} {periodLabel.toLowerCase()} — {formatPKR(totalAmount)}
          {voidCount > 0 && <span className="text-muted/70"> (+{voidCount} void)</span>}
        </p>
        {loading ? (
          <div className="bg-surface rounded-2xl p-4 text-sm text-muted">Loading purchases...</div>
        ) : filtered.length === 0 ? (
          <C16_EmptyState
            title="No purchases found"
            description="Record your first egg purchase from a supplier."
            actionLabel="New Purchase"
            onAction={() => navigate('/purchases/new')}
          />
        ) : (
          <div className="flex flex-col gap-3">
            {filtered.map((p) => {
              const isVoid = p.deleted_at !== null;
              return (
                <C09_RecordCard
                  key={p.id}
                  title={p.supplier_name}
                  subtitle={`${p.bill_no} - ${formatDisplayDate(p.bill_date)}`}
                  rightAmount={formatPKR(p.total_amount)}
                  status={isVoid ? 'void' : (p.status as StoredBillStatus)}
                  icon="purchase"
                  tint={isVoid ? 'neutral' : STATUS_TINT[p.status]}
                  onClick={() => navigate(`/purchases/${p.id}`)}
                />
              );
            })}
          </div>
        )}
      </div>
      <C12_FabButton onClick={() => navigate('/purchases/new')} ariaLabel="Create new purchase" />
      <C02_BottomNav active="ledger" />

      <C13_PickerModal
        open={periodPickerOpen}
        title="Filter by Period"
        options={PERIOD_OPTIONS}
        selectedValue={periodFilter}
        onSelect={(opt) => setPeriodFilter(opt.value as PeriodFilter)}
        onClose={() => setPeriodPickerOpen(false)}
      />
    </C01_MobileShell>
  );
}
