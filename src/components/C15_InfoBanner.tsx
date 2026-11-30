import { Icon } from './Icon';

interface InfoBannerProps {
  message: string;
  variant?: 'info' | 'warning';
}

export function C15_InfoBanner({ message, variant = 'info' }: InfoBannerProps) {
  const isWarning = variant === 'warning';
  return (
    <div className={`rounded-xl px-4 py-3 flex items-center gap-3 ${isWarning ? 'bg-amber-50' : 'bg-soft'}`}>
      <span className={`w-6 h-6 rounded-full flex items-center justify-center shrink-0 ${isWarning ? 'bg-amber-100' : 'bg-surface'}`}>
        <Icon name="info" size={14} className={isWarning ? 'text-amber-600' : 'text-primary'} />
      </span>
      <p className={`text-[12px] font-medium leading-snug ${isWarning ? 'text-amber-700' : 'text-primary'}`}>{message}</p>
    </div>
  );
}
