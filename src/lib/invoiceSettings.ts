export interface InvoiceSettings {
  sale_prefix: string;
  sale_padding: number;
  purchase_prefix: string;
  estimate_prefix: string;
  show_previous_balance: boolean;
  estimate_valid_days: number;
}

export const DEFAULT_INVOICE_SETTINGS: InvoiceSettings = {
  sale_prefix: 'INV-',
  sale_padding: 4,
  purchase_prefix: 'PU-',
  estimate_prefix: 'EST-',
  show_previous_balance: true,
  estimate_valid_days: 7,
};

const INVOICE_SETTINGS_KEY = 'egg_khata_invoice_settings';
let memorySettings: InvoiceSettings = { ...DEFAULT_INVOICE_SETTINGS };

export function getInvoiceSettings(): InvoiceSettings {
  if (typeof localStorage === 'undefined' || typeof localStorage.getItem !== 'function') {
    return { ...memorySettings };
  }
  const raw = localStorage.getItem(INVOICE_SETTINGS_KEY);
  if (!raw) return { ...DEFAULT_INVOICE_SETTINGS };
  try {
    const parsed = JSON.parse(raw) as Partial<InvoiceSettings>;
    return {
      sale_prefix: parsed.sale_prefix ?? DEFAULT_INVOICE_SETTINGS.sale_prefix,
      sale_padding:
        typeof parsed.sale_padding === 'number' && parsed.sale_padding >= 1 && parsed.sale_padding <= 8
          ? Math.round(parsed.sale_padding)
          : DEFAULT_INVOICE_SETTINGS.sale_padding,
      purchase_prefix: parsed.purchase_prefix ?? DEFAULT_INVOICE_SETTINGS.purchase_prefix,
      estimate_prefix: parsed.estimate_prefix ?? DEFAULT_INVOICE_SETTINGS.estimate_prefix,
      show_previous_balance:
        typeof parsed.show_previous_balance === 'boolean'
          ? parsed.show_previous_balance
          : DEFAULT_INVOICE_SETTINGS.show_previous_balance,
      estimate_valid_days:
        typeof parsed.estimate_valid_days === 'number' && parsed.estimate_valid_days >= 1
          ? Math.round(parsed.estimate_valid_days)
          : DEFAULT_INVOICE_SETTINGS.estimate_valid_days,
    };
  } catch {
    return { ...DEFAULT_INVOICE_SETTINGS };
  }
}

export function setInvoiceSettings(next: InvoiceSettings): void {
  const clean: InvoiceSettings = {
    sale_prefix: next.sale_prefix.trim() || DEFAULT_INVOICE_SETTINGS.sale_prefix,
    sale_padding: Math.max(1, Math.min(8, Math.round(next.sale_padding || 4))),
    purchase_prefix: next.purchase_prefix.trim() || DEFAULT_INVOICE_SETTINGS.purchase_prefix,
    estimate_prefix: (next.estimate_prefix ?? '').trim() || DEFAULT_INVOICE_SETTINGS.estimate_prefix,
    show_previous_balance: Boolean(next.show_previous_balance),
    estimate_valid_days: Math.max(1, Math.round(next.estimate_valid_days || 7)),
  };
  memorySettings = clean;
  if (typeof localStorage !== 'undefined' && typeof localStorage.setItem === 'function') {
    localStorage.setItem(INVOICE_SETTINGS_KEY, JSON.stringify(clean));
  }
}

export function formatBillNumber(prefix: string, seq: number, padding = 4): string {
  return `${prefix}${String(Math.max(1, Math.round(seq))).padStart(padding, '0')}`;
}
