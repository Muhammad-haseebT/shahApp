import { useState } from 'react';
import { formatPKR } from '../lib/formatters';

export interface ChartBar {
  key: string;
  label: string;
  fullLabel: string;
  amount: number;
  highlight?: boolean;
}

interface ReportsBarChartProps {
  bars: ChartBar[];
  emptyText?: string;
}

function formatYAxis(val: number): string {
  if (val === 0) return '0';
  if (val >= 1000000) return `${(val / 1000000).toFixed(1).replace(/\.0$/, '')}M`;
  if (val >= 1000) return `${(val / 1000).toFixed(0)}k`;
  return String(val);
}

export function ReportsBarChart({
  bars,
  emptyText = 'No sales in this period',
}: ReportsBarChartProps) {
  const [selectedIdx, setSelectedIdx] = useState<number | null>(null);

  const hasData = bars.some((b) => b.amount > 0);
  if (!hasData) {
    return (
      <div className="h-36 flex items-center justify-center text-[13px] text-muted bg-app-bg rounded-xl">
        {emptyText}
      </div>
    );
  }

  const maxAmt = Math.max(...bars.map((b) => b.amount), 1);
  const midAmt = Math.round(maxAmt / 2);

  const svgW = 320;
  const svgH = 140;
  const padLeft = 36;
  const padRight = 8;
  const padTop = 10;
  const padBottom = 22;
  const plotW = svgW - padLeft - padRight;
  const plotH = svgH - padTop - padBottom;

  const count = bars.length;
  const step = plotW / Math.max(count, 1);
  const barW = Math.max(4, Math.min(28, step * 0.62));
  const labelEvery = count > 15 ? 5 : 1;

  const activeBar = selectedIdx !== null && bars[selectedIdx] ? bars[selectedIdx] : null;

  return (
    <div className="flex flex-col gap-2">
      {activeBar && (
        <div className="flex items-center justify-between px-3 py-1.5 rounded-lg bg-soft text-[12px]">
          <span className="font-medium text-deep truncate">{activeBar.fullLabel}</span>
          <span className="font-bold text-primary shrink-0">{formatPKR(activeBar.amount)}</span>
        </div>
      )}

      <svg
        viewBox={`0 0 ${svgW} ${svgH}`}
        className="w-full h-36 select-none overflow-visible"
        role="img"
        aria-label="Sales overview chart"
      >
        {/* Y-axis grid lines and labels */}
        {[
          { y: padTop, val: maxAmt },
          { y: padTop + plotH / 2, val: midAmt },
          { y: padTop + plotH, val: 0 },
        ].map((tick, idx) => (
          <g key={idx}>
            <line
              x1={padLeft}
              y1={tick.y}
              x2={svgW - padRight}
              y2={tick.y}
              stroke="#E3EAE5"
              strokeDasharray={idx === 2 ? undefined : '2 2'}
              strokeWidth={1}
            />
            <text
              x={padLeft - 4}
              y={tick.y + 3}
              textAnchor="end"
              fontSize="9"
              fill="#68756D"
            >
              {formatYAxis(tick.val)}
            </text>
          </g>
        ))}

        {/* Bars */}
        {bars.map((bar, i) => {
          const ratio = maxAmt > 0 ? bar.amount / maxAmt : 0;
          const barH = bar.amount > 0 ? Math.max(3, ratio * plotH) : 0;
          const x = padLeft + i * step + (step - barW) / 2;
          const y = padTop + plotH - barH;
          const isSelected = selectedIdx === i;
          const fill = isSelected ? '#105C39' : bar.highlight ? '#167A4A' : '#BFE5CC';

          return (
            <g
              key={bar.key}
              onClick={() => setSelectedIdx(isSelected ? null : i)}
              className="cursor-pointer"
            >
              {/* Invisible tap target */}
              <rect
                x={padLeft + i * step}
                y={padTop}
                width={step}
                height={plotH + padBottom}
                fill="transparent"
              />
              {barH > 0 && (
                <rect
                  x={x}
                  y={y}
                  width={barW}
                  height={barH}
                  rx={Math.min(4, barW / 2)}
                  fill={fill}
                />
              )}
              {(i % labelEvery === 0 || i === count - 1) && (
                <text
                  x={padLeft + i * step + step / 2}
                  y={svgH - 5}
                  textAnchor="middle"
                  fontSize="9"
                  fontWeight={bar.highlight || isSelected ? '700' : '500'}
                  fill={bar.highlight || isSelected ? '#167A4A' : '#68756D'}
                >
                  {bar.label}
                </text>
              )}
            </g>
          );
        })}
      </svg>
    </div>
  );
}
