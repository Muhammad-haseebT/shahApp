import { C07_StatusChip, type ChipStatus } from './C07_StatusChip';
import { Icon, type IconName } from './Icon';

interface RecordCardProps {
  title: string;
  subtitle: string;
  rightAmount: string;
  status?: ChipStatus;
  tint?: 'success' | 'warning' | 'danger' | 'neutral';
  icon?: IconName;
  amountColor?: 'primary' | 'warning' | 'danger';
  progressRatio?: number;
  onClick?: () => void;
  /** Optional trailing button rendered beside the card (kept OUTSIDE the card button). */
  trailingAction?: {
    icon: IconName;
    ariaLabel: string;
    onClick: () => void;
  };
}

const TINT_MAP = {
  success: { circle: 'bg-soft', icon: 'text-primary' },
  warning: { circle: 'bg-warning-bg', icon: 'text-warning' },
  danger: { circle: 'bg-danger-bg', icon: 'text-danger' },
  neutral: { circle: 'bg-soft', icon: 'text-primary' },
};

const AMOUNT_COLOR = {
  primary: 'text-primary',
  warning: 'text-warning',
  danger: 'text-danger',
};

export function C09_RecordCard({
  title,
  subtitle,
  rightAmount,
  status,
  tint = 'success',
  icon = 'sale',
  amountColor = 'primary',
  progressRatio,
  onClick,
  trailingAction,
}: RecordCardProps) {
  const t = TINT_MAP[tint];

  return (
    <div className="w-full bg-surface rounded-2xl px-4 py-3.5 shadow-card flex items-center gap-2">
      <button
        type="button"
        onClick={onClick}
        className="flex-1 min-w-0 text-left flex flex-col gap-2 active:scale-[0.99] transition-transform"
      >
        <div className="flex items-center justify-between gap-3 w-full">
          <div className="flex items-center gap-3 min-w-0">
            <div className={`w-10 h-10 rounded-full ${t.circle} flex items-center justify-center shrink-0`}>
              <Icon name={icon} size={18} className={t.icon} />
            </div>
            <div className="min-w-0">
              <p className="text-[14px] font-semibold text-ink truncate">{title}</p>
              <p className="text-[12px] text-muted truncate mt-0.5">{subtitle}</p>
            </div>
          </div>

          <div className="flex flex-col items-end shrink-0 gap-1">
            <span className={`text-[14px] font-bold whitespace-nowrap ${AMOUNT_COLOR[amountColor]}`}>
              {rightAmount}
            </span>
            {status && <C07_StatusChip status={status} />}
          </div>
        </div>

        {typeof progressRatio === 'number' && (
          <div className="pl-[52px] pr-1">
            <div className="w-full h-1.5 rounded-full bg-border-subtle overflow-hidden">
              <div
                className="h-full rounded-full bg-warning"
                style={{ width: `${Math.round(Math.max(0, Math.min(1, progressRatio)) * 100)}%` }}
              />
            </div>
          </div>
        )}
      </button>

      {/* Separate button — must stay OUTSIDE the card button to avoid nested buttons */}
      {trailingAction && (
        <button
          type="button"
          aria-label={trailingAction.ariaLabel}
          onClick={trailingAction.onClick}
          className="w-10 h-10 rounded-full bg-soft flex items-center justify-center shrink-0 active:scale-95 transition-transform"
        >
          <Icon name={trailingAction.icon} size={18} className="text-primary" />
        </button>
      )}
    </div>
  );
}
