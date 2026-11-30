import type { ReactNode } from 'react';
import { useUIStore } from '../store/uiStore';

interface MobileShellProps {
  children: ReactNode;
  showTopAccent?: boolean;
  bgClassName?: string;
}

export function C01_MobileShell({
  children,
  showTopAccent = true,
  bgClassName = 'bg-app-bg',
}: MobileShellProps) {
  const toastMessage = useUIStore((s) => s.toastMessage);

  return (
    <div className="min-h-dvh w-full flex justify-center bg-[#E3EAE5]/60">
      <div
        className={`relative w-full max-w-[430px] min-h-dvh ${bgClassName} flex flex-col shadow-xl overflow-x-hidden`}
      >
        {showTopAccent && <div className="h-[3px] w-full bg-primary shrink-0" />}
        <div className="flex-1 flex flex-col relative">{children}</div>

        {toastMessage && (
          <div className="fixed bottom-20 left-1/2 -translate-x-1/2 z-50 w-[90%] max-w-[390px] pointer-events-none">
            <div className="bg-deep text-white text-xs font-semibold px-4 py-3 rounded-xl shadow-lg text-center">
              {toastMessage}
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
