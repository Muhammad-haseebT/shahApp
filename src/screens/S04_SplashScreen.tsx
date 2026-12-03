import { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { C01_MobileShell } from '../components/C01_MobileShell';
import { settingsRepo } from '../repositories';
import { useUIStore } from '../store/uiStore';

export function S04_SplashScreen() {
  const navigate = useNavigate();
  const isLoggedIn = useUIStore((s) => s.isLoggedIn);
  const [progress, setProgress] = useState(25);

  useEffect(() => {
    let active = true;
    const t1 = setTimeout(() => active && setProgress(70), 300);
    const t2 = setTimeout(() => active && setProgress(100), 900);

    const init = async () => {
      try {
        await settingsRepo.initializeWorkspace();
      } finally {
        setTimeout(() => {
          if (!active) return;
          navigate(isLoggedIn ? '/dashboard' : '/login', { replace: true });
        }, 1400);
      }
    };

    void init();

    return () => {
      active = false;
      clearTimeout(t1);
      clearTimeout(t2);
    };
  }, [isLoggedIn, navigate]);

  return (
    <C01_MobileShell showTopAccent={false} bgClassName="bg-deep">
      <div className="relative flex-1 flex flex-col items-center justify-between px-6 py-16 overflow-hidden">
        {/* Decorative circles */}
        <div className="absolute -top-20 -right-20 w-[250px] h-[250px] rounded-full bg-white/10 pointer-events-none" />
        <div className="absolute -bottom-24 -left-20 w-[240px] h-[240px] rounded-full bg-white/10 pointer-events-none" />

        <div />

        {/* Center Logo & Wordmark */}
        <div className="flex flex-col items-center text-center z-10">
          <div className="w-[104px] h-[104px] rounded-[24px] bg-surface flex flex-col items-center justify-center gap-3 shadow-lg">
            <span className="w-[60px] h-2 rounded bg-primary" />
            <span className="w-[60px] h-2 rounded bg-mint" />
            <span className="w-[60px] h-2 rounded bg-mint" />
          </div>

          <h1 className="mt-8 text-[28px] font-bold text-white tracking-tight">Kazmi Eggs</h1>
          <p className="mt-2 text-[14px] text-mint">Your business, clearly managed.</p>
        </div>

        {/* Lower Third Progress */}
        <div className="flex flex-col items-center gap-3 z-10 w-full">
          <div className="w-[130px] h-1.5 rounded-full bg-white/25 overflow-hidden">
            <div
              className="h-full rounded-full bg-mint transition-all duration-500"
              style={{ width: `${progress}%` }}
            />
          </div>
          <p className="text-[12px] text-white/90">Loading your workspace...</p>
        </div>
      </div>
    </C01_MobileShell>
  );
}
