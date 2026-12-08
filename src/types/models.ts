export type SyncStatus = 'pending' | 'synced' | 'failed';
export type UserRoleName = 'owner' | 'staff' | 'delivery';

export interface BaseRecord {
  id: string;
  business_id: string;
  created_by: string;
  created_at: string;
  updated_at: string;
  deleted_at: string | null;
  sync_status: SyncStatus;
}

export interface RoleRecord extends BaseRecord {
  name: UserRoleName;
  permissions: string[];
}

export interface UserRecord extends BaseRecord {
  name: string;
  phone_or_email: string;
  role_id: string;
  business_name: string;
  business_type: string;
}

export interface CurrentUser {
  id: string;
  business_id: string;
  name: string;
  business_name: string;
  role: UserRoleName;
}

export type EggUnit = 'crate' | 'tray' | 'pc' | 'piece' | 'pcs';

export interface ProductRecord extends BaseRecord {
  name: string;
  sku: string;
  unit: EggUnit;
  default_sale_rate: number; // integer PKR
  default_purchase_rate: number; // integer PKR
  reorder_level: number;
  note: string;
  is_active?: boolean;
}

export interface ProductWithStock extends ProductRecord {
  stock_qty: number;
  stock_in: number;
  stock_out: number;
  is_low_stock: boolean;
  stock_ratio: number;
}

export type StockMovementType = 'in' | 'out' | 'adjust';
export type StockMovementReason =
  | 'opening'
  | 'purchase'
  | 'sale'
  | 'correction'
  | 'damage'
  | 'reversal';

export interface StockMovementRecord extends BaseRecord {
  product_id: string;
  type: StockMovementType;
  /** Signed delta: in = +, out = -, adjust = +/- */
  quantity: number;
  reason: StockMovementReason;
  reference_id: string | null;
  reference_type: 'sale' | 'purchase' | 'manual' | null;
  party_name: string;
  movement_date: string;
  note: string;
}

export interface CustomerRecord extends BaseRecord {
  name: string;
  phone: string;
  address: string;
  opening_balance: number; // integer PKR
  notes: string;
  status: 'active' | 'inactive';
}

export type ComputedPartyStatus = 'paid' | 'partial' | 'unpaid' | 'overdue' | 'advance';

export interface CustomerWithBalance extends CustomerRecord {
  total_purchases: number;
  balance_receivable: number;
  computed_status: ComputedPartyStatus;
  latest_bill_ref: string;
}

export interface SupplierRecord extends BaseRecord {
  name: string;
  phone: string;
  address: string;
  opening_balance: number; // integer PKR
  notes: string;
  status: 'active' | 'inactive';
}

export interface SupplierWithBalance extends SupplierRecord {
  total_supplied: number;
  balance_payable: number;
  computed_status: 'paid' | 'partial' | 'unpaid' | 'advance';
  latest_bill_ref: string;
}

export type StoredBillStatus = 'paid' | 'partial' | 'unpaid';
export type ComputedSaleStatus = 'paid' | 'partial' | 'unpaid' | 'overdue';

export interface SaleRecord extends BaseRecord {
  bill_no: string;
  customer_id: string;
  customer_name: string;
  bill_date: string; // YYYY-MM-DD
  due_date: string; // YYYY-MM-DD (used to compute 'overdue' at read time)
  total_amount: number; // integer PKR
  discount_amount?: number; // integer PKR >= 0
  paid_amount: number; // integer PKR — derived cache (refreshPartyCache), never party-money input
  /** Paid amount TYPED AT BILLING (STEP 1a). Authoritative; later payments never touch it.
   *  Absent on legacy rows until the STEP 1e reconstruction. */
  initial_paid?: number; // integer PKR
  balance_amount: number; // integer PKR
  status: StoredBillStatus;
  notes: string;
}

export interface SaleWithComputedStatus extends SaleRecord {
  computed_status: ComputedSaleStatus;
}

export interface SaleItemRecord extends BaseRecord {
  sale_id: string;
  product_id: string;
  product_name: string;
  unit: EggUnit;
  quantity: number;
  pack_size?: number;
  quantity_base?: number;
  rate: number; // integer PKR
  standard_rate?: number | null; // rate-card rate at creation
  line_total: number; // integer PKR
}

export interface PurchaseRecord extends BaseRecord {
  bill_no: string;
  supplier_id: string;
  supplier_name: string;
  bill_date: string; // YYYY-MM-DD
  total_amount: number; // integer PKR
  discount_amount?: number; // integer PKR >= 0
  paid_amount: number; // integer PKR — derived cache (refreshPartyCache), never party-money input
  /** Paid amount TYPED AT BILLING (STEP 1a). Authoritative; later payments never touch it.
   *  Absent on legacy rows until the STEP 1e reconstruction. */
  initial_paid?: number; // integer PKR
  balance_amount: number; // integer PKR
  status: StoredBillStatus;
  notes: string;
}

export interface PurchaseItemRecord extends BaseRecord {
  purchase_id: string;
  product_id: string;
  product_name: string;
  unit: EggUnit;
  quantity: number;
  pack_size?: number;
  quantity_base?: number;
  rate: number; // integer PKR
  standard_rate?: number | null; // rate-card rate at creation
  line_total: number; // integer PKR
}

export type PaymentMethod = 'cash' | 'bank' | 'jazzcash' | 'easypaisa' | 'other';

export interface PaymentRecord extends BaseRecord {
  party_type: 'customer' | 'supplier';
  party_id: string;
  party_name: string;
  direction: 'in' | 'out';
  amount: number; // integer PKR
  payment_date: string;
  method: PaymentMethod;
  reference_bill_id: string | null;
  note: string;
}

export type ExpenseCategory =
  | 'Rent'
  | 'Food'
  | 'Labour'
  | 'Transport'
  | 'Utilities'
  | 'Packaging'
  | 'Other';

export interface ExpenseRecord extends BaseRecord {
  category: ExpenseCategory;
  amount: number; // integer PKR
  expense_date: string;
  note: string;
}

export type EstimateStatus = 'open' | 'converted' | 'cancelled';

export interface EstimateRecord extends BaseRecord {
  estimate_no: string;
  customer_id: string | null;
  customer_name: string;
  customer_phone: string;
  customer_address: string;
  estimate_date: string; // YYYY-MM-DD
  valid_until: string; // YYYY-MM-DD
  total_amount: number; // integer PKR
  notes: string;
  status: EstimateStatus;
  converted_sale_id: string | null;
}

export interface EstimateItemRecord extends BaseRecord {
  estimate_id: string;
  product_id: string;
  product_name: string;
  unit: EggUnit;
  quantity: number;
  pack_size?: number;
  quantity_base?: number;
  rate: number; // integer PKR
  standard_rate?: number | null; // rate-card rate at creation
  line_total: number; // integer PKR
}

export interface CounterRecord extends BaseRecord {
  key: 'sale' | 'purchase' | 'estimate';
  prefix: string;
  next_seq: number;
}

export type RateUnit = 'crate' | 'tray';
export type RateKind = 'sale' | 'purchase';

export interface DailyRateRecord extends BaseRecord {
  rate_date: string; // YYYY-MM-DD
  product_id: string;
  unit: RateUnit;
  kind: RateKind;
  rate: number; // integer PKR
}

export interface AppSettingRecord extends BaseRecord {
  key: string;
  value: unknown;
}

export interface SyncQueueRecord {
  id: string;
  table_name: string;
  record_id: string;
  operation: 'create' | 'update' | 'delete';
  payload: Record<string, unknown>;
  timestamp: string;
  sync_status: SyncStatus;
  business_id: string;
  created_by: string;
  error_message?: string;
  attempts?: number;
}

export interface SyncMetaRecord {
  key: string;
  value: string;
}
