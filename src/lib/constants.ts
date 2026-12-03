export const APP_NAME = import.meta.env.VITE_APP_NAME || 'Kazmi Eggs';
export const CURRENCY = import.meta.env.VITE_CURRENCY || 'PKR';
export const DEFAULT_BUSINESS_ID = import.meta.env.VITE_DEFAULT_BUSINESS_ID || 'local_business';
export const DEFAULT_USER_ID = import.meta.env.VITE_DEFAULT_USER_ID || 'local_owner';

export const EGG_UNITS = ['crate', 'tray', 'pc'] as const;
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
