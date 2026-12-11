import { useState, type FormEvent } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import { C01_MobileShell } from '../components/C01_MobileShell';
import { C03_Header } from '../components/C03_Header';
import { C10_FormField } from '../components/C10_FormField';
import { C11_Button } from '../components/C11_Button';
import { C13_PickerModal, type PickerOption } from '../components/C13_PickerModal';
import { C15_InfoBanner } from '../components/C15_InfoBanner';
import { Icon } from '../components/Icon';
import { useAsyncData } from '../hooks/useAsyncData';
import { useCurrentUser } from '../hooks/useCurrentUser';
import { useUnsavedChanges } from '../hooks/useUnsavedChanges';
import { PAYMENT_METHODS } from '../lib/constants';
import { entryDateInputProps, isBackdated } from '../lib/entryDates';
import { formatPKR, getTodayISODate, toIntegerPKR } from '../lib/formatters';
import { customerRepo, paymentRepo } from '../repositories';
import { useUIStore } from '../store/uiStore';
import type { PaymentMethod } from '../types/models';
import { SuccessModal } from './SuccessModal';

const METHOD_OPTIONS: PickerOption[] = PAYMENT_METHODS.map((m) => ({
  value: m,
  label: m.charAt(0).toUpperCase() + m.slice(1),
}));

export function S23_ReceivePaymentScreen() {
  const { id } = useParams<{ id: string }>();
  const navigate = useNavigate();
  const user = useCurrentUser();
  const showToast = useUIStore((s) => s.showToast);

  const { data: profile, reload: reloadProfile } = useAsyncData(() => customerRepo.getByIdWithProfile(id!), [id]);

  const [amount, setAmount] = useState('');
  const [date, setDate] = useState(getTodayISODate());
  const [method, setMethod] = useState<PaymentMethod>('cash');
  const [note, setNote] = useState('');
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [saving, setSaving] = useState(false);
  const [showSuccess, setShowSuccess] = useState(false);
  useUnsavedChanges(!showSuccess && Boolean(amount.trim() || note.trim()));
  const [pickerOpen, setPickerOpen] = useState(false);
  const [advanceConfirm, setAdvanceConfirm] = useState<{ andAnother: boolean; advanceAmount: number } | null>(null);

  const outstanding = profile?.customer.balance_receivable ?? 0;
  const parsedAmount = toIntegerPKR(amount);
  const advanceAmount = parsedAmount > Math.max(0, outstanding) ? parsedAmount - Math.max(0, outstanding) : 0;

  const performSave = async (andAnother: boolean, skipAdvanceConfirm = false) => {
    const amtNum = toIntegerPKR(amount);
    const e2: Record<string, string> = {};
    if (!amtNum || amtNum <= 0) e2.amount = 'Enter a valid amount greater than 0.';
    if (!date) e2.date = 'Date is required.';
    if (Object.keys(e2).length) { setErrors(e2); return; }
    if (!skipAdvanceConfirm && advanceAmount > 0) {
      setAdvanceConfirm({ andAnother, advanceAmount });
      return;
    }
    setSaving(true);
    try {
      await paymentRepo.recordCustomerPayment({ party_id: id!, amount: amtNum, payment_date: date, method, note }, user);
      if (andAnother) {
        await reloadProfile();
        // Stay on the screen: reset amount/note, keep date + party
        showToast('Payment recorded. Ready for the next payment.');
        setErrors({});
        setAmount('');
        setNote('');
      } else {
        showToast('Payment recorded.');
        setShowSuccess(true);
      }
    } catch (err) {
      setErrors({ form: err instanceof Error ? err.message : 'Failed to record payment.' });
    } finally {
      setSaving(false);
    }
  };

  const handleSave = async (e: FormEvent) => {
    e.preventDefault();
    await performSave(false);
  };

  const handleSaveAndAnother = () => {
    void performSave(true);
  };

  return (
    <C01_MobileShell showTopAccent={false}>
      <C03_Header title="Receive Payment" backTo={`/customers/${id}`} />
      <form onSubmit={handleSave} className="flex-1 px-4 pb-8 flex flex-col gap-4">
        {/* Party Summary Card */}
        <div className="bg-surface rounded-2xl px-4 py-3.5 shadow-card flex items-center justify-between">
          <div className="flex items-center gap-3">
            <span className="w-9 h-9 rounded-full bg-soft flex items-center justify-center shrink-0">
              <Icon name="customer" size={18} className="text-primary" />
            </span>
            <div>
              <p className="text-[14px] font-semibold text-ink">{profile?.customer.name ?? '...'}</p>
              <p className="text-[12px] text-muted">Outstanding balance</p>
            </div>
          </div>
          <span className="text-[16px] font-bold text-primary">{formatPKR(outstanding)}</span>
        </div>
        <C10_FormField label="Amount (PKR)" type="number" min={1} value={amount} onChange={(e) => setAmount(e.target.value)} placeholder="10000" error={errors.amount} />
        {advanceAmount > 0 && (
          <C15_InfoBanner variant="warning" message={`${formatPKR(advanceAmount)} advance banega`} />
        )}
        {isBackdated(date) && (
          <C15_InfoBanner variant="warning" message={`Backdated entry: ${date}`} />
        )}
        <C10_FormField label="Date" type="date" value={date} onChange={(e) => setDate(e.target.value)} error={errors.date} {...entryDateInputProps()} />
        <C10_FormField label="Payment method" value={METHOD_OPTIONS.find((o) => o.value === method)?.label ?? method} onTapSelect={() => setPickerOpen(true)} />
        <C10_FormField label="Note (optional)" value={note} onChange={(e) => setNote(e.target.value)} placeholder="Received at counter" />
        {errors.form && <p className="text-[12px] text-danger">{errors.form}</p>}
        <div className="mt-auto pt-2 flex flex-col gap-3">
          <C11_Button type="submit" disabled={saving}>{saving ? 'Recording...' : 'Record payment'}</C11_Button>
          {!showSuccess && (
            <C11_Button type="button" variant="soft" onClick={handleSaveAndAnother} disabled={saving}>
              {saving ? 'Recording...' : 'Save and add another'}
            </C11_Button>
          )}
        </div>
      </form>
      <C13_PickerModal open={pickerOpen} title="Payment Method" options={METHOD_OPTIONS} selectedValue={method} onSelect={(o) => setMethod(o.value as PaymentMethod)} onClose={() => setPickerOpen(false)} />
      <SuccessModal
        open={showSuccess}
        title="Payment recorded"
        body="The payment was added and the balance was updated."
        buttonLabel="Back to profile"
        onAction={() => navigate(`/customers/${id}`, { replace: true })}
      />
      {advanceConfirm && (
        <div
          className="fixed inset-0 z-50 bg-black/40 flex items-center justify-center p-4"
          role="dialog"
          aria-modal="true"
          aria-label="Confirm advance payment"
        >
          <div className="bg-surface w-full max-w-[380px] rounded-2xl p-5 shadow-xl flex flex-col gap-4">
            <h2 className="text-[18px] font-bold text-deep">Confirm advance payment</h2>
            <p className="text-[14px] text-ink">
              {formatPKR(advanceConfirm.advanceAmount)} advance banega. Continue?
            </p>
            <div className="flex gap-2">
              <button
                type="button"
                onClick={() => setAdvanceConfirm(null)}
                className="flex-1 min-h-[42px] rounded-xl bg-surface-alt text-ink text-[14px] font-semibold"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={() => {
                  const next = advanceConfirm;
                  setAdvanceConfirm(null);
                  void performSave(next.andAnother, true);
                }}
                className="flex-1 min-h-[42px] rounded-xl bg-primary text-white text-[14px] font-semibold"
              >
                Confirm
              </button>
            </div>
          </div>
        </div>
      )}
    </C01_MobileShell>
  );
}
