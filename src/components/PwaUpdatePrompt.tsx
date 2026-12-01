import { useEffect, useRef, useState } from 'react';
import { registerSW } from 'virtual:pwa-register';
import { hasUnsavedChanges } from '../hooks/useUnsavedChanges';
import { useUIStore } from '../store/uiStore';

function hasActiveFormInput(): boolean {
  if (hasUnsavedChanges()) return true;
  if (typeof document === 'undefined') return false;
  const inputs = document.querySelectorAll('form input, form textarea, form select');
  for (const el of inputs) {
    if (el instanceof HTMLInputElement || el instanceof HTMLTextAreaElement) {
      if (el.type === 'hidden' || el.readOnly) continue;
      if (el.value !== el.defaultValue && el.value.trim() !== '') {
        return true;
      }
    }
  }
  return false;
}

export function PwaUpdatePrompt() {
  const [needRefresh, setNeedRefresh] = useState(false);
  const updateFnRef = useRef<((reloadPage?: boolean) => Promise<void>) | null>(null);
  const showToast = useUIStore((s) => s.showToast);

  useEffect(() => {
    if (typeof window === 'undefined' || !('serviceWorker' in navigator)) return;
    try {
      const updateSW = registerSW({
        onNeedRefresh() {
          setNeedRefresh(true);
        },
      });
      updateFnRef.current = updateSW;
    } catch {
      // Ignore SW registration errors in test/non-SW environments
    }
  }, []);

  if (!needRefresh) return null;

  const handleReload = () => {
    if (hasActiveFormInput()) {
      showToast('Save or cancel your open form before reloading.');
      return;
    }
    if (updateFnRef.current) {
      void updateFnRef.current(true);
    } else {
      window.location.reload();
    }
  };

  return (
    <div
      role="status"
      aria-live="polite"
      className="fixed bottom-20 left-1/2 -translate-x-1/2 z-50 w-[calc(100%-2rem)] max-w-[390px] bg-deep text-white rounded-2xl px-4 py-3 shadow-xl flex items-center justify-between gap-3"
    >
      <div className="min-w-0">
        <p className="text-[13px] font-semibold">Update available</p>
        <p className="text-[11px] text-white/80">Reload to get the latest version.</p>
      </div>
      <div className="flex items-center gap-2 shrink-0">
        <button
          type="button"
          onClick={() => setNeedRefresh(false)}
          className="min-h-[34px] px-2.5 rounded-lg text-[12px] text-white/80 hover:text-white"
        >
          Later
        </button>
        <button
          type="button"
          onClick={handleReload}
          className="min-h-[34px] px-3 rounded-lg bg-mint text-deep text-[12px] font-bold"
        >
          Reload
        </button>
      </div>
    </div>
  );
}
