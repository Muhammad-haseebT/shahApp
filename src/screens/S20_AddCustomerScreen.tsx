import { useState, type FormEvent } from 'react';
import { useNavigate } from 'react-router-dom';
import { C01_MobileShell } from '../components/C01_MobileShell';
import { C03_Header } from '../components/C03_Header';
import { C10_FormField } from '../components/C10_FormField';
import { C11_Button } from '../components/C11_Button';
import { useCurrentUser } from '../hooks/useCurrentUser';
import { useUnsavedChanges } from '../hooks/useUnsavedChanges';
import { toIntegerPKR } from '../lib/formatters';
import { validatePakistanPhone } from '../lib/validators';
import { customerRepo } from '../repositories';
import { useUIStore } from '../store/uiStore';

export function S20_AddCustomerScreen() {
  const navigate = useNavigate();
  const user = useCurrentUser();
  const showToast = useUIStore((s) => s.showToast);

  const [name, setName] = useState('');
  const [phone, setPhone] = useState('');
  const [address, setAddress] = useState('');
  const [openingBalance, setOpeningBalance] = useState('0');
  const [balanceDirection, setBalanceDirection] = useState<'owes_me' | 'i_owe'>('owes_me');
  const [notes, setNotes] = useState('');
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [saving, setSaving] = useState(false);
  useUnsavedChanges(Boolean(name.trim() || phone.trim() || address.trim() || notes.trim()));

  const validate = () => {
    const e: Record<string, string> = {};
    if (!name.trim()) e.name = 'Customer name is required.';
    const phoneErr = validatePakistanPhone(phone);
    if (phoneErr) e.phone = phoneErr;
    return e;
  };

  const handleSave = async (e: FormEvent) => {
    e.preventDefault();
    const e2 = validate();
    if (Object.keys(e2).length) { setErrors(e2); return; }
    setSaving(true);
    try {
      const absAmt = Math.abs(toIntegerPKR(openingBalance));
      const signedOpening = absAmt === 0 ? 0 : balanceDirection === 'owes_me' ? absAmt : -absAmt;
      await customerRepo.create({ name, phone, address, opening_balance: signedOpening, notes }, user);
      showToast('Customer saved.');
      navigate('/customers', { replace: true });
    } catch (err) {
      setErrors({ form: err instanceof Error ? err.message : 'Failed to save.' });
    } finally {
      setSaving(false);
    }
  };

  return (
    <C01_MobileShell showTopAccent={false}>
      <C03_Header title="Add Customer" backTo="/customers" />
      <form onSubmit={handleSave} className="flex-1 px-4 pb-8 flex flex-col gap-4">
        <C10_FormField label="Name" value={name} onChange={(e) => setName(e.target.value)} placeholder="Customer name" error={errors.name} />
        <C10_FormField label="Phone" value={phone} onChange={(e) => setPhone(e.target.value)} placeholder="03XX-XXXXXXX" error={errors.phone} />
        <C10_FormField label="Address" value={address} onChange={(e) => setAddress(e.target.value)} placeholder="Address" />
        <div className="flex flex-col gap-1.5">
          <C10_FormField
            label="Opening balance"
            type="number"
            min={0}
            value={openingBalance}
            onChange={(e) => setOpeningBalance(e.target.value)}
          />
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
        <C10_FormField label="Notes (optional)" value={notes} onChange={(e) => setNotes(e.target.value)} placeholder="Notes" />
        {errors.form && <p className="text-[12px] text-danger">{errors.form}</p>}
        <div className="mt-auto pt-2">
          <C11_Button type="submit" disabled={saving}>{saving ? 'Saving...' : 'Save customer'}</C11_Button>
        </div>
      </form>
    </C01_MobileShell>
  );
}
