import { describe, expect, it } from 'vitest';
import { formatPakistanPhone } from '../formatters';

describe('Phase P: Pakistani phone normalizer (12+ variants)', () => {
  it('normalizes 12+ phone formats to 03XX-XXXXXXX', () => {
    expect(formatPakistanPhone('03001234567')).toBe('0300-1234567');
    expect(formatPakistanPhone('0300-1234567')).toBe('0300-1234567');
    expect(formatPakistanPhone('0300 123 4567')).toBe('0300-1234567');
    expect(formatPakistanPhone('+923001234567')).toBe('0300-1234567');
    expect(formatPakistanPhone('+92 300 1234567')).toBe('0300-1234567');
    expect(formatPakistanPhone('+92-300-1234567')).toBe('0300-1234567');
    expect(formatPakistanPhone('00923001234567')).toBe('0300-1234567');
    expect(formatPakistanPhone('0092 300 123 4567')).toBe('0300-1234567');
    expect(formatPakistanPhone('923001234567')).toBe('0300-1234567');
    expect(formatPakistanPhone('(0300) 123-4567')).toBe('0300-1234567');
    expect(formatPakistanPhone('3001234567')).toBe('0300-1234567');
    expect(formatPakistanPhone('03219876543')).toBe('0321-9876543');
  });

  it('handles partial typing and strips non-digits', () => {
    expect(formatPakistanPhone('0300')).toBe('0300');
    expect(formatPakistanPhone('03001')).toBe('0300-1');
    expect(formatPakistanPhone('abc')).toBe('');
  });
});
