import { useState, type FormEvent } from 'react';
import { C10_FormField } from './C10_FormField';
import { C11_Button } from './C11_Button';
import { getTodayISODate } from '../lib/formatters';

interface StatementRangeModalProps {
  open: boolean;
  partyName: string;
  busy?: boolean;
  onGenerate: (startDate: string, endDate: string, preferShare: boolean) => void;
  onClose: () => void;
}

function getMonthBounds(yearMonth: string): { start: string; end: string } {
  const [yStr, mStr] = yearMonth.split('-');
  const y = Number(yStr);
  const m = Number(mStr);
  const lastDay = new Date(y, m, 0).getDate();
  return {
    start: `${yearMonth}-01`,
    end: `${yearMonth}-${String(lastDay).padStart(2, '0')}`,
  };
}

export function StatementRangeModal({
  open,
  partyName,
  busy = false,
  onGenerate,
  onClose,
}: StatementRangeModalProps) {
  const today = getTodayISODate();
  const initialMonth = today.slice(0, 7);
  const [mode, setMode] = useState<'month' | 'custom'>('month');
  const [month, setMonth] = useState(initialMonth);
  const [startDate, setStartDate] = useState(`${initialMonth}-01`);
  const [endDate, setEndDate] = useState(today);

  if (!open) return null;

  const resolveDates = () => {
    if (mode === 'month') {
      const b = getMonthBounds(month || initialMonth);
      return { start: b.start, end: b.end };
    }
    return {
      start: startDate <= endDate ? startDate : endDate,
      end: startDate <= endDate ? endDate : startDate,
    };
  };

  const handleSubmit = (e: FormEvent, preferShare: boolean) => {
    e.preventDefault();
    const { start, end } = resolveDates();
    onGenerate(start, end, preferShare);
  };

  return (
    <div
      className="fixed inset-0 z-50 bg-black/40 flex items-end sm:items-center justify-center p-4"
      role="dialog"
      aria-modal="true"
      aria-label="Statement period"
    >
      <form
        onSubmit={(e) => handleSubmit(e, false)}
        className="bg-surface w-full max-w-[380px] rounded-2xl p-5 shadow-xl flex flex-col gap-3"
      >
        <h2 className="text-[17px] font-bold text-deep">Statement PDF</h2>
        <p className="text-[12px] text-muted truncate">{partyName}</p>

        <div className="grid grid-cols-2 gap-2">
          <button
            type="button"
            onClick={() => setMode('month')}
            className={`min-h-[40px] rounded-xl text-[12px] font-semibold border ${
              mode === 'month'
                ? 'bg-soft border-primary text-primary'
                : 'bg-surface border-border-subtle text-muted'
            }`}
          >
            Month / Year
          </button>
          <button
            type="button"
            onClick={() => setMode('custom')}
            className={`min-h-[40px] rounded-xl text-[12px] font-semibold border ${
              mode === 'custom'
                ? 'bg-soft border-primary text-primary'
                : 'bg-surface border-border-subtle text-muted'
            }`}
          >
            Custom range
          </button>
        </div>

        {mode === 'month' ? (
          <C10_FormField
            label="Month"
            type="month"
            value={month}
            onChange={(e) => setMonth(e.target.value)}
          />
        ) : (
          <div className="grid grid-cols-2 gap-3">
            <C10_FormField
              label="From"
              type="date"
              value={startDate}
              onChange={(e) => setStartDate(e.target.value)}
            />
            <C10_FormField
              label="To"
              type="date"
              value={endDate}
              onChange={(e) => setEndDate(e.target.value)}
            />
          </div>
        )}

        <div className="grid grid-cols-3 gap-2 pt-2">
          <C11_Button type="button" variant="soft" size="md" onClick={onClose}>
            Cancel
          </C11_Button>
          <C11_Button type="submit" size="md" disabled={busy}>
            {busy ? '...' : 'PDF'}
          </C11_Button>
          <C11_Button
            type="button"
            variant="soft"
            size="md"
            disabled={busy}
            onClick={(e) => handleSubmit(e, true)}
          >
            Share
          </C11_Button>
        </div>
      </form>
    </div>
  );
}
