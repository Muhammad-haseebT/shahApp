import { addDaysISODate, getTodayISODate } from './formatters';

/**
 * Entry-date policy for backdated records (Phase 3).
 *
 * Every entry form (sale, purchase, estimate, customer/supplier payment,
 * expense, stock entry) shares one rule set:
 *  - default date is today (Pakistan time, YYYY-MM-DD)
 *  - any past date is allowed back `max_days_back` days (default 1825 ≈ 5 years)
 *  - no future dates
 *
 * The local date itself always comes from formatters.getTodayISODate() so the
 * whole app agrees on "today" around midnight.
 */

const ENTRY_DATE_SETTINGS_KEY = 'egg_khata_entry_date_settings';
export const DEFAULT_MAX_DAYS_BACK = 1825;

let memoryMaxDaysBack = DEFAULT_MAX_DAYS_BACK;

/** How many days back an entry may be dated (default 1825). */
export function getMaxDaysBack(): number {
  if (typeof localStorage === 'undefined' || typeof localStorage.getItem !== 'function') {
    return memoryMaxDaysBack;
  }
  const raw = localStorage.getItem(ENTRY_DATE_SETTINGS_KEY);
  if (!raw) return DEFAULT_MAX_DAYS_BACK;
  try {
    const parsed = JSON.parse(raw) as { max_days_back?: unknown };
    const n = typeof parsed.max_days_back === 'number' ? Math.round(parsed.max_days_back) : NaN;
    return Number.isFinite(n) && n >= 1 ? n : DEFAULT_MAX_DAYS_BACK;
  } catch {
    return DEFAULT_MAX_DAYS_BACK;
  }
}

export function setMaxDaysBack(days: number): void {
  const clean = Math.max(1, Math.round(days) || DEFAULT_MAX_DAYS_BACK);
  memoryMaxDaysBack = clean;
  if (typeof localStorage !== 'undefined' && typeof localStorage.setItem === 'function') {
    localStorage.setItem(ENTRY_DATE_SETTINGS_KEY, JSON.stringify({ max_days_back: clean }));
  }
}

/** Earliest allowed entry date (YYYY-MM-DD), i.e. today minus max days back. */
export function getMinEntryDate(now: Date = new Date()): string {
  return addDaysISODate(getTodayISODate(now), -getMaxDaysBack());
}

/** Latest allowed entry date — today. Entry dates may never be in the future. */
export function getMaxEntryDate(now: Date = new Date()): string {
  return getTodayISODate(now);
}

/** True when the date is before today (Pakistan time). */
export function isBackdated(date: string, now: Date = new Date()): boolean {
  if (!date) return false;
  return date < getTodayISODate(now);
}

export type EntryDateField = 'bill date' | 'due date' | 'estimate date' | 'valid until' | 'payment date' | 'expense date' | 'entry date';

/**
 * Validate an entry date against the policy.
 * Returns an error message, or null when the date is acceptable.
 */
export function validateEntryDate(
  date: string,
  field: EntryDateField = 'entry date',
  now: Date = new Date()
): string | null {
  if (!date) return `Date is required.`;
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) return 'Date must be in YYYY-MM-DD format.';
  if (date > getMaxEntryDate(now)) return `${capitalize(field)} cannot be in the future.`;
  if (date < getMinEntryDate(now)) {
    return `${capitalize(field)} is older than the allowed ${getMaxDaysBack()} days.`;
  }
  return null;
}

/**
 * Validate a date that must not precede another date (due_date >= bill_date, valid_until >= estimate_date).
 * Derived dates such as due_date / valid_until ARE allowed to be in the future —
 * that is their purpose — so only the ordering constraint and the format are checked.
 */
export function validateDateNotBefore(
  date: string,
  other: string,
  field: EntryDateField,
  otherField: EntryDateField
): string | null {
  if (!date || !other) return null;
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) return 'Date must be in YYYY-MM-DD format.';
  if (date < other) {
    return `${capitalize(field)} cannot be before ${otherField}.`;
  }
  return null;
}

/**
 * Validate a derived date (due date, valid until): required, well-formed,
 * and on/after its base date. Future values are fine.
 */
export function validateDerivedDate(
  date: string,
  field: EntryDateField,
  baseDate?: string,
  baseField?: EntryDateField
): string | null {
  if (!date) return `${capitalize(field)} is required.`;
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) return 'Date must be in YYYY-MM-DD format.';
  if (baseDate && baseField) {
    const ordering = validateDateNotBefore(date, baseDate, field, baseField);
    if (ordering) return ordering;
  }
  return null;
}

/** HTML input `min` / `max` attributes for a date field, per the shared policy. */
export function entryDateInputProps(now: Date = new Date()): { min: string; max: string } {
  return { min: getMinEntryDate(now), max: getMaxEntryDate(now) };
}

function capitalize(s: string): string {
  return s.charAt(0).toUpperCase() + s.slice(1);
}
