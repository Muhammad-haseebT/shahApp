import { C11_Button } from './C11_Button';
import { Icon, type IconName } from './Icon';

interface EmptyStateProps {
  title: string;
  description: string;
  icon?: IconName;
  actionLabel?: string;
  onAction?: () => void;
}

export function C16_EmptyState({
  title,
  description,
  icon = 'info',
  actionLabel,
  onAction,
}: EmptyStateProps) {
  return (
    <div className="bg-surface rounded-2xl p-6 shadow-card flex flex-col items-center text-center gap-3 my-4">
      <div className="w-12 h-12 rounded-full bg-soft flex items-center justify-center">
        <Icon name={icon} size={22} className="text-primary" />
      </div>
      <div>
        <p className="text-[16px] font-semibold text-deep">{title}</p>
        <p className="text-[13px] text-muted mt-1">{description}</p>
      </div>
      {actionLabel && onAction && (
        <div className="w-full max-w-[200px] mt-1">
          <C11_Button size="md" onClick={onAction}>
            {actionLabel}
          </C11_Button>
        </div>
      )}
    </div>
  );
}
