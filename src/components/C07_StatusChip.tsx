export type ChipStatus = 'paid' | 'partial' | 'unpaid' | 'overdue' | 'low_stock' | 'advance' | 'void';

const STATUS_MAP: Record<
  ChipStatus,
  { label: string; bg: string; text: string; dot: string }
> = {
  paid: { label: 'Paid', bg: 'bg-success-bg', text: 'text-success', dot: 'bg-success' },
  advance: { label: 'Advance', bg: 'bg-success-bg', text: 'text-success', dot: 'bg-success' },
  partial: { label: 'Partial', bg: 'bg-warning-bg', text: 'text-warning', dot: 'bg-warning' },
  unpaid: { label: 'Unpaid', bg: 'bg-danger-bg', text: 'text-danger', dot: 'bg-danger' },
  overdue: { label: 'Overdue', bg: 'bg-danger-bg', text: 'text-danger', dot: 'bg-danger' },
  low_stock: { label: 'Low Stock', bg: 'bg-warning-bg', text: 'text-warning', dot: 'bg-warning' },
  void: { label: 'Void', bg: 'bg-border-subtle', text: 'text-muted', dot: 'bg-muted' },
};

interface StatusChipProps {
  status: ChipStatus;
}

export function C07_StatusChip({ status }: StatusChipProps) {
  const cfg = STATUS_MAP[status];
  return (
    <span
      className={`inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full text-[11px] font-semibold whitespace-nowrap ${cfg.bg} ${cfg.text}`}
    >
      <span className={`w-1.5 h-1.5 rounded-full ${cfg.dot}`} />
      <span>{cfg.label}</span>
    </span>
  );
}
