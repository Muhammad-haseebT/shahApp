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
import { EXPENSE_CATEGORIES } from '../lib/constants';
import { addDaysISODate, formatDisplayDate, formatPKR, getTodayISODate } from '../lib/formatters';
import { expenseRepo } from '../repositories';
import type { ExpenseCategory } from '../types/models';

type PeriodFilter = 'this_week' | 'this_month' | 'all';

const PERIOD_OPTIONS: PickerOption[] = [
  { value: 'this_week', label: 'This week' },
  { value: 'this_month', label: 'This month' },
  { value: 'all', label: 'All time' },
];

const CATEGORY_FILTER_OPTIONS: PickerOption[] = [
  { value: 'all', label: 'All categories' },
  ...EXPENSE_CATEGORIES.map((c) => ({ value: c, label: c })),
];

export function S29_ExpensesListScreen() {
  const navigate = useNavigate();
  const [query, setQuery] = useState('');
  const debouncedQuery = useDebounce(query, 200);
  const [categoryFilter, setCategoryFilter] = useState<ExpenseCategory | 'all'>('all');
  const [periodFilter, setPeriodFilter] = useState<PeriodFilter>('this_month');
  const [pickerType, setPickerType] = useState<'period' | 'category' | null>(null);
  const { data: expenses, loading } = useAsyncData(() => expenseRepo.getAll(true), []);

  const filtered = useMemo(() => {
    if (!expenses) return [];
    const today = getTodayISODate();
    const weekStart = addDaysISODate(today, -6);
    const monthPrefix = today.slice(0, 7);
    const q = debouncedQuery.trim().toLowerCase();
    return expenses.filter((e) => {
      const isVoid = e.deleted_at !== null;
      if (periodFilter === 'this_week' && e.expense_date < weekStart) return false;
      if (periodFilter === 'this_month' && !e.expense_date.startsWith(monthPrefix)) return false;
      // Voided expenses only show under the "all categories" filter.
      if (isVoid && categoryFilter !== 'all') return false;
      if (categoryFilter !== 'all' && e.category !== categoryFilter) return false;
      if (q && !e.category.toLowerCase().includes(q) && !e.note.toLowerCase().includes(q)) return false;
      return true;
    });
  }, [expenses, debouncedQuery, categoryFilter, periodFilter]);

  const activeRows = useMemo(() => filtered.filter((e) => e.deleted_at === null), [filtered]);
  const voidCount = filtered.length - activeRows.length;
  const totalAmount = useMemo(() => activeRows.reduce((s, e) => s + e.amount, 0), [activeRows]);
  const periodLabel = PERIOD_OPTIONS.find((o) => o.value === periodFilter)?.label ?? 'This month';

  return (
    <C01_MobileShell>
      <C03_Header title="Expenses" variant="list" rightIcon="add" onRightClick={() => navigate('/expenses/new')} rightAriaLabel="Add expense" />
      <div className="flex-1 px-4 pb-28 flex flex-col gap-3.5">
        <C04_SearchInput value={query} onChange={setQuery} />
        <div className="flex gap-2 overflow-x-auto pb-1">
          <C05_FilterChip
            label={periodLabel}
            icon="calendar"
            active={periodFilter !== 'all'}
            onClick={() => setPickerType('period')}
          />
          <C05_FilterChip
            label={categoryFilter === 'all' ? 'All categories' : categoryFilter}
            active={categoryFilter !== 'all'}
            onClick={() => setPickerType('category')}
          />
        </div>
        <C06_SectionHeader title="Records" />
        <p className="text-[12px] text-muted -mt-1">
          {formatPKR(totalAmount)} total — {activeRows.length} records
          {voidCount > 0 && <span className="text-muted/70"> (+{voidCount} void)</span>}
        </p>
        {loading ? (
          <div className="bg-surface rounded-2xl p-4 text-sm text-muted">Loading expenses...</div>
        ) : filtered.length === 0 ? (
          <C16_EmptyState title="No expenses found" description="Track your business expenses like rent, labour, and transport." actionLabel="Add Expense" onAction={() => navigate('/expenses/new')} />
        ) : (
          <div className="flex flex-col gap-3">
            {filtered.map((e) => {
              const isVoid = e.deleted_at !== null;
              return (
                <C09_RecordCard
                  key={e.id}
                  title={e.category}
                  subtitle={`${formatDisplayDate(e.expense_date)}${e.note ? ` - ${e.note}` : ''}`}
                  rightAmount={formatPKR(e.amount)}
                  status={isVoid ? 'void' : undefined}
                  icon="expense"
                  tint="neutral"
                  onClick={() => navigate(`/expenses/${e.id}`)}
                />
              );
            })}
          </div>
        )}
      </div>
      <C12_FabButton onClick={() => navigate('/expenses/new')} ariaLabel="Add expense" />
      <C02_BottomNav active="ledger" />

      <C13_PickerModal
        open={pickerType === 'period'}
        title="Filter by Period"
        options={PERIOD_OPTIONS}
        selectedValue={periodFilter}
        onSelect={(o) => setPeriodFilter(o.value as PeriodFilter)}
        onClose={() => setPickerType(null)}
      />
      <C13_PickerModal
        open={pickerType === 'category'}
        title="Filter by Category"
        options={CATEGORY_FILTER_OPTIONS}
        selectedValue={categoryFilter}
        onSelect={(o) => setCategoryFilter(o.value as ExpenseCategory | 'all')}
        onClose={() => setPickerType(null)}
      />
    </C01_MobileShell>
  );
}
