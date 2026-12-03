import { useNavigate } from 'react-router-dom';
import { signOutSupabaseSession } from '../lib/authSession';
import { useUIStore } from '../store/uiStore';

interface Props {
  open: boolean;
  onClose: () => void;
}

export function S45_LogoutConfirmModal({ open, onClose }: Props) {
  const navigate = useNavigate();
  const setLoggedIn = useUIStore((s) => s.setLoggedIn);

  if (!open) return null;

  const handleLogout = async () => {
    await signOutSupabaseSession();
    setLoggedIn(false);
    navigate('/login', { replace: true });
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center"
      aria-modal="true"
      role="dialog"
      aria-label="Logout confirmation"
    >
      {/* Scrim */}
      <div
        className="absolute inset-0 bg-black/50"
        onClick={onClose}
        aria-hidden="true"
      />

      {/* Dialog card */}
      <div className="relative z-10 bg-surface rounded-2xl mx-4 w-full max-w-sm p-6 flex flex-col items-center gap-4">
        <h2 className="text-[16px] font-semibold text-deep text-center">
          Log out of Kazmi Eggs?
        </h2>
        <p className="text-[14px] text-muted text-center">
          You will need to sign in again to continue.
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
            onClick={handleLogout}
            className="min-h-[44px] rounded-xl bg-primary text-white text-[14px] font-semibold"
          >
            Log out
          </button>
        </div>
      </div>
    </div>
  );
}
