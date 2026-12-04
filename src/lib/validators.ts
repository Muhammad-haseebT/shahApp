const PAKISTAN_MOBILE_REGEX = /^03\d{2}-\d{7}$/;
const PAKISTAN_LANDLINE_REGEX = /^0\d{2,3}-\d{6,7}$/;

/**
 * Shared Pakistani mobile & PTCL landline validator (optional field).
 */
export function validatePakistanPhone(phone: string): string | null {
  const trimmed = phone.trim();
  if (!trimmed) return null;
  if (!PAKISTAN_MOBILE_REGEX.test(trimmed) && !PAKISTAN_LANDLINE_REGEX.test(trimmed)) {
    return 'Format: 0300-1234567 or 051-4935041';
  }
  return null;
}
