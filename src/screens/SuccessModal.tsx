import { Icon } from '../components/Icon';

interface SuccessModalProps {
  open: boolean;
  title: string;
  body: string;
  buttonLabel: string;
  onAction: () => void;
}

/**
 * Shared success modal shell for S46/S47/S48/S49.
 * Spec: white card over dim scrim, mint check icon, title, body, single green button.
 */
export function SuccessModal({ open, title, body, buttonLabel, onAction }: SuccessModalProps) {
  if (!open) return null;

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center"
      aria-modal="true"
      role="dialog"
      aria-label={title}
    >
      {/* Dim scrim — spec: #747F7A bands */}
      <div className="absolute inset-0 bg-[#747F7A]/80" aria-hidden="true" />

      {/* Dialog card */}
      <div className="relative z-10 bg-surface rounded-2xl mx-4 w-full max-w-sm p-6 flex flex-col items-center gap-4">
        {/* Mint check icon circle */}
        <div className="w-20 h-20 rounded-full bg-soft flex items-center justify-center">
          <Icon name="success" size={36} className="text-primary" />
        </div>

        <h2 className="text-[16px] font-semibold text-deep text-center">{title}</h2>
        <p className="text-[14px] text-muted text-center">{body}</p>

        <button
          type="button"
          onClick={onAction}
          className="mt-2 w-full min-h-[44px] bg-primary text-white text-[16px] font-semibold rounded-xl py-3"
        >
          {buttonLabel}
        </button>
      </div>
    </div>
  );
}
