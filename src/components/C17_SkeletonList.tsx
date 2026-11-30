interface SkeletonListProps {
  rows?: number;
}

/** Lightweight loading skeleton for first-load list screens */
export function C17_SkeletonList({ rows = 3 }: SkeletonListProps) {
  return (
    <div className="flex flex-col gap-3" aria-busy="true" aria-label="Loading">
      {Array.from({ length: rows }).map((_, i) => (
        <div
          key={i}
          className="bg-surface rounded-2xl p-3.5 flex items-center gap-3 animate-pulse"
        >
          <div className="w-9 h-9 rounded-full bg-soft shrink-0" />
          <div className="flex-1 flex flex-col gap-2">
            <div className="h-3.5 w-2/3 rounded bg-soft" />
            <div className="h-3 w-1/2 rounded bg-soft" />
          </div>
          <div className="h-4 w-16 rounded bg-soft shrink-0" />
        </div>
      ))}
    </div>
  );
}
