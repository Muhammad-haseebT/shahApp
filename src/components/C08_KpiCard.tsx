import { Icon, type IconName } from './Icon';

interface KpiCardProps {
  label: string;
  value: string;
  subtitle?: string;
  accent?: 'primary' | 'warning' | 'danger';
  icon?: IconName;
  progressRatio?: number;
  onClick?: () => void;
}

const ACCENT_STYLES = {
  primary: {
    bar: 'bg-primary',
    text: 'text-primary',
    iconBg: 'bg-soft',
    iconColor: 'text-primary',
    progress: 'bg-primary',
  },
  warning: {
    bar: 'bg-warning',
    text: 'text-warning',
    iconBg: 'bg-warning-bg',
    iconColor: 'text-warning',
    progress: 'bg-warning',
  },
  danger: {
    bar: 'bg-danger',
    text: 'text-danger',
    iconBg: 'bg-danger-bg',
    iconColor: 'text-danger',
    progress: 'bg-danger',
  },
};

export function C08_KpiCard({
  label,
  value,
  subtitle,
  accent = 'primary',
  icon = 'sales',
  progressRatio,
  onClick,
}: KpiCardProps) {
  const s = ACCENT_STYLES[accent];

  return (
    <button
      type="button"
      onClick={onClick}
      className="relative w-full text-left bg-surface rounded-2xl p-3.5 shadow-card overflow-hidden flex flex-col justify-between min-h-[87px] active:scale-[0.99] transition-transform"
    >
      <span className={`absolute left-0 top-0 bottom-0 w-1 ${s.bar}`} />

      <div className="flex items-start justify-between gap-2 pl-1.5">
        <span className="text-[12px] text-muted leading-snug">{label}</span>
        <span className={`w-8 h-8 rounded-full ${s.iconBg} flex items-center justify-center shrink-0`}>
          <Icon name={icon} size={16} className={s.iconColor} />
        </span>
      </div>

      <div className={`pl-1.5 mt-1 text-[20px] font-bold leading-tight ${s.text}`}>
        {value}
      </div>

      {subtitle && (
        <div className="pl-1.5 mt-0.5 text-[11px] text-muted leading-snug">
          {subtitle}
        </div>
      )}

      {typeof progressRatio === 'number' && (
        <div className="pl-1.5 mt-2.5">
          <div className="w-full h-3 rounded-full bg-app-bg overflow-hidden">
            <div
              className={`h-full rounded-full ${s.progress} transition-all`}
              style={{ width: `${Math.round(Math.max(0, Math.min(1, progressRatio)) * 100)}%` }}
            />
          </div>
        </div>
      )}
    </button>
  );
}
