import { getBusinessProfile } from './businessProfile';
import { formatQty } from './eggUnits';
import { formatPKR } from './formatters';

/**
 * WhatsApp helpers (Phase 4.2) — wa.me deep links only.
 * No WhatsApp SDK, no network calls: we just build a link and open it.
 */

/**
 * Normalize a Pakistani mobile number to wa.me digits (923001234567).
 * Accepts the app's stored format `03XX-XXXXXXX`, bare `03001234567`,
 * `+92 3XX-XXXXXXX`, `923XXXXXXXXX`, or `3XXXXXXXXX`.
 * Returns null when the number cannot be a Pakistani mobile.
 */
export function normalizeWaPhone(phone: string): string | null {
  const raw = (phone ?? '').trim();
  if (!raw) return null;
  const digits = raw.replace(/[^\d]/g, ''); // drops +, spaces, dashes
  if (/^03\d{9}$/.test(digits)) return `92${digits.slice(1)}`; // 03001234567
  if (/^923\d{9}$/.test(digits)) return digits; // 923001234567
  if (/^3\d{9}$/.test(digits)) return `92${digits}`; // 3001234567
  return null;
}

/**
 * Build a wa.me link. With a phone: opens that chat pre-filled.
 * Without: opens WhatsApp's chat picker pre-filled (share to any chat).
 */
export function waMeLink(text: string, phone?: string | null): string {
  const encoded = encodeURIComponent(text);
  const digits = phone ? normalizeWaPhone(phone) : null;
  return digits ? `https://wa.me/${digits}?text=${encoded}` : `https://wa.me/?text=${encoded}`;
}

/** Open the link in a new tab/window. Returns false where window.open is unavailable. */
export function openWhatsApp(text: string, phone?: string | null): boolean {
  if (typeof window === 'undefined' || typeof window.open !== 'function') return false;
  window.open(waMeLink(text, phone), '_blank', 'noopener,noreferrer');
  return true;
}

/* ------------------------------------------------------------------ */
/* Balance reminder templates (editable in Settings)                  */
/* ------------------------------------------------------------------ */

export type ReminderLanguage = 'en' | 'ur';

export interface ReminderSettings {
  /** Which template is used by one-tap reminders. */
  language: ReminderLanguage;
  /** English template. */
  en: string;
  /** Roman Urdu template. */
  ur: string;
}

/** Placeholders supported in both templates: {name} {amount} {business} */
export const REMINDER_TOKENS = ['{name}', '{amount}', '{business}'] as const;

export const DEFAULT_REMINDER_SETTINGS: ReminderSettings = {
  // {amount} already renders as "PKR 42,500" — do not prefix PKR again.
  language: 'ur',
  en: 'Assalam-o-Alaikum {name}, this is a friendly reminder from {business}. Your outstanding balance is {amount}. Kindly clear it at your earliest. Thank you.',
  ur: 'Assalam-o-Alaikum {name}! {business} ki taraf se aap ko yaad dhwani hai ke aapka baqaya balance {amount} hai. Baraye meherbani jald ada kar dein. Shukriya.',
};

const REMINDER_KEY = 'egg_khata_reminder_settings';
let memorySettings: ReminderSettings = { ...DEFAULT_REMINDER_SETTINGS };

export function getReminderSettings(): ReminderSettings {
  if (typeof localStorage === 'undefined' || typeof localStorage.getItem !== 'function') {
    return { ...memorySettings };
  }
  const raw = localStorage.getItem(REMINDER_KEY);
  if (!raw) return { ...memorySettings };
  try {
    const parsed = JSON.parse(raw) as Partial<ReminderSettings>;
    return {
      language: parsed.language === 'en' || parsed.language === 'ur' ? parsed.language : DEFAULT_REMINDER_SETTINGS.language,
      en: parsed.en?.trim() || DEFAULT_REMINDER_SETTINGS.en,
      ur: parsed.ur?.trim() || DEFAULT_REMINDER_SETTINGS.ur,
    };
  } catch {
    return { ...DEFAULT_REMINDER_SETTINGS };
  }
}

export function setReminderSettings(settings: ReminderSettings): void {
  const clean: ReminderSettings = {
    language: settings.language === 'en' || settings.language === 'ur' ? settings.language : 'ur',
    en: settings.en.trim() || DEFAULT_REMINDER_SETTINGS.en,
    ur: settings.ur.trim() || DEFAULT_REMINDER_SETTINGS.ur,
  };
  memorySettings = clean;
  if (typeof localStorage !== 'undefined' && typeof localStorage.setItem === 'function') {
    localStorage.setItem(REMINDER_KEY, JSON.stringify(clean));
  }
}

export function resetReminderSettings(): void {
  memorySettings = { ...DEFAULT_REMINDER_SETTINGS };
  if (typeof localStorage !== 'undefined' && typeof localStorage.removeItem === 'function') {
    localStorage.removeItem(REMINDER_KEY);
  }
}

/** Substitute {name}, {amount}, {business} into a template. Unknown tokens stay as-is. */
export function renderReminderMessage(
  template: string,
  vars: { name: string; amount: string; business: string }
): string {
  return template
    .replace(/\{name\}/g, vars.name)
    .replace(/\{amount\}/g, vars.amount)
    .replace(/\{business\}/g, vars.business);
}

/** One-tap balance reminder message in the user's active language. */
export function buildBalanceReminder(
  party: { name: string; balance: number },
  settings: ReminderSettings = getReminderSettings()
): string {
  const template = settings.language === 'en' ? settings.en : settings.ur;
  return renderReminderMessage(template, {
    name: party.name,
    amount: formatPKR(Math.abs(party.balance)),
    business: getBusinessProfile().business_name,
  });
}

export type ReminderOutcome = 'opened' | 'no_phone' | 'blocked';

/**
 * Open WhatsApp with the balance reminder for a party.
 * Returns 'no_phone' when the stored number cannot be a Pakistani mobile,
 * 'blocked' when the browser refused to open the link.
 */
export function openBalanceReminder(party: {
  name: string;
  phone: string;
  balance: number;
}): ReminderOutcome {
  if (!normalizeWaPhone(party.phone)) return 'no_phone';
  if (!openWhatsApp(buildBalanceReminder(party), party.phone)) return 'blocked';
  return 'opened';
}

/* ------------------------------------------------------------------ */
/* Document share text                                                 */
/* ------------------------------------------------------------------ */

export interface InvoiceShareInput {
  business: string;
  docLabel: string; // 'Invoice' | 'Estimate'
  docNo: string;
  date: string; // YYYY-MM-DD
  partyName?: string;
  lines?: Array<{
    product_name: string;
    quantity: number;
    unit: string;
    rate: number;
    line_total: number;
  }>;
  total: number;
  paid?: number;
  balance?: number;
}

/** Short plain-text summary for sharing a bill/estimate on WhatsApp. */
export function buildInvoiceShareText(i: InvoiceShareInput): string {
  const out = [
    `${i.business}`,
    `${i.docLabel}: ${i.docNo}`,
    `Date: ${i.date}`,
  ];
  if (i.partyName) out.push(`Party: ${i.partyName}`);
  if (i.lines?.length) {
    for (const l of i.lines) {
      out.push(`${l.product_name} - ${formatQty(l.quantity, l.unit)} @ ${formatPKR(l.rate)} = ${formatPKR(l.line_total)}`);
    }
  }
  out.push(`Total: ${formatPKR(i.total)}`);
  if (typeof i.paid === 'number') out.push(`Paid: ${formatPKR(i.paid)}`);
  if (typeof i.balance === 'number' && i.balance > 0) out.push(`Balance due: ${formatPKR(i.balance)}`);
  return out.join('\n');
}
