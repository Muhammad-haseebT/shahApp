const PAKISTAN_PHONE_REGEX = /^03\d{2}-\d{7}$/;

/**
 * Shared Pakistani mobile number validator (optional field, 03XX-XXXXXXX when provided).
 */
export function validatePakistanPhone(phone: string): string | null {
  const trimmed = phone.trim();
  if (!trimmed) return null;
  if (!PAKISTAN_PHONE_REGEX.test(trimmed)) {
    return 'Format: 0300-1234567';
  }
  return null;
}
