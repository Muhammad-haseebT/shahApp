import { useState, type FormEvent } from 'react';
import { useNavigate } from 'react-router-dom';
import { C01_MobileShell } from '../components/C01_MobileShell';
import { C03_Header } from '../components/C03_Header';
import { C10_FormField } from '../components/C10_FormField';
import { C11_Button } from '../components/C11_Button';
import { C13_PickerModal, type PickerOption } from '../components/C13_PickerModal';
import { C15_InfoBanner } from '../components/C15_InfoBanner';
import { useCurrentUser } from '../hooks/useCurrentUser';
import { useUnsavedChanges } from '../hooks/useUnsavedChanges';
import { EXPENSE_CATEGORIES } from '../lib/constants';
import { entryDateInputProps, isBackdated } from '../lib/entryDates';
import { getTodayISODate, toIntegerPKR } from '../lib/formatters';
import { expenseRepo } from '../repositories';
import { useUIStore } from '../store/uiStore';
import type { ExpenseCategory } from '../types/models';

const CATEGORY_OPTIONS: PickerOption[] = EXPENSE_CATEGORIES.map((c) => ({ value: c, label: c }));

export function S30_AddExpenseScreen() {
  const navigate = useNavigate();
  const user = useCurrentUser();
  const showToast = useUIStore((s) => s.showToast);
  const [category, setCategory] = useState<ExpenseCategory>('Rent');
  const [amount, setAmount] = useState('');
  const [date, setDate] = useState(getTodayISODate());
  const [note, setNote] = useState('');
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [saving, setSaving] = useState(false);
  useUnsavedChanges(Boolean(amount.trim() || note.trim()));
  const [pickerOpen, setPickerOpen] = useState(false);

  const performSave = async (andAnother: boolean) => {
    const amtNum = toIntegerPKR(amount);
    if (!amtNum || amtNum <= 0) { setErrors({ amount: 'Enter a valid amount greater than 0.' }); return; }
    setSaving(true);
    try {
      await expenseRepo.create({ category, amount: amtNum, expense_date: date, note }, user);
      if (andAnother) {
        // Stay on the screen: reset amount/note, keep date + category
        showToast('Expense saved. Ready for the next expense.');
        setErrors({});
        setAmount('');
        setNote('');
      } else {
        showToast('Expense saved.');
        navigate('/expenses', { replace: true });
      }
    } catch (err) {
      setErrors({ form: err instanceof Error ? err.message : 'Failed to save.' });
    } finally { setSaving(false); }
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
      <C03_Header title="Add Expense" backTo="/expenses" />
      <form onSubmit={handleSave} className="flex-1 px-4 pb-8 flex flex-col gap-4">
        <C10_FormField label="Category" value={category} onTapSelect={() => setPickerOpen(true)} />
        <C10_FormField label="Amount (PKR)" type="number" min={1} value={amount} onChange={(e) => setAmount(e.target.value)} placeholder="12000" error={errors.amount} />
        {isBackdated(date) && (
          <C15_InfoBanner variant="warning" message={`Backdated entry: ${date}`} />
        )}
        <C10_FormField label="Date" type="date" value={date} onChange={(e) => setDate(e.target.value)} {...entryDateInputProps()} />
        <C10_FormField label="Note (optional)" value={note} onChange={(e) => setNote(e.target.value)} placeholder="Monthly shop rent" />
        {errors.form && <p className="text-[12px] text-danger">{errors.form}</p>}
        <div className="mt-auto pt-2 flex flex-col gap-3">
          <C11_Button type="submit" disabled={saving}>{saving ? 'Saving...' : 'Save expense'}</C11_Button>
          <C11_Button type="button" variant="soft" onClick={handleSaveAndAnother} disabled={saving}>
            {saving ? 'Saving...' : 'Save and add another'}
          </C11_Button>
        </div>
      </form>
      <C13_PickerModal open={pickerOpen} title="Expense Category" options={CATEGORY_OPTIONS} selectedValue={category} onSelect={(o) => setCategory(o.value as ExpenseCategory)} onClose={() => setPickerOpen(false)} />
    </C01_MobileShell>
  );
}
