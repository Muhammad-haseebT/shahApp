import { useState } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import { C01_MobileShell } from '../components/C01_MobileShell';
import { C03_Header } from '../components/C03_Header';
import { C06_SectionHeader } from '../components/C06_SectionHeader';
import { C07_StatusChip } from '../components/C07_StatusChip';
import { C08_KpiCard } from '../components/C08_KpiCard';
import { C09_RecordCard } from '../components/C09_RecordCard';
import { C11_Button } from '../components/C11_Button';
import { C16_EmptyState } from '../components/C16_EmptyState';
import { StatementRangeModal } from '../components/StatementRangeModal';
import { useAsyncData } from '../hooks/useAsyncData';
import { formatDisplayDate, formatPKR, getInitials } from '../lib/formatters';
import { generateStatementPdf, shareOrDownloadPdf } from '../lib/pdfGenerator';
import { buildPartyStatement } from '../lib/statementBuilder';
import { openBalanceReminder } from '../lib/whatsapp';
import { customerRepo } from '../repositories';
import { useUIStore } from '../store/uiStore';

export function S22_CustomerProfileScreen() {
  const { id } = useParams<{ id: string }>();
  const navigate = useNavigate();
  const showToast = useUIStore((s) => s.showToast);
  const [stmtOpen, setStmtOpen] = useState(false);
  const [stmtBusy, setStmtBusy] = useState(false);
  const { data: profile, loading } = useAsyncData(() => customerRepo.getByIdWithProfile(id!), [id]);

  if (loading) return (
    <C01_MobileShell><C03_Header title="Customer Profile" backTo="/customers" /><div className="px-4 pt-6 text-sm text-muted">Loading...</div></C01_MobileShell>
  );
  if (!profile) return (
    <C01_MobileShell><C03_Header title="Customer Profile" backTo="/customers" /><div className="px-4 pt-6"><C16_EmptyState title="Customer not found" description="This customer may have been deleted." /></div></C01_MobileShell>
  );

  const { customer, recent_bills } = profile;
  const { balance_receivable, computed_status, total_purchases } = customer;
  const totalBilled = customer.opening_balance + total_purchases;
  const totalPaid = totalBilled - balance_receivable;
  const paidPercent =
    totalBilled > 0 ? Math.max(0, Math.min(100, Math.round((totalPaid / totalBilled) * 100))) : 0;

  const handleRemind = () => {
    const outcome = openBalanceReminder({
      name: customer.name,
      phone: customer.phone,
      balance: balance_receivable,
    });
    if (outcome === 'no_phone') showToast('Add a valid phone number first (0300-1234567).');
    else if (outcome === 'blocked') showToast('Could not open WhatsApp.');
  };

  return (
    <C01_MobileShell>
      <C03_Header title="Customer Profile" backTo="/customers" rightIcon="edit" onRightClick={() => navigate(`/customers/${id}/edit`)} rightAriaLabel="Edit customer" />
      <div className="flex-1 px-4 pb-8 flex flex-col gap-4">
        {/* Identity Card */}
        <div className="bg-surface rounded-2xl px-4 py-4 shadow-card flex items-center gap-4">
          <div className="w-12 h-12 rounded-full bg-soft flex items-center justify-center shrink-0">
            <span className="text-[16px] font-semibold text-primary">{getInitials(customer.name)}</span>
          </div>
          <div className="min-w-0">
            <h2 className="text-[18px] font-bold text-deep truncate">{customer.name}</h2>
            <p className="text-[14px] text-muted">{customer.phone}</p>
            <p className="text-[12px] font-semibold text-success mt-0.5">Active account</p>
          </div>
        </div>

        {/* KPI Cards */}
        <div className="grid grid-cols-2 gap-3">
          <C08_KpiCard label="Total purchases" value={formatPKR(total_purchases)} accent="primary" icon="sales" />
          <C08_KpiCard
            label={balance_receivable < 0 ? 'Advance held' : 'Pending payment'}
            value={balance_receivable < 0 ? formatPKR(Math.abs(balance_receivable)) : formatPKR(balance_receivable)}
            accent={balance_receivable < 0 ? 'primary' : 'warning'}
            icon="receivable"
          />
        </div>

        {/* Receivable Card */}
        <div className="bg-surface rounded-2xl p-4 shadow-card">
          <div className="flex items-center justify-between pb-2 mb-2 border-b border-border-subtle text-[12px]">
            <span className="text-muted">Opening balance</span>
            <span className="font-semibold text-ink">
              {customer.opening_balance < 0
                ? `${formatPKR(Math.abs(customer.opening_balance))} (Advance)`
                : formatPKR(customer.opening_balance)}
            </span>
          </div>
          <p className="text-[12px] text-muted">
            {balance_receivable < 0 ? 'Advance held — you owe customer' : 'Receivable — money owed to you'}
          </p>
          <p className="text-[28px] font-bold text-primary mt-1">
            {balance_receivable < 0 ? formatPKR(Math.abs(balance_receivable)) : formatPKR(balance_receivable)}
          </p>
          {totalBilled > 0 && (
            <div className="mt-2 w-full h-2 rounded-full bg-border-subtle overflow-hidden">
              <div className="h-full rounded-full bg-primary" style={{ width: `${paidPercent}%` }} />
            </div>
          )}
          <div className="mt-2">
            <C07_StatusChip status={computed_status} />
          </div>
        </div>

        {/* Action Buttons */}
        <div className="grid grid-cols-5 gap-3">
          <C11_Button size="md" fullWidth className="col-span-3" onClick={() => navigate(`/customers/${id}/receive-payment`)}>
            Receive payment
          </C11_Button>
          <C11_Button size="md" variant="soft" fullWidth className="col-span-2" onClick={() => setStmtOpen(true)}>
            Statement PDF
          </C11_Button>
          {balance_receivable > 0 && (
            <C11_Button size="md" variant="soft" fullWidth className="col-span-5" onClick={handleRemind}>
              Remind on WhatsApp
            </C11_Button>
          )}
        </div>

        {/* Recent Bills */}
        <C06_SectionHeader title="Recent bills" />
        {recent_bills.length === 0 ? (
          <div className="bg-surface rounded-2xl p-4 text-sm text-muted text-center">No bills recorded yet.</div>
        ) : (
          <div className="flex flex-col gap-3">
            {recent_bills.slice(0, 5).map((bill) => (
              <C09_RecordCard
                key={bill.id}
                title={`${bill.bill_no}`}
                subtitle={formatDisplayDate(bill.bill_date)}
                rightAmount={formatPKR(bill.total_amount)}
                status={bill.computed_status}
                tint={bill.computed_status === 'paid' ? 'success' : bill.computed_status === 'partial' ? 'warning' : 'danger'}
                onClick={() => navigate(`/sales/${bill.id}`)}
              />
            ))}
          </div>
        )}
      </div>

      <StatementRangeModal
        open={stmtOpen}
        partyName={customer.name}
        busy={stmtBusy}
        onClose={() => setStmtOpen(false)}
        onGenerate={async (startDate, endDate, preferShare) => {
          setStmtBusy(true);
          try {
            const stmt = buildPartyStatement({
              party_name: customer.name,
              party_phone: customer.phone,
              party_type: 'customer',
              opening_balance: customer.opening_balance,
              bills: profile.recent_bills,
              payments: profile.payments,
              start_date: startDate,
              end_date: endDate,
            });
            const res = await generateStatementPdf(stmt);
            const outcome = await shareOrDownloadPdf(res, preferShare);
            showToast(outcome === 'shared' ? 'Statement shared.' : `Downloaded ${res.filename}`);
            setStmtOpen(false);
          } catch (err) {
            showToast(err instanceof Error ? err.message : 'Statement PDF failed.');
          } finally {
            setStmtBusy(false);
          }
        }}
      />
    </C01_MobileShell>
  );
}
