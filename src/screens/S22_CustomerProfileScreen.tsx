import { useState } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import { C01_MobileShell } from '../components/C01_MobileShell';
import { ScrollToTopButton } from '../components/ScrollToTopButton';
import { C03_Header } from '../components/C03_Header';
import { C07_StatusChip } from '../components/C07_StatusChip';
import { C08_KpiCard } from '../components/C08_KpiCard';
import { C09_RecordCard } from '../components/C09_RecordCard';
import { C11_Button } from '../components/C11_Button';
import { C16_EmptyState } from '../components/C16_EmptyState';
import { StatementRangeModal } from '../components/StatementRangeModal';
import { useAsyncData } from '../hooks/useAsyncData';
import { useCurrentUser } from '../hooks/useCurrentUser';
import { formatDisplayDate, formatPKR, getInitials } from '../lib/formatters';
import { generateStatementPdf, shareOrDownloadPdf } from '../lib/pdfGenerator';
import { buildPartyStatement } from '../lib/statementBuilder';
import { openBalanceReminder } from '../lib/whatsapp';
import { customerRepo, paymentRepo } from '../repositories';
import { useUIStore } from '../store/uiStore';

export function S22_CustomerProfileScreen() {
  const { id } = useParams<{ id: string }>();
  const navigate = useNavigate();
  const showToast = useUIStore((s) => s.showToast);
  const user = useCurrentUser();
  const [stmtOpen, setStmtOpen] = useState(false);
  const [stmtBusy, setStmtBusy] = useState(false);
  const [activeTab, setActiveTab] = useState<'bills' | 'transactions'>('bills');
  const [editingPmt, setEditingPmt] = useState<{
    id: string;
    amount: string;
    payment_date: string;
    method: 'cash' | 'bank' | 'jazzcash' | 'easypaisa' | 'other';
    note: string;
  } | null>(null);
  const [editBusy, setEditBusy] = useState(false);
  const { data: profile, loading, reload } = useAsyncData(() => customerRepo.getByIdWithProfile(id!), [id]);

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

        {/* Bills / Transactions Switcher */}
        <div className="grid grid-cols-2 gap-2 bg-surface-alt p-1 rounded-xl">
          <button
            type="button"
            onClick={() => setActiveTab('bills')}
            className={`py-2 rounded-lg text-[13px] font-semibold transition-colors ${
              activeTab === 'bills' ? 'bg-surface text-deep shadow-sm' : 'text-muted'
            }`}
          >
            Recent bills ({recent_bills.length})
          </button>
          <button
            type="button"
            onClick={() => setActiveTab('transactions')}
            className={`py-2 rounded-lg text-[13px] font-semibold transition-colors ${
              activeTab === 'transactions' ? 'bg-surface text-deep shadow-sm' : 'text-muted'
            }`}
          >
            Transactions ({profile.payments.length})
          </button>
        </div>

        {activeTab === 'bills' ? (
          recent_bills.length === 0 ? (
            <div className="bg-surface rounded-2xl p-4 text-sm text-muted text-center">No bills recorded yet.</div>
          ) : (
            <div className="flex flex-col gap-3">
              {recent_bills.map((bill) => (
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
          )
        ) : profile.payments.length === 0 ? (
          <div className="bg-surface rounded-2xl p-4 text-sm text-muted text-center">No payment transactions yet.</div>
        ) : (
          <div className="flex flex-col gap-2.5">
            {profile.payments
              .slice()
              .sort((a, b) => b.payment_date.localeCompare(a.payment_date) || b.created_at.localeCompare(a.created_at))
              .map((pmt) => (
                <div key={pmt.id} className="bg-surface rounded-2xl p-3.5 shadow-card flex items-center justify-between gap-3">
                  <div className="min-w-0">
                    <p className="text-[14px] font-semibold text-ink">
                      {formatDisplayDate(pmt.payment_date)}
                    </p>
                    <p className="text-[12px] text-muted truncate">
                      {pmt.method.toUpperCase()}{pmt.note ? ` · ${pmt.note}` : ''}
                    </p>
                  </div>
                  <div className="flex items-center gap-2 shrink-0">
                    <span className="text-[15px] font-bold text-success">
                      +{formatPKR(pmt.amount)}
                    </span>
                    <button
                      type="button"
                      onClick={() =>
                        setEditingPmt({
                          id: pmt.id,
                          amount: String(pmt.amount),
                          payment_date: pmt.payment_date,
                          method: pmt.method,
                          note: pmt.note ?? '',
                        })
                      }
                      className="px-2.5 py-1 rounded-lg bg-soft text-primary text-[12px] font-semibold"
                    >
                      Edit
                    </button>
                  </div>
                </div>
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

      {editingPmt && (
        <div
          className="fixed inset-0 z-50 bg-black/40 flex items-end sm:items-center justify-center p-4"
          role="dialog"
          aria-modal="true"
          aria-label="Edit transaction"
        >
          <form
            onSubmit={async (e) => {
              e.preventDefault();
              if (!user) return;
              const amt = Math.round(Number(editingPmt.amount));
              if (!Number.isFinite(amt) || amt <= 0) {
                showToast('Enter a valid amount');
                return;
              }
              setEditBusy(true);
              try {
                await paymentRepo.updateCustomerPayment(
                  editingPmt.id,
                  {
                    amount: amt,
                    payment_date: editingPmt.payment_date,
                    method: editingPmt.method,
                    note: editingPmt.note,
                  },
                  user
                );
                setEditingPmt(null);
                await reload();
                showToast('Transaction updated');
              } catch (err) {
                showToast(err instanceof Error ? err.message : 'Update failed');
              } finally {
                setEditBusy(false);
              }
            }}
            className="bg-surface w-full max-w-[400px] rounded-2xl p-5 shadow-xl flex flex-col gap-3"
          >
            <h2 className="text-[18px] font-bold text-deep">Edit transaction</h2>
            <label className="flex flex-col gap-1 text-[12px] font-semibold text-ink">
              Amount (PKR)
              <input
                type="number"
                min={1}
                required
                value={editingPmt.amount}
                onChange={(e) => setEditingPmt({ ...editingPmt, amount: e.target.value })}
                className="min-h-[42px] px-3 rounded-xl border border-border-subtle bg-surface text-[14px]"
              />
            </label>
            <label className="flex flex-col gap-1 text-[12px] font-semibold text-ink">
              Date
              <input
                type="date"
                required
                value={editingPmt.payment_date}
                onChange={(e) => setEditingPmt({ ...editingPmt, payment_date: e.target.value })}
                className="min-h-[42px] px-3 rounded-xl border border-border-subtle bg-surface text-[14px]"
              />
            </label>
            <label className="flex flex-col gap-1 text-[12px] font-semibold text-ink">
              Method
              <select
                value={editingPmt.method}
                onChange={(e) =>
                  setEditingPmt({
                    ...editingPmt,
                    method: e.target.value as 'cash' | 'bank' | 'jazzcash' | 'easypaisa',
                  })
                }
                className="min-h-[42px] px-3 rounded-xl border border-border-subtle bg-surface text-[14px]"
              >
                <option value="cash">Cash</option>
                <option value="bank">Bank</option>
                <option value="jazzcash">JazzCash</option>
                <option value="easypaisa">EasyPaisa</option>
              </select>
            </label>
            <label className="flex flex-col gap-1 text-[12px] font-semibold text-ink">
              Note
              <input
                type="text"
                value={editingPmt.note}
                onChange={(e) => setEditingPmt({ ...editingPmt, note: e.target.value })}
                className="min-h-[42px] px-3 rounded-xl border border-border-subtle bg-surface text-[14px]"
              />
            </label>
            <div className="flex gap-2 pt-1">
              <button
                type="button"
                disabled={editBusy}
                onClick={async () => {
                  if (!user || !editingPmt) return;
                  if (!confirm('Delete this payment?')) return;
                  setEditBusy(true);
                  try {
                    await paymentRepo.softDelete(editingPmt.id, user);
                    setEditingPmt(null);
                    await reload();
                    showToast('Transaction deleted');
                  } catch (err) {
                    showToast(err instanceof Error ? err.message : 'Delete failed');
                  } finally {
                    setEditBusy(false);
                  }
                }}
                className="px-3 min-h-[42px] rounded-xl bg-danger/10 text-danger text-[14px] font-semibold disabled:opacity-60"
              >
                Delete
              </button>
              <button
                type="button"
                onClick={() => setEditingPmt(null)}
                className="flex-1 min-h-[42px] rounded-xl bg-surface-alt text-ink text-[14px] font-semibold"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={editBusy}
                className="flex-1 min-h-[42px] rounded-xl bg-primary text-white text-[14px] font-semibold disabled:opacity-60"
              >
                {editBusy ? 'Saving...' : 'Save'}
              </button>
            </div>
          </form>
        </div>
      )}
      <ScrollToTopButton />
    </C01_MobileShell>
  );
}
