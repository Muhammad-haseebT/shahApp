import { Icon } from '../components/Icon';

interface Props {
  open: boolean;
  expenseCategory: string;
  onConfirm: () => void;
  onClose: () => void;
}

/** S44 — Void Expense Confirmation modal (soft delete; no restore) */
export function S44_DeleteExpenseModal({ open, expenseCategory, onConfirm, onClose }: Props) {
  if (!open) return null;

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center"
      aria-modal="true"
      role="dialog"
      aria-label="Void expense confirmation"
    >
      <div className="absolute inset-0 bg-black/50" onClick={onClose} aria-hidden="true" />

      <div className="relative z-10 bg-surface rounded-2xl mx-4 w-full max-w-sm p-6 flex flex-col items-center gap-4">
        {/* Alert icon */}
        <div className="w-12 h-12 rounded-full bg-danger-bg flex items-center justify-center">
          <Icon name="warning" size={24} className="text-danger" />
        </div>

        <h2 className="text-[16px] font-semibold text-deep text-center">Void this record?</h2>
        <p className="text-[14px] text-muted text-center">
          Void this {expenseCategory} expense? It will be excluded from totals and reports and cannot be restored.
        </p>

        <div className="grid grid-cols-2 gap-3 w-full mt-2">
          <button
            type="button"
            onClick={onClose}
            className="min-h-[44px] rounded-xl bg-soft text-primary text-[14px] font-semibold"
          >
            Cancel
          </button>
          <button
            type="button"
            onClick={onConfirm}
            className="min-h-[44px] rounded-xl bg-danger text-white text-[14px] font-semibold"
          >
            Void
          </button>
        </div>
      </div>
    </div>
  );
}
