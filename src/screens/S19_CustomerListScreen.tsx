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
import { normalizeWaPhone, openBalanceReminder } from '../lib/whatsapp';
import { customerRepo } from '../repositories';
import { useUIStore } from '../store/uiStore';
import type { ComputedPartyStatus } from '../types/models';

const STATUS_TINT: Record<ComputedPartyStatus, 'success' | 'warning' | 'danger' | 'neutral'> = {
  paid: 'success', advance: 'success', partial: 'warning', unpaid: 'danger', overdue: 'danger',
};

export function S19_CustomerListScreen() {
  const navigate = useNavigate();
  const showToast = useUIStore((s) => s.showToast);
  const [query, setQuery] = useState('');
  const debouncedQuery = useDebounce(query, 200);
  const [statusFilter, setStatusFilter] = useState<'all' | 'pending' | 'unpaid' | 'partial' | 'overdue'>('all');
  const { data: customers, loading } = useAsyncData(() => customerRepo.getAllWithBalances(), []);

  const filtered = useMemo(() => {
    if (!customers) return [];
    const q = debouncedQuery.trim().toLowerCase();
    return customers.filter((c) => {
      if (statusFilter === 'pending' && c.balance_receivable <= 0) return false;
      if (statusFilter !== 'all' && statusFilter !== 'pending' && c.computed_status !== statusFilter) return false;
      if (!q) return true;
      return c.name.toLowerCase().includes(q) || c.phone.toLowerCase().includes(q);
    });
  }, [customers, debouncedQuery, statusFilter]);

  const totalReceivable = useMemo(() => filtered.reduce((s, c) => s + Math.max(0, c.balance_receivable), 0), [filtered]);

  const handleRemind = (c: { name: string; phone: string; balance_receivable: number }) => {
    const outcome = openBalanceReminder({
      name: c.name,
      phone: c.phone,
      balance: c.balance_receivable,
    });
    if (outcome === 'no_phone') showToast('Add a valid phone number first (0300-1234567).');
    else if (outcome === 'blocked') showToast('Could not open WhatsApp.');
  };

  return (
    <C01_MobileShell>
      <C03_Header title="Customers" variant="list" rightIcon="add" onRightClick={() => navigate('/customers/new')} rightAriaLabel="Add customer" />
      <div className="flex-1 px-4 pb-28 flex flex-col gap-3.5">
        <C04_SearchInput value={query} onChange={setQuery} />
        <div className="flex gap-2 overflow-x-auto pb-0.5">
          {(['all', 'pending', 'unpaid', 'partial', 'overdue'] as const).map((s) => (
            <C05_FilterChip
              key={s}
              label={s === 'all' ? 'All customers' : s === 'pending' ? 'Pending only' : s.charAt(0).toUpperCase() + s.slice(1)}
              active={statusFilter === s}
              dotColor={s === 'all' ? 'primary' : s === 'partial' ? 'warning' : 'danger'}
              onClick={() => setStatusFilter(s)}
            />
          ))}
        </div>
        <C06_SectionHeader title="Records" />
        <p className="text-[12px] text-muted -mt-1">
          {filtered.length} {filtered.length === 1 ? 'customer' : 'customers'} — {formatPKR(totalReceivable)} receivable
        </p>
        {loading ? (
          <div className="bg-surface rounded-2xl p-4 text-sm text-muted">Loading customers...</div>
        ) : filtered.length === 0 ? (
          <C16_EmptyState
            title="No customers yet"
            description="Add your first customer to track credit sales."
            actionLabel="Add Customer"
            onAction={() => navigate('/customers/new')}
          />
        ) : (
          <div className="flex flex-col gap-3">
            {filtered.map((c) => (
              <C09_RecordCard
                key={c.id}
                title={c.name}
                subtitle={c.phone}
                rightAmount={formatPartyBalance(c.balance_receivable)}
                status={c.computed_status}
                icon="customer"
                tint={STATUS_TINT[c.computed_status]}
                onClick={() => navigate(`/customers/${c.id}`)}
                trailingAction={
                  c.balance_receivable > 0 && normalizeWaPhone(c.phone)
                    ? {
                        icon: 'phone',
                        ariaLabel: `Remind ${c.name} on WhatsApp`,
                        onClick: () => handleRemind(c),
                      }
                    : undefined
                }
              />
            ))}
          </div>
        )}
      </div>
      <C12_FabButton onClick={() => navigate('/customers/new')} ariaLabel="Add customer" />
      <C02_BottomNav active="ledger" />
    </C01_MobileShell>
  );
}
