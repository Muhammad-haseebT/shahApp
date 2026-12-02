import { useEffect, useState, type FormEvent } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import { C01_MobileShell } from '../components/C01_MobileShell';
import { C03_Header } from '../components/C03_Header';
import { C07_StatusChip } from '../components/C07_StatusChip';
import { C10_FormField } from '../components/C10_FormField';
import { C11_Button } from '../components/C11_Button';
import { C13_PickerModal, type PickerOption } from '../components/C13_PickerModal';
import { C15_InfoBanner } from '../components/C15_InfoBanner';
import { C16_EmptyState } from '../components/C16_EmptyState';
import { useAsyncData } from '../hooks/useAsyncData';
import { useCurrentUser } from '../hooks/useCurrentUser';
import { useUnsavedChanges } from '../hooks/useUnsavedChanges';
import { EXPENSE_CATEGORIES } from '../lib/constants';
import { entryDateInputProps } from '../lib/entryDates';
import { formatDisplayDate, formatPKR, toIntegerPKR } from '../lib/formatters';
import { expenseRepo } from '../repositories';
import { useUIStore } from '../store/uiStore';
import type { ExpenseCategory } from '../types/models';
import { S44_DeleteExpenseModal } from './S44_DeleteExpenseModal';

const CATEGORY_OPTIONS: PickerOption[] = EXPENSE_CATEGORIES.map((c) => ({ value: c, label: c }));

export function S31_ExpenseDetailScreen() {
  const { id } = useParams<{ id: string }>();
  const navigate = useNavigate();
  const user = useCurrentUser();
  const showToast = useUIStore((s) => s.showToast);
  const { data: expense, loading } = useAsyncData(() => expenseRepo.getById(id!, true), [id]);
  const [category, setCategory] = useState<ExpenseCategory>('Rent');
  const [amount, setAmount] = useState('');
  const [date, setDate] = useState('');
  const [note, setNote] = useState('');
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [saving, setSaving] = useState(false);
  const [pickerOpen, setPickerOpen] = useState(false);
  const [showDeleteModal, setShowDeleteModal] = useState(false);
  useUnsavedChanges(Boolean(expense && (amount !== String(expense.amount) || note !== expense.note || category !== expense.category)));

  useEffect(() => {
    if (expense) {
      setCategory(expense.category);
      setAmount(String(expense.amount));
      setDate(expense.expense_date);
      setNote(expense.note);
    }
  }, [expense]);

  const handleSave = async (e: FormEvent) => {
    e.preventDefault();
    const amtNum = toIntegerPKR(amount);
    if (!amtNum || amtNum <= 0) { setErrors({ amount: 'Enter a valid amount.' }); return; }
    setSaving(true);
    try {
      await expenseRepo.update(id!, { category, amount: amtNum, expense_date: date, note }, user);
      showToast('Expense updated.');
      navigate('/expenses', { replace: true });
    } catch (err) {
      setErrors({ form: err instanceof Error ? err.message : 'Failed to update.' });
    } finally { setSaving(false); }
  };

  const handleDelete = async () => {
    setSaving(true);
    try {
      await expenseRepo.softDelete(id!, user);
      showToast('Expense voided.');
      navigate('/expenses', { replace: true });
    } catch (err) {
      setErrors({ form: err instanceof Error ? err.message : 'Failed to void.' });
      setSaving(false);
    }
  };

  if (loading) return (
    <C01_MobileShell><C03_Header title="Expense Detail" backTo="/expenses" /><div className="px-4 pt-6 text-sm text-muted">Loading...</div></C01_MobileShell>
  );
  if (!expense) return (
    <C01_MobileShell><C03_Header title="Expense Detail" backTo="/expenses" /><div className="px-4 pt-6"><C16_EmptyState title="Expense not found" description="This record may have been deleted." /></div></C01_MobileShell>
  );

  if (expense.deleted_at !== null) {
    // Voided expense: read-only view, no edit / save / void actions.
    return (
      <C01_MobileShell showTopAccent={false}>
        <C03_Header title="Expense Detail" backTo="/expenses" />
        <div className="flex-1 px-4 pb-8 flex flex-col gap-4">
          <C07_StatusChip status="void" />
          <C15_InfoBanner variant="warning" message="This expense is void. It is excluded from totals and reports." />
          <div className="bg-surface rounded-2xl shadow-card px-4 py-3.5 flex flex-col gap-3">
            <div className="flex items-center justify-between gap-3">
              <span className="text-[12px] text-muted">Category</span>
              <span className="text-[14px] font-semibold text-ink">{expense.category}</span>
            </div>
            <div className="flex items-center justify-between gap-3">
              <span className="text-[12px] text-muted">Amount</span>
              <span className="text-[14px] font-semibold text-ink">{formatPKR(expense.amount)}</span>
            </div>
            <div className="flex items-center justify-between gap-3">
              <span className="text-[12px] text-muted">Date</span>
              <span className="text-[14px] font-semibold text-ink">{formatDisplayDate(expense.expense_date)}</span>
            </div>
            {expense.note && (
              <div className="flex items-center justify-between gap-3">
                <span className="text-[12px] text-muted">Note</span>
                <span className="text-[14px] font-semibold text-ink text-right">{expense.note}</span>
              </div>
            )}
          </div>
        </div>
      </C01_MobileShell>
    );
  }

  return (
    <C01_MobileShell showTopAccent={false}>
      <C03_Header title="Expense Detail" backTo="/expenses" />
      <form onSubmit={handleSave} className="flex-1 px-4 pb-8 flex flex-col gap-4">
        <C10_FormField label="Category" value={category} onTapSelect={() => setPickerOpen(true)} />
        <C10_FormField label="Amount (PKR)" type="number" min={1} value={amount} onChange={(e) => setAmount(e.target.value)} error={errors.amount} />
        <C10_FormField label="Date" type="date" value={date} onChange={(e) => setDate(e.target.value)} {...entryDateInputProps()} />
        <C10_FormField label="Note (optional)" value={note} onChange={(e) => setNote(e.target.value)} />
        {errors.form && <p className="text-[12px] text-danger">{errors.form}</p>}
        <div className="mt-auto grid grid-cols-5 gap-3 pt-2">
          <C11_Button type="button" variant="danger" fullWidth className="col-span-2 !text-[13px]" disabled={saving} onClick={() => setShowDeleteModal(true)}>Void record</C11_Button>
          <C11_Button type="submit" fullWidth className="col-span-3" disabled={saving}>{saving ? 'Saving...' : 'Save changes'}</C11_Button>
        </div>
      </form>
      <C13_PickerModal open={pickerOpen} title="Expense Category" options={CATEGORY_OPTIONS} selectedValue={category} onSelect={(o) => setCategory(o.value as ExpenseCategory)} onClose={() => setPickerOpen(false)} />
      <S44_DeleteExpenseModal
        open={showDeleteModal}
        expenseCategory={category}
        onConfirm={handleDelete}
        onClose={() => setShowDeleteModal(false)}
      />
    </C01_MobileShell>
  );
}
