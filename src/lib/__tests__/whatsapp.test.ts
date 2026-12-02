// @vitest-environment jsdom
import { beforeEach, describe, expect, it, vi } from 'vitest';
import {
  buildBalanceReminder,
  buildInvoiceShareText,
  DEFAULT_REMINDER_SETTINGS,
  getReminderSettings,
  normalizeWaPhone,
  openWhatsApp,
  renderReminderMessage,
  resetReminderSettings,
  setReminderSettings,
  waMeLink,
} from '../whatsapp';

describe('Phase 4.2 — whatsapp.ts', () => {
  beforeEach(() => {
    // Node's experimental global localStorage is methodless — install an in-memory one,
    // same pattern as syncEngine.test.ts.
    const mem = new Map<string, string>();
    Object.defineProperty(globalThis, 'localStorage', {
      configurable: true,
      value: {
        getItem: (k: string) => mem.get(k) ?? null,
        setItem: (k: string, v: string) => {
          mem.set(k, v);
        },
        removeItem: (k: string) => {
          mem.delete(k);
        },
        clear: () => {
          mem.clear();
        },
      },
    });
    resetReminderSettings();
  });

  describe('normalizeWaPhone', () => {
    it('accepts the stored app format 03XX-XXXXXXX', () => {
      expect(normalizeWaPhone('0300-1234567')).toBe('923001234567');
      expect(normalizeWaPhone('0348-1512963')).toBe('923481512963');
    });

    it('accepts bare, plus-prefixed and 92-prefixed variants', () => {
      expect(normalizeWaPhone('03001234567')).toBe('923001234567');
      expect(normalizeWaPhone('+92 300 1234567')).toBe('923001234567');
      expect(normalizeWaPhone('+92-300-1234567')).toBe('923001234567');
      expect(normalizeWaPhone('923001234567')).toBe('923001234567');
      expect(normalizeWaPhone('3001234567')).toBe('923001234567');
    });

    it('rejects empty, non-Pakistani and malformed numbers', () => {
      expect(normalizeWaPhone('')).toBeNull();
      expect(normalizeWaPhone('   ')).toBeNull();
      expect(normalizeWaPhone('0300-123')).toBeNull();
      expect(normalizeWaPhone('12345')).toBeNull();
      expect(normalizeWaPhone('04001234567')).toBeNull();
      expect(normalizeWaPhone('abc')).toBeNull();
      expect(normalizeWaPhone('03001234567890')).toBeNull();
    });
  });

  describe('waMeLink / openWhatsApp', () => {
    it('builds a direct chat link when the phone is valid', () => {
      const link = waMeLink('Hello', '0300-1234567');
      expect(link).toBe('https://wa.me/923001234567?text=Hello');
    });

    it('URL-encodes the message', () => {
      const link = waMeLink('Balance: PKR 1,000\nThank you!');
      expect(link.startsWith('https://wa.me/?text=')).toBe(true);
      expect(link).toContain(encodeURIComponent('Balance: PKR 1,000\nThank you!'));
      expect(link).not.toContain(' ');
    });

    it('falls back to the chat picker when the phone is missing or invalid', () => {
      expect(waMeLink('Hi', '')).toBe(`https://wa.me/?text=${encodeURIComponent('Hi')}`);
      expect(waMeLink('Hi', 'not-a-phone')).toBe(`https://wa.me/?text=${encodeURIComponent('Hi')}`);
    });

    it('opens the link via window.open', () => {
      const spy = vi.spyOn(window, 'open').mockReturnValue(null);
      expect(openWhatsApp('Test msg', '0300-1234567')).toBe(true);
      expect(spy).toHaveBeenCalledWith(
        'https://wa.me/923001234567?text=Test%20msg',
        '_blank',
        'noopener,noreferrer'
      );
      spy.mockRestore();
    });
  });

  describe('reminder templates', () => {
    it('substitutes {name}, {amount} and {business}', () => {
      const out = renderReminderMessage('Salam {name}, owe {amount} to {business}.', {
        name: 'Ali',
        amount: 'PKR 5,000',
        business: 'Kazmi Eggs',
      });
      expect(out).toBe('Salam Ali, owe PKR 5,000 to Kazmi Eggs.');
    });

    it('leaves unknown tokens untouched', () => {
      expect(renderReminderMessage('{name} {unknown}', { name: 'A', amount: '', business: '' })).toBe(
        'A {unknown}'
      );
    });

    it('defaults to Roman Urdu, round-trips through settings, falls back on garbage', () => {
      expect(getReminderSettings()).toEqual(DEFAULT_REMINDER_SETTINGS);
      expect(DEFAULT_REMINDER_SETTINGS.language).toBe('ur');

      setReminderSettings({ language: 'en', en: 'EN {amount}', ur: 'UR {amount}' });
      expect(getReminderSettings()).toEqual({ language: 'en', en: 'EN {amount}', ur: 'UR {amount}' });

      localStorage.setItem('egg_khata_reminder_settings', '{not json');
      expect(getReminderSettings()).toEqual(DEFAULT_REMINDER_SETTINGS);
    });

    it('builds the reminder in the active language with formatted amount and business name', () => {
      const ur = buildBalanceReminder({ name: 'Allah Ditta', balance: 42500 });
      expect(ur).toContain('Allah Ditta');
      expect(ur).toContain('PKR 42,500');
      expect(ur).toContain('Kazmi Eggs Traders'); // default business profile
      expect(ur).toBe(getReminderSettings().ur.replace(/\{name\}/, 'Allah Ditta').replace(/\{amount\}/, 'PKR 42,500').replace(/\{business\}/, 'Kazmi Eggs Traders'));

      setReminderSettings({ ...DEFAULT_REMINDER_SETTINGS, language: 'en' });
      const en = buildBalanceReminder({ name: 'Allah Ditta', balance: 42500 });
      expect(en).toContain('outstanding balance is PKR 42,500');
      // negative (advance) balance is shown as a positive amount
      expect(buildBalanceReminder({ name: 'X', balance: -1000 })).toContain('PKR 1,000');
    });
  });

  describe('buildInvoiceShareText', () => {
    it('summarizes a sale invoice with paid and balance lines', () => {
      const text = buildInvoiceShareText({
        business: 'Kazmi Eggs Traders',
        docLabel: 'Invoice',
        docNo: 'INV-0007',
        date: '2026-12-02',
        total: 4200,
        paid: 2000,
        balance: 2200,
      });
      expect(text.split('\n')).toEqual([
        'Kazmi Eggs Traders',
        'Invoice: INV-0007',
        'Date: 2026-12-02',
        'Total: PKR 4,200',
        'Paid: PKR 2,000',
        'Balance due: PKR 2,200',
      ]);
    });

    it('omits paid/balance lines for estimates', () => {
      const text = buildInvoiceShareText({
        business: 'Biz',
        docLabel: 'Estimate',
        docNo: 'EST-0003',
        date: '2026-12-02',
        total: 900,
      });
      expect(text).not.toContain('Paid');
      expect(text).not.toContain('Balance due');
    });
  });
});
