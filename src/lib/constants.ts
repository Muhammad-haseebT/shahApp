export const APP_NAME = import.meta.env.VITE_APP_NAME || 'Khata App';
export const CURRENCY = import.meta.env.VITE_CURRENCY || 'PKR';
export const DEFAULT_BUSINESS_ID = import.meta.env.VITE_DEFAULT_BUSINESS_ID || 'local_business';
export const DEFAULT_USER_ID = import.meta.env.VITE_DEFAULT_USER_ID || 'local_owner';

export const EGG_UNITS = ['tray', 'dozen', 'crate', 'box', 'pcs', 'kg', 'L'] as const;
export const EXPENSE_CATEGORIES = [
  'Rent',
  'Food',
  'Labour',
  'Transport',
  'Utilities',
  'Packaging',
  'Other',
] as const;

export const PAYMENT_METHODS = ['cash', 'bank', 'jazzcash', 'easypaisa', 'other'] as const;
