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
import { formatPKR, formatPartyBalance } from '../lib/formatters';
import { supplierRepo } from '../repositories';

export function S24_SupplierListScreen() {
  const navigate = useNavigate();
  const [query, setQuery] = useState('');
  const debouncedQuery = useDebounce(query, 200);
  const [statusFilter, setStatusFilter] = useState<'all' | 'pending' | 'unpaid' | 'partial'>('all');
  const { data: suppliers, loading } = useAsyncData(() => supplierRepo.getAllWithBalances(), []);

  const filtered = useMemo(() => {
    if (!suppliers) return [];
    const q = debouncedQuery.trim().toLowerCase();
    return suppliers.filter((s) => {
      if (statusFilter === 'pending' && s.balance_payable <= 0) return false;
      if (statusFilter !== 'all' && statusFilter !== 'pending' && s.computed_status !== statusFilter) return false;
      if (!q) return true;
      return s.name.toLowerCase().includes(q) || s.phone.toLowerCase().includes(q);
    });
  }, [suppliers, debouncedQuery, statusFilter]);

  const totalPayable = useMemo(() => filtered.reduce((sum, s) => sum + Math.max(0, s.balance_payable), 0), [filtered]);

  return (
    <C01_MobileShell>
      <C03_Header title="Suppliers" variant="list" rightIcon="add" onRightClick={() => navigate('/suppliers/new')} rightAriaLabel="Add supplier" />
      <div className="flex-1 px-4 pb-28 flex flex-col gap-3.5">
        <C04_SearchInput value={query} onChange={setQuery} />
        <div className="flex gap-2 flex-wrap">
          {(['all', 'pending', 'unpaid', 'partial'] as const).map((s) => (
            <C05_FilterChip key={s} label={s === 'all' ? 'All suppliers' : s === 'pending' ? 'Pending only' : s.charAt(0).toUpperCase() + s.slice(1)} active={statusFilter === s} dotColor={s === 'all' ? 'primary' : 'danger'} onClick={() => setStatusFilter(s)} />
          ))}
        </div>
        <C06_SectionHeader title="Records" />
        <p className="text-[12px] text-muted -mt-1">{filtered.length} suppliers — {formatPKR(totalPayable)} payable</p>
        {loading ? (
          <div className="bg-surface rounded-2xl p-4 text-sm text-muted">Loading suppliers...</div>
        ) : filtered.length === 0 ? (
          <C16_EmptyState title="No suppliers yet" description="Add your first egg supplier to track purchases." actionLabel="Add Supplier" onAction={() => navigate('/suppliers/new')} />
        ) : (
          <div className="flex flex-col gap-3">
            {filtered.map((s) => (
              <C09_RecordCard key={s.id} title={s.name} subtitle={s.phone} rightAmount={formatPartyBalance(s.balance_payable)} status={s.computed_status} icon="supplier" tint={s.computed_status === 'paid' || s.computed_status === 'advance' ? 'success' : s.computed_status === 'partial' ? 'warning' : 'danger'} onClick={() => navigate(`/suppliers/${s.id}`)} />
            ))}
          </div>
        )}
      </div>
      <C12_FabButton onClick={() => navigate('/suppliers/new')} ariaLabel="Add supplier" />
      <C02_BottomNav active="ledger" />
    </C01_MobileShell>
  );
}
