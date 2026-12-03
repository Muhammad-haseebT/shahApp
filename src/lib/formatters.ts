import { CURRENCY } from './constants';

/** Format integer PKR amount as "PKR 42,500" */
export function formatPKR(amount: number): string {
  const safeInt = Math.round(Number.isFinite(amount) ? amount : 0);
  return `${CURRENCY} ${safeInt.toLocaleString('en-PK')}`;
}

/** Format party balance: negative balance displays as "Advance PKR 2,000", never "-2,000" */
export function formatPartyBalance(balance: number): string {
  const safeInt = Math.round(Number.isFinite(balance) ? balance : 0);
  if (safeInt < 0) return `Advance ${formatPKR(Math.abs(safeInt))}`;
  return formatPKR(safeInt);
}

/** Format statement balance: negative balance displays as "PKR 2,000 (advance)" */
export function formatStatementBalance(balance: number): string {
  const safeInt = Math.round(Number.isFinite(balance) ? balance : 0);
  if (safeInt < 0) return `${formatPKR(Math.abs(safeInt))} (advance)`;
  return formatPKR(safeInt);
}

/** Parse numeric input into integer PKR */
export function toIntegerPKR(value: string | number): number {
  if (typeof value === 'number') {
    return Math.round(Number.isFinite(value) ? value : 0);
  }
  const cleaned = value.replace(/[^0-9.-]/g, '');
  const parsed = Number.parseFloat(cleaned);
  return Number.isFinite(parsed) ? Math.round(parsed) : 0;
}

const PKT_TIMEZONE = 'Asia/Karachi';

/** Format a Date as YYYY-MM-DD in Pakistan Standard Time (Asia/Karachi) */
export function toPKTDateString(date: Date = new Date()): string {
  return new Intl.DateTimeFormat('en-CA', {
    timeZone: PKT_TIMEZONE,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).format(date);
}

/** Today's ISO date string YYYY-MM-DD in Pakistan time */
export function getTodayISODate(now: Date = new Date()): string {
  return toPKTDateString(now);
}

/** Start and end YYYY-MM-DD for a given month (default: current PKT month) */
export function getMonthRangePKT(now: Date = new Date()): { startDate: string; endDate: string } {
  const today = toPKTDateString(now);
  const [y, m] = today.split('-').map(Number);
  const lastDay = new Date(Date.UTC(y, m, 0)).getUTCDate();
  const ym = `${y}-${String(m).padStart(2, '0')}`;
  return {
    startDate: `${ym}-01`,
    endDate: `${ym}-${String(lastDay).padStart(2, '0')}`,
  };
}

/** Add days to an ISO date string YYYY-MM-DD (timezone-independent) */
export function addDaysISODate(isoDate: string, days: number): string {
  const [y, m, d] = isoDate.split('-').map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d + days));
  const year = dt.getUTCFullYear();
  const month = String(dt.getUTCMonth() + 1).padStart(2, '0');
  const day = String(dt.getUTCDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
}

/** Format ISO date/datetime to "24 Nov 2026" */
export function formatDisplayDate(iso: string): string {
  if (!iso) return '';
  const d = new Date(iso.length === 10 ? `${iso}T00:00:00` : iso);
  if (Number.isNaN(d.getTime())) return iso;
  return d.toLocaleDateString('en-GB', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
  });
}

/** Format ISO datetime to "24 Nov 2026 - 10:42 AM" */
export function formatDisplayDateTime(iso: string): string {
  if (!iso) return '';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso;
  const datePart = d.toLocaleDateString('en-GB', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
  });
  const timePart = d.toLocaleTimeString('en-US', {
    hour: '2-digit',
    minute: '2-digit',
    hour12: true,
  });
  return `${datePart} - ${timePart}`;
}

/** Format "TUE - 24 NOV" header pill in Pakistan time */
export function formatHeaderDatePill(date = new Date()): string {
  const weekday = new Intl.DateTimeFormat('en-US', { timeZone: PKT_TIMEZONE, weekday: 'short' })
    .format(date)
    .toUpperCase();
  const day = new Intl.DateTimeFormat('en-US', { timeZone: PKT_TIMEZONE, day: '2-digit' }).format(date);
  const month = new Intl.DateTimeFormat('en-US', { timeZone: PKT_TIMEZONE, month: 'short' })
    .format(date)
    .toUpperCase();
  return `${weekday} - ${day} ${month}`;
}

export function getGreeting(date = new Date()): string {
  const hourStr = new Intl.DateTimeFormat('en-US', {
    timeZone: PKT_TIMEZONE,
    hour: 'numeric',
    hour12: false,
  }).format(date);
  const hour = Number(hourStr) % 24;
  if (hour < 12) return 'Good morning,';
  if (hour < 17) return 'Good afternoon,';
  return 'Good evening,';
}

export function getInitials(name: string): string {
  const parts = name.trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) return '??';
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  return (parts[0][0] + parts[1][0]).toUpperCase();
}

/**
 * Normalize Pakistani mobile numbers from any form (+92, 0092, 92, spaces, dashes,
 * brackets, or leading 3 without 0) into canonical `03XX-XXXXXXX` format.
 */
export function formatPakistanPhone(raw: string): string {
  let digits = raw.replace(/\D/g, '');
  if (digits.startsWith('0092')) digits = '0' + digits.slice(4);
  else if (digits.startsWith('92') && digits.length >= 12) digits = '0' + digits.slice(2);
  else if (digits.startsWith('3') && digits.length === 10) digits = '0' + digits;
  digits = digits.slice(0, 11);
  if (digits.length <= 4) return digits;
  return `${digits.slice(0, 4)}-${digits.slice(4)}`;
}
