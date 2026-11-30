interface SummaryRow {
  label: string;
  value: string;
  tone?: 'primary' | 'warning' | 'danger' | 'ink';
}

interface SummaryCardProps {
  rows: SummaryRow[];
}

const TONE_CLASS = {
  primary: 'text-primary',
  warning: 'text-warning',
  danger: 'text-danger',
  ink: 'text-ink',
};

export function C14_SummaryCard({ rows }: SummaryCardProps) {
  return (
    <div className="bg-surface rounded-2xl p-4 shadow-card flex flex-col gap-2.5">
      {rows.map((r) => (
        <div key={r.label} className="flex items-center justify-between text-[14px]">
          <span className="text-muted">{r.label}</span>
          <span className={`font-bold text-[16px] ${TONE_CLASS[r.tone ?? 'primary']}`}>
            {r.value}
          </span>
        </div>
      ))}
    </div>
  );
}
