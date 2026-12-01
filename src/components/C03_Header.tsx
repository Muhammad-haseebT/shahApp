import type { ReactNode } from 'react';
import { useNavigate } from 'react-router-dom';
import { Icon, type IconName } from './Icon';
import { SyncStatusBadge } from './SyncStatusBadge';

interface HeaderProps {
  title: string;
  backTo?: string;
  onBack?: () => void;
  variant?: 'list' | 'detail';
  rightAction?: ReactNode;
  rightIcon?: IconName;
  onRightClick?: () => void;
  rightAriaLabel?: string;
}

export function C03_Header({
  title,
  backTo,
  onBack,
  variant = 'detail',
  rightAction,
  rightIcon = 'settings',
  onRightClick,
  rightAriaLabel = 'Action',
}: HeaderProps) {
  const navigate = useNavigate();

  const handleBack = () => {
    if (onBack) {
      onBack();
    } else if (backTo) {
      navigate(backTo);
    } else {
      navigate(-1);
    }
  };

  return (
    <header className="px-4 pt-4 pb-3 flex items-center justify-between">
      <div className="flex items-center gap-2 min-w-0">
        {variant === 'detail' && (
          <button
            type="button"
            onClick={handleBack}
            aria-label="Go back"
            className="min-w-[44px] min-h-[44px] -ml-1.5 rounded-full flex items-center justify-center text-deep shrink-0 active:scale-95 transition-transform"
          >
            <span className="w-8 h-8 rounded-full bg-soft flex items-center justify-center">
              <Icon name="back" size={18} className="text-deep" />
            </span>
          </button>
        )}
        <h1
          className={`text-deep truncate ${
            variant === 'list' ? 'text-[24px] font-bold leading-tight' : 'text-[20px] font-semibold'
          }`}
        >
          {title}
        </h1>
      </div>

      <div className="flex items-center gap-1.5 shrink-0">
        {variant === 'list' && <SyncStatusBadge />}
        {(rightAction || onRightClick) && (
          <button
            type="button"
            onClick={onRightClick}
            aria-label={rightAriaLabel}
            className="min-w-[44px] min-h-[44px] -mr-1 rounded-full flex items-center justify-center text-primary shrink-0 active:scale-95 transition-transform"
          >
            <span className="w-10 h-10 rounded-full bg-soft flex items-center justify-center">
              {rightAction ?? <Icon name={rightIcon} size={18} className="text-primary" />}
            </span>
          </button>
        )}
      </div>
    </header>
  );
}
