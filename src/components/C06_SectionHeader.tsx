interface SectionHeaderProps {
  title: string;
}

export function C06_SectionHeader({ title }: SectionHeaderProps) {
  return (
    <div className="flex items-center gap-2.5">
      <span className="w-1 h-[18px] rounded-full bg-primary shrink-0" />
      <h2 className="text-[16px] font-semibold text-ink">{title}</h2>
    </div>
  );
}
