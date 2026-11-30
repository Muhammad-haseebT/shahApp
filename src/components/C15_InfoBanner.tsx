import { Icon } from './Icon';

interface InfoBannerProps {
  message: string;
}

export function C15_InfoBanner({ message }: InfoBannerProps) {
  return (
    <div className="bg-soft rounded-xl px-4 py-3 flex items-center gap-3">
      <span className="w-6 h-6 rounded-full bg-surface flex items-center justify-center shrink-0">
        <Icon name="info" size={14} className="text-primary" />
      </span>
      <p className="text-[12px] text-primary font-medium leading-snug">{message}</p>
    </div>
  );
}
