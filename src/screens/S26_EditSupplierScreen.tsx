import { useEffect, useState, type FormEvent } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import { C01_MobileShell } from '../components/C01_MobileShell';
import { C03_Header } from '../components/C03_Header';
import { C10_FormField } from '../components/C10_FormField';
import { C11_Button } from '../components/C11_Button';
import { useAsyncData } from '../hooks/useAsyncData';
import { useCurrentUser } from '../hooks/useCurrentUser';
import { toIntegerPKR } from '../lib/formatters';
import { validatePakistanPhone } from '../lib/validators';
import { supplierRepo } from '../repositories';
import { S43_DeleteCustomerModal } from './S43_DeleteCustomerModal';
import { SuccessModal } from './SuccessModal';

export function S26_EditSupplierScreen() {
  const { id } = useParams<{ id: string }>();
  const navigate = useNavigate();
  const user = useCurrentUser();
  const { data: profile } = useAsyncData(() => supplierRepo.getByIdWithProfile(id!), [id]);

  const [name, setName] = useState('');
  const [phone, setPhone] = useState('');
  const [address, setAddress] = useState('');
  const [openingBalance, setOpeningBalance] = useState('0');
  const [notes, setNotes] = useState('');
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [saving, setSaving] = useState(false);
  const [showDeleteModal, setShowDeleteModal] = useState(false);
  const [showSuccess, setShowSuccess] = useState(false);

  useEffect(() => {
    if (profile?.supplier) {
      const s = profile.supplier;
      setName(s.name);
      setPhone(s.phone);
      setAddress(s.address);
      setOpeningBalance(String(s.opening_balance));
      setNotes(s.notes);
    }
  }, [profile]);

  const handleSave = async (e: FormEvent) => {
    e.preventDefault();
    const e2: Record<string, string> = {};
    if (!name.trim()) e2.name = 'Name is required.';
    const phoneErr = validatePakistanPhone(phone);
    if (phoneErr) e2.phone = phoneErr;
    if (Object.keys(e2).length) { setErrors(e2); return; }
    setErrors({});
    setSaving(true);
    try {
      await supplierRepo.update(id!, { name, phone, address, opening_balance: toIntegerPKR(openingBalance), notes }, user);
      setShowSuccess(true);
    } catch (err) {
      setErrors({ form: err instanceof Error ? err.message : 'Failed to update.' });
    } finally {
      setSaving(false);
    }
  };

  const handleDelete = async () => {
    setSaving(true);
    try {
      await supplierRepo.softDelete(id!, user);
      navigate('/suppliers', { replace: true });
    } catch (err) {
      setErrors({ form: err instanceof Error ? err.message : 'Failed to delete.' });
      setSaving(false);
    }
  };

  return (
    <C01_MobileShell showTopAccent={false}>
      <C03_Header title="Edit Supplier" backTo={`/suppliers/${id}`} />
      <form onSubmit={handleSave} className="flex-1 px-4 pb-8 flex flex-col gap-4">
        <C10_FormField label="Name" value={name} onChange={(e) => setName(e.target.value)} error={errors.name} />
        <C10_FormField label="Phone" value={phone} onChange={(e) => setPhone(e.target.value)} placeholder="0304-1112233" error={errors.phone} />
        <C10_FormField label="Address" value={address} onChange={(e) => setAddress(e.target.value)} />
        <C10_FormField label="Opening balance (PKR)" type="number" min={0} value={openingBalance} onChange={(e) => setOpeningBalance(e.target.value)} />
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
      <SuccessModal
        open={showSuccess}
        title="Changes saved"
        body="Your record was updated successfully."
        buttonLabel="Done"
        onAction={() => navigate(`/suppliers/${id}`, { replace: true })}
      />
    </C01_MobileShell>
  );
}
