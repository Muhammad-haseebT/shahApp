import { useEffect, useState, type FormEvent } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import { C01_MobileShell } from '../components/C01_MobileShell';
import { C03_Header } from '../components/C03_Header';
import { C10_FormField } from '../components/C10_FormField';
import { C11_Button } from '../components/C11_Button';
import { useAsyncData } from '../hooks/useAsyncData';
import { useCurrentUser } from '../hooks/useCurrentUser';
import { useUnsavedChanges } from '../hooks/useUnsavedChanges';
import { toIntegerPKR } from '../lib/formatters';
import { validatePakistanPhone } from '../lib/validators';
import { customerRepo } from '../repositories';
import { useUIStore } from '../store/uiStore';
import { S43_DeleteCustomerModal } from './S43_DeleteCustomerModal';
import { SuccessModal } from './SuccessModal';

export function S21_EditCustomerScreen() {
  const { id } = useParams<{ id: string }>();
  const navigate = useNavigate();
  const user = useCurrentUser();
  const showToast = useUIStore((s) => s.showToast);

  const { data: profile } = useAsyncData(() => customerRepo.getByIdWithProfile(id!), [id]);

  const [name, setName] = useState('');
  const [phone, setPhone] = useState('');
  const [address, setAddress] = useState('');
  const [openingBalance, setOpeningBalance] = useState('0');
  const [balanceDirection, setBalanceDirection] = useState<'owes_me' | 'i_owe'>('owes_me');
  const [notes, setNotes] = useState('');
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [saving, setSaving] = useState(false);
  const [showDeleteModal, setShowDeleteModal] = useState(false);
  const [showOpeningConfirm, setShowOpeningConfirm] = useState(false);
  const [showSuccess, setShowSuccess] = useState(false);
  useUnsavedChanges(!showSuccess && Boolean(profile?.customer && (name !== profile.customer.name || phone !== profile.customer.phone || address !== profile.customer.address || notes !== profile.customer.notes)));

  useEffect(() => {
    if (profile?.customer) {
      const c = profile.customer;
      setName(c.name);
      setPhone(c.phone);
      setAddress(c.address);
      setOpeningBalance(String(Math.abs(c.opening_balance)));
      setBalanceDirection(c.opening_balance < 0 ? 'i_owe' : 'owes_me');
      setNotes(c.notes);
    }
  }, [profile]);

  const computeSignedOpening = () => {
    const absAmt = Math.abs(toIntegerPKR(openingBalance));
    return absAmt === 0 ? 0 : balanceDirection === 'owes_me' ? absAmt : -absAmt;
  };

  const performSave = async () => {
    setSaving(true);
    try {
      await customerRepo.update(
        id!,
        { name, phone, address, opening_balance: computeSignedOpening(), notes },
        user
      );
      showToast('Customer updated.');
      setShowSuccess(true);
    } catch (err) {
      setErrors({ form: err instanceof Error ? err.message : 'Failed to update.' });
    } finally {
      setSaving(false);
    }
  };

  const handleSave = async (e: FormEvent) => {
    e.preventDefault();
    const e2: Record<string, string> = {};
    if (!name.trim()) e2.name = 'Name is required.';
    const phoneErr = validatePakistanPhone(phone);
    if (phoneErr) e2.phone = phoneErr;
    if (Object.keys(e2).length) { setErrors(e2); return; }
    setErrors({});

    const hasTransactions = (profile?.recent_bills.length ?? 0) > 0 || (profile?.payments.length ?? 0) > 0;
    const openingChanged = profile?.customer && computeSignedOpening() !== profile.customer.opening_balance;
    if (hasTransactions && openingChanged) {
      setShowOpeningConfirm(true);
      return;
    }

    await performSave();
  };

  const handleDelete = async () => {
    setSaving(true);
    try {
      await customerRepo.softDelete(id!, user);
      navigate('/customers', { replace: true });
    } catch (err) {
      setErrors({ form: err instanceof Error ? err.message : 'Failed to delete.' });
      setSaving(false);
    }
  };

  return (
    <C01_MobileShell showTopAccent={false}>
      <C03_Header title="Edit Customer" backTo={`/customers/${id}`} />
      <form onSubmit={handleSave} className="flex-1 px-4 pb-8 flex flex-col gap-4">
        <C10_FormField label="Name" value={name} onChange={(e) => setName(e.target.value)} error={errors.name} />
        <C10_FormField label="Phone" value={phone} onChange={(e) => setPhone(e.target.value)} placeholder="03XX-XXXXXXX" error={errors.phone} />
        <C10_FormField label="Address" value={address} onChange={(e) => setAddress(e.target.value)} />
        <div className="flex flex-col gap-1.5">
          <C10_FormField label="Opening balance" type="number" min={0} value={openingBalance} onChange={(e) => setOpeningBalance(e.target.value)} />
          <div className="grid grid-cols-2 gap-2" role="group" aria-label="Opening balance direction">
            <button
              type="button"
              onClick={() => setBalanceDirection('owes_me')}
              className={`min-h-[40px] rounded-xl text-[12px] font-semibold border transition-colors ${
                balanceDirection === 'owes_me'
                  ? 'bg-soft border-primary text-primary'
                  : 'bg-surface border-border-subtle text-muted'
              }`}
            >
              Customer owes me
            </button>
            <button
              type="button"
              onClick={() => setBalanceDirection('i_owe')}
              className={`min-h-[40px] rounded-xl text-[12px] font-semibold border transition-colors ${
                balanceDirection === 'i_owe'
                  ? 'bg-soft border-primary text-primary'
                  : 'bg-surface border-border-subtle text-muted'
              }`}
            >
              I owe (Advance)
            </button>
          </div>
          <p className="text-[11px] text-muted">
            Opening balance = what this party owed BEFORE your earliest entry in this app. If you are
            entering full history, enter the amount at the start of that history (often 0), not
            today's balance.
          </p>
        </div>
        <C10_FormField label="Notes (optional)" value={notes} onChange={(e) => setNotes(e.target.value)} />
        {errors.form && <p className="text-[12px] text-danger">{errors.form}</p>}
        <div className="mt-auto grid grid-cols-5 gap-3 pt-2">
          <C11_Button type="button" variant="danger" fullWidth className="col-span-2 !text-[13px]" disabled={saving} onClick={() => setShowDeleteModal(true)}>
            Delete record
          </C11_Button>
          <C11_Button type="submit" fullWidth className="col-span-3" disabled={saving}>
            {saving ? 'Saving...' : 'Save changes'}
          </C11_Button>
        </div>
      </form>
      <S43_DeleteCustomerModal
        open={showDeleteModal}
        entityName={name}
        onConfirm={handleDelete}
        onClose={() => setShowDeleteModal(false)}
      />
      {showOpeningConfirm && (
        <div className="fixed inset-0 z-50 bg-black/40 flex items-center justify-center p-4" role="dialog" aria-modal="true">
          <div className="bg-surface w-full max-w-[360px] rounded-2xl p-5 shadow-xl flex flex-col gap-3">
            <h2 className="text-[16px] font-bold text-deep">Change opening balance?</h2>
            <p className="text-[13px] text-muted">
              This customer already has transactions. Changing the opening balance will recalculate their total receivable.
            </p>
            <div className="grid grid-cols-2 gap-3 pt-1">
              <C11_Button type="button" variant="soft" size="md" onClick={() => setShowOpeningConfirm(false)}>
                Cancel
              </C11_Button>
              <C11_Button
                type="button"
                size="md"
                onClick={async () => {
                  setShowOpeningConfirm(false);
                  await performSave();
                }}
              >
                Confirm
              </C11_Button>
            </div>
          </div>
        </div>
      )}
      <SuccessModal
        open={showSuccess}
        title="Changes saved"
        body="Your record was updated successfully."
        buttonLabel="Done"
        onAction={() => navigate(`/customers/${id}`, { replace: true })}
      />
    </C01_MobileShell>
  );
}
