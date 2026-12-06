import type {
  ComputedPartyStatus,
  CurrentUser,
  CustomerRecord,
  CustomerWithBalance,
  DailyRateRecord,
  EggUnit,
  EstimateItemRecord,
  EstimateRecord,
  ExpenseCategory,
  ExpenseRecord,
  PaymentMethod,
  PaymentRecord,
  ProductRecord,
  ProductWithStock,
  PurchaseItemRecord,
  PurchaseRecord,
  SaleItemRecord,
  SaleRecord,
  SaleWithComputedStatus,
  StockMovementRecord,
  StockMovementType,
  SupplierRecord,
  SupplierWithBalance,
} from '../types/models';

export interface CreateProductInput {
  name: string;
  unit: EggUnit;
  quantity: number;
  entry_type: 'stock_in' | 'stock_out' | 'correction';
  note?: string;
  default_sale_rate?: number;
  default_purchase_rate?: number;
  reorder_level?: number;
  /** YYYY-MM-DD; defaults to today when omitted */
  movement_date?: string;
}

export interface AddStockMovementInput {
  product_id: string;
  type: StockMovementType;
  quantity: number; // signed delta (+ for in, - for out, +/- for adjust)
  reason: 'opening' | 'purchase' | 'sale' | 'correction' | 'damage' | 'reversal';
  party_name: string;
  movement_date: string;
  note?: string;
}

/** Returns net pieces for a product as of (and including) the given YYYY-MM-DD date. */
export type GetStockAsOfFn = (productId: string, asOfDate: string) => Promise<number>;

export interface IProductRepo {
  getAllWithStock(): Promise<ProductWithStock[]>;
  getByIdWithStock(id: string): Promise<ProductWithStock | null>;
  getMovementsByProduct(productId: string): Promise<StockMovementRecord[]>;
  createItemOrStockEntry(input: CreateProductInput, user: CurrentUser): Promise<ProductRecord>;
  addStockMovement(input: AddStockMovementInput, user: CurrentUser): Promise<StockMovementRecord>;
  /** Net pieces held as of (and including) asOfDate (YYYY-MM-DD). */
  getStockAsOf(productId: string, asOfDate: string): Promise<number>;
  checkStockLedgerIntegrity(): Promise<{ ok: boolean; issues: string[] }>;
  softDelete(id: string, user: CurrentUser): Promise<void>;
  renameProduct(id: string, name: string, user: CurrentUser): Promise<void>;
  setProductActive(id: string, isActive: boolean, user: CurrentUser): Promise<void>;
}

export interface CustomerInput {
  name: string;
  phone: string;
  address: string;
  opening_balance: number;
  notes?: string;
}

export interface CustomerProfileData {
  customer: CustomerWithBalance;
  recent_bills: SaleWithComputedStatus[];
  payments: PaymentRecord[];
}

export interface ICustomerRepo {
  getAllWithBalances(): Promise<CustomerWithBalance[]>;
  getByIdWithProfile(id: string): Promise<CustomerProfileData | null>;
  getPartyLedger(partyId: string): Promise<import('../lib/money/partyLedger').PartyLedger>;
  getBalanceBeforeSale(
    customerId: string,
    sale: { id: string; bill_date: string; created_at: string }
  ): Promise<number>;
  create(input: CustomerInput, user: CurrentUser): Promise<CustomerRecord>;
  update(id: string, input: CustomerInput, user: CurrentUser): Promise<CustomerRecord>;
  softDelete(id: string, user: CurrentUser): Promise<void>;
}

export interface SupplierInput {
  name: string;
  phone: string;
  address: string;
  opening_balance: number;
  notes?: string;
}

export interface SupplierProfileData {
  supplier: SupplierWithBalance;
  recent_bills: PurchaseRecord[];
  payments: PaymentRecord[];
}

export interface ISupplierRepo {
  getAllWithBalances(): Promise<SupplierWithBalance[]>;
  getByIdWithProfile(id: string): Promise<SupplierProfileData | null>;
  getPartyLedger(partyId: string): Promise<import('../lib/money/partyLedger').PartyLedger>;
  create(input: SupplierInput, user: CurrentUser): Promise<SupplierRecord>;
  update(id: string, input: SupplierInput, user: CurrentUser): Promise<SupplierRecord>;
  softDelete(id: string, user: CurrentUser): Promise<void>;
}

export interface BillLineInput {
  product_id: string;
  quantity: number;
  rate: number;
  unit?: EggUnit;
  pack_size?: number;
  standard_rate?: number | null;
}

export interface CreateSaleInput {
  customer_id: string;
  bill_date?: string;
  due_date?: string;
  paid_amount: number;
  discount_amount?: number;
  notes?: string;
  items: BillLineInput[];
  from_estimate_id?: string;
  /** Optional: keep original register number. Must be unique per business. */
  manual_number?: string;
}

export interface SaleDetailData {
  sale: SaleWithComputedStatus;
  items: SaleItemRecord[];
}

export interface ISaleRepo {
  /** includeVoid: also return soft-deleted (voided) bills, flagged is_void. */
  getAll(includeVoid?: boolean): Promise<SaleWithComputedStatus[]>;
  getByDateRange(startDate: string, endDate: string): Promise<SaleWithComputedStatus[]>;
  getByIdWithItems(id: string, includeVoid?: boolean): Promise<SaleDetailData | null>;
  getSaleMovementPieces(saleId: string): Promise<number>;
  createSale(input: CreateSaleInput, user: CurrentUser): Promise<SaleRecord>;
  updateSale(id: string, input: CreateSaleInput, user: CurrentUser): Promise<SaleRecord>;
  softDelete(id: string, user: CurrentUser): Promise<void>;
}

export interface CreatePurchaseInput {
  supplier_id: string;
  bill_date?: string;
  paid_amount: number;
  notes?: string;
  items: BillLineInput[];
  /** Optional: keep original register number. Must be unique per business. */
  manual_number?: string;
}

export interface PurchaseDetailData {
  purchase: PurchaseRecord;
  items: PurchaseItemRecord[];
}

export interface IPurchaseRepo {
  getAll(includeVoid?: boolean): Promise<PurchaseRecord[]>;
  getByDateRange(startDate: string, endDate: string): Promise<PurchaseRecord[]>;
  getByIdWithItems(id: string, includeVoid?: boolean): Promise<PurchaseDetailData | null>;
  createPurchase(input: CreatePurchaseInput, user: CurrentUser): Promise<PurchaseRecord>;
  updatePurchase(id: string, input: CreatePurchaseInput, user: CurrentUser): Promise<PurchaseRecord>;
  softDelete(id: string, user: CurrentUser): Promise<void>;
}

export interface RecordPaymentInput {
  party_id: string;
  amount: number;
  payment_date: string;
  method: PaymentMethod;
  note?: string;
}

export interface IPaymentRepo {
  recordCustomerPayment(input: RecordPaymentInput, user: CurrentUser): Promise<PaymentRecord>;
  recordSupplierPayment(input: RecordPaymentInput, user: CurrentUser): Promise<PaymentRecord>;
  updateCustomerPayment(
    paymentId: string,
    patch: { amount: number; payment_date: string; method: PaymentRecord['method']; note?: string },
    user: CurrentUser
  ): Promise<PaymentRecord>;
  updateSupplierPayment(
    paymentId: string,
    patch: { amount: number; payment_date: string; method: PaymentRecord['method']; note?: string },
    user: CurrentUser
  ): Promise<PaymentRecord>;
  softDelete(id: string, user: CurrentUser): Promise<void>;
}

export interface ExpenseInput {
  category: ExpenseCategory;
  amount: number;
  expense_date: string;
  note?: string;
}

export interface IExpenseRepo {
  getAll(includeVoid?: boolean): Promise<ExpenseRecord[]>;
  getByDateRange(startDate: string, endDate: string): Promise<ExpenseRecord[]>;
  getById(id: string, includeVoid?: boolean): Promise<ExpenseRecord | null>;
  create(input: ExpenseInput, user: CurrentUser): Promise<ExpenseRecord>;
  update(id: string, input: ExpenseInput, user: CurrentUser): Promise<ExpenseRecord>;
  softDelete(id: string, user: CurrentUser): Promise<void>;
}

export interface DashboardTransactionItem {
  id: string;
  type: 'sale' | 'purchase' | 'expense';
  title: string;
  datetime: string;
  amount: number;
  status?: ComputedPartyStatus;
  route: string;
}

export interface DashboardSummary {
  today_sale_amount: number;
  today_purchase_amount: number;
  today_expense_amount: number;
  total_receivable: number;
  total_payable: number;
  total_customer_advance: number;
  total_supplier_advance: number;
  payable_ratio: number;
  recent_transactions: DashboardTransactionItem[];
}

export interface IDashboardRepo {
  getSummary(period?: 'today' | 'month'): Promise<DashboardSummary>;
}

export interface CreateEstimateInput {
  customer_id: string | null;
  customer_name: string;
  customer_phone?: string;
  customer_address?: string;
  estimate_date?: string;
  valid_until?: string;
  notes?: string;
  items: BillLineInput[];
  /** Optional: keep original register number. Must be unique per business. */
  manual_number?: string;
}

export interface EstimateDetailData {
  estimate: EstimateRecord;
  items: EstimateItemRecord[];
}

export interface IEstimateRepo {
  getAll(includeVoid?: boolean): Promise<EstimateRecord[]>;
  getByIdWithItems(id: string, includeVoid?: boolean): Promise<EstimateDetailData | null>;
  createEstimate(input: CreateEstimateInput, user: CurrentUser): Promise<EstimateRecord>;
  updateEstimate(id: string, input: CreateEstimateInput, user: CurrentUser): Promise<EstimateRecord>;
  markConverted(id: string, saleId: string, user: CurrentUser): Promise<void>;
  softDelete(id: string, user: CurrentUser): Promise<void>;
}

export interface InvoiceCounterInfo {
  sale_prefix: string;
  sale_next_seq: number;
  purchase_prefix: string;
  estimate_prefix: string;
  has_sales: boolean;
}

export interface DailyRateEntryInput {
  product_id: string;
  unit: 'crate' | 'tray';
  kind: 'sale' | 'purchase';
  rate: number;
}

export interface IDailyRateRepo {
  /** Latest rate on or before `date` for a specific product, unit, and kind. */
  getRateFor(
    date: string,
    productId: string,
    unit: 'crate' | 'tray',
    kind: 'sale' | 'purchase'
  ): Promise<number | null>;
  /** All effective rates on or before `date` (latest per product+unit+kind). */
  getRatesForDate(date: string): Promise<DailyRateRecord[]>;
  /** Save all rate entries for `date` in a single rw transaction. */
  setRatesForDate(date: string, entries: DailyRateEntryInput[], user: CurrentUser): Promise<void>;
}

export interface ISettingsRepo {
  initializeWorkspace(): Promise<void>;
  exportJSON(): Promise<string>;
  importJSON(rawJson: string): Promise<void>;
  eraseAllLocalData(): Promise<void>;
  getInvoiceCounterInfo(): Promise<InvoiceCounterInfo>;
  updateInvoiceCounterInfo(
    input: { sale_prefix: string; sale_next_seq: number; purchase_prefix: string; estimate_prefix?: string },
    user: CurrentUser
  ): Promise<void>;
}
