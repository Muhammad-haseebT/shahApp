import { Icon, type IconName } from './Icon';

interface FilterChipProps {
  label: string;
  active?: boolean;
  dotColor?: 'primary' | 'warning' | 'danger';
  icon?: IconName;
  onClick?: () => void;
}

export function C05_FilterChip({
  label,
  active = false,
  dotColor = 'primary',
  icon = 'filter',
  onClick,
}: FilterChipProps) {
  const iconClass =
    dotColor === 'warning'
      ? 'text-warning'
      : dotColor === 'danger'
        ? 'text-danger'
        : 'text-primary';

  return (
    <button
      type="button"
      onClick={onClick}
      aria-pressed={active}
      className={`inline-flex items-center gap-1.5 px-3.5 min-h-[44px] py-2 rounded-full border text-xs font-semibold whitespace-nowrap transition-colors ${
        active
          ? 'bg-soft border-primary text-deep'
          : 'bg-surface border-border-subtle text-ink'
      }`}
    >
      <Icon name={icon} size={13} className={iconClass} />
      <span>{label}</span>
    </button>
  );
}
