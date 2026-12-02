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
import { C16_EmptyState } from '../components/C16_EmptyState';
import { useAsyncData } from '../hooks/useAsyncData';
import { useDebounce } from '../hooks/useDebounce';
import { formatDisplayDate, formatPKR } from '../lib/formatters';
import { estimateRepo } from '../repositories';
import type { EstimateStatus } from '../types/models';

export function EstimatesListScreen() {
  const navigate = useNavigate();
  const [query, setQuery] = useState('');
  const debouncedQuery = useDebounce(query, 200);
  const [statusFilter, setStatusFilter] = useState<'all' | EstimateStatus>('all');
  const { data: estimates, loading } = useAsyncData(() => estimateRepo.getAll(true), []);

  const filtered = useMemo(() => {
    if (!estimates) return [];
    const q = debouncedQuery.trim().toLowerCase();
    return estimates.filter((e) => {
      const isVoid = e.deleted_at !== null;
      // Voided estimates only show under the "all" filter.
      if (isVoid && statusFilter !== 'all') return false;
      if (statusFilter !== 'all' && e.status !== statusFilter) return false;
      if (!q) return true;
      return (
        e.customer_name.toLowerCase().includes(q) ||
        e.estimate_no.toLowerCase().includes(q)
      );
    });
  }, [estimates, debouncedQuery, statusFilter]);

  return (
    <C01_MobileShell>
      <C03_Header title="Estimates" backTo="/sales" />

      <div className="flex-1 px-4 pb-28 flex flex-col gap-3.5">
        <C04_SearchInput value={query} onChange={setQuery} placeholder="Search estimates..." />

        <div className="flex gap-2 overflow-x-auto pb-0.5">
          {(['all', 'open', 'converted'] as const).map((st) => (
            <C05_FilterChip
              key={st}
              label={st === 'all' ? 'All' : st.charAt(0).toUpperCase() + st.slice(1)}
              active={statusFilter === st}
              dotColor={st === 'open' ? 'warning' : 'primary'}
              onClick={() => setStatusFilter(st)}
            />
          ))}
        </div>

        <C06_SectionHeader title="Records" />

        {loading ? (
          <div className="bg-surface rounded-2xl p-4 text-sm text-muted">Loading estimates...</div>
        ) : filtered.length === 0 ? (
          <C16_EmptyState
            title="No estimates yet"
            description="Create a price estimate for a customer or walk-in without affecting stock or balances."
            actionLabel="New Estimate"
            onAction={() => navigate('/estimates/new')}
          />
        ) : (
          <div className="flex flex-col gap-3">
            {filtered.map((est) => {
              const isVoid = est.deleted_at !== null;
              return (
                <C09_RecordCard
                  key={est.id}
                  title={est.customer_name}
                  subtitle={
                    isVoid
                      ? `${est.estimate_no} - ${formatDisplayDate(est.estimate_date)} (void)`
                      : `${est.estimate_no} - ${formatDisplayDate(est.estimate_date)} (${est.status})`
                  }
                  rightAmount={formatPKR(est.total_amount)}
                  status={isVoid ? 'void' : undefined}
                  icon="sale"
                  tint={isVoid ? 'neutral' : est.status === 'converted' ? 'success' : 'warning'}
                  onClick={() => navigate(`/estimates/${est.id}`)}
                />
              );
            })}
          </div>
        )}
      </div>

      <C12_FabButton onClick={() => navigate('/estimates/new')} ariaLabel="Create new estimate" />
      <C02_BottomNav active="sale" />
    </C01_MobileShell>
  );
}
