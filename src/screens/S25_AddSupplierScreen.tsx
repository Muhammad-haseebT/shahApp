import { useState, type FormEvent } from 'react';
import { useNavigate } from 'react-router-dom';
import { C01_MobileShell } from '../components/C01_MobileShell';
import { C03_Header } from '../components/C03_Header';
import { C10_FormField } from '../components/C10_FormField';
import { C11_Button } from '../components/C11_Button';
import { useCurrentUser } from '../hooks/useCurrentUser';
import { toIntegerPKR } from '../lib/formatters';
import { validatePakistanPhone } from '../lib/validators';
import { supplierRepo } from '../repositories';
import { useUIStore } from '../store/uiStore';

export function S25_AddSupplierScreen() {
  const navigate = useNavigate();
  const user = useCurrentUser();
  const showToast = useUIStore((s) => s.showToast);
  const [name, setName] = useState('');
  const [phone, setPhone] = useState('');
  const [address, setAddress] = useState('');
  const [openingBalance, setOpeningBalance] = useState('0');
  const [notes, setNotes] = useState('');
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [saving, setSaving] = useState(false);

  const handleSave = async (e: FormEvent) => {
    e.preventDefault();
    const e2: Record<string, string> = {};
    if (!name.trim()) e2.name = 'Supplier name is required.';
    const phoneErr = validatePakistanPhone(phone);
    if (phoneErr) e2.phone = phoneErr;
    if (Object.keys(e2).length) { setErrors(e2); return; }
    setErrors({});
    setSaving(true);
    try {
      await supplierRepo.create({ name, phone, address, opening_balance: toIntegerPKR(openingBalance), notes }, user);
      showToast('Supplier saved.');
      navigate('/suppliers', { replace: true });
    } catch (err) {
      setErrors({ form: err instanceof Error ? err.message : 'Failed to save.' });
    } finally {
      setSaving(false);
    }
  };

  return (
    <C01_MobileShell showTopAccent={false}>
      <C03_Header title="Add Supplier" backTo="/suppliers" />
      <form onSubmit={handleSave} className="flex-1 px-4 pb-8 flex flex-col gap-4">
        <C10_FormField label="Name" value={name} onChange={(e) => setName(e.target.value)} placeholder="City Wholesale Poultry" error={errors.name} />
        <C10_FormField label="Phone" value={phone} onChange={(e) => setPhone(e.target.value)} placeholder="0304-1112233" error={errors.phone} />
        <C10_FormField label="Address" value={address} onChange={(e) => setAddress(e.target.value)} placeholder="Wholesale Market, Lahore" />
        <C10_FormField label="Opening balance (PKR)" type="number" min={0} value={openingBalance} onChange={(e) => setOpeningBalance(e.target.value)} />
        <C10_FormField label="Notes (optional)" value={notes} onChange={(e) => setNotes(e.target.value)} placeholder="Farm white & brown egg supplier" />
        {errors.form && <p className="text-[12px] text-danger">{errors.form}</p>}
        <div className="mt-auto pt-2">
          <C11_Button type="submit" disabled={saving}>{saving ? 'Saving...' : 'Save supplier'}</C11_Button>
        </div>
      </form>
    </C01_MobileShell>
  );
}
