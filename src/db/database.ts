import Dexie, { type Table } from 'dexie';
import type {
  CounterRecord,
  CustomerRecord,
  ExpenseRecord,
  PaymentRecord,
  ProductRecord,
  PurchaseItemRecord,
  PurchaseRecord,
  RoleRecord,
  SaleItemRecord,
  SaleRecord,
  StockMovementRecord,
  SupplierRecord,
  SyncQueueRecord,
  UserRecord,
} from '../types/models';

export class EggKhataDB extends Dexie {
  roles!: Table<RoleRecord, string>;
  users!: Table<UserRecord, string>;
  products!: Table<ProductRecord, string>;
  stock_movements!: Table<StockMovementRecord, string>;
  customers!: Table<CustomerRecord, string>;
  suppliers!: Table<SupplierRecord, string>;
  sales!: Table<SaleRecord, string>;
  sale_items!: Table<SaleItemRecord, string>;
  purchases!: Table<PurchaseRecord, string>;
  purchase_items!: Table<PurchaseItemRecord, string>;
  payments!: Table<PaymentRecord, string>;
  expenses!: Table<ExpenseRecord, string>;
  counters!: Table<CounterRecord, string>;
  sync_queue!: Table<SyncQueueRecord, string>;

  constructor() {
    super('egg_khata_db');
    this.version(1).stores({
      roles: 'id, name, business_id, deleted_at',
      users: 'id, phone_or_email, role_id, business_id, deleted_at',
      products: 'id, name, unit, business_id, deleted_at',
      stock_movements: 'id, product_id, type, reference_id, movement_date, business_id, deleted_at',
      customers: 'id, name, phone, business_id, deleted_at',
      suppliers: 'id, name, phone, business_id, deleted_at',
      sales: 'id, bill_no, customer_id, bill_date, due_date, status, business_id, deleted_at',
      sale_items: 'id, sale_id, product_id, business_id, deleted_at',
      purchases: 'id, bill_no, supplier_id, bill_date, status, business_id, deleted_at',
      purchase_items: 'id, purchase_id, product_id, business_id, deleted_at',
      payments: 'id, party_type, party_id, payment_date, direction, business_id, deleted_at',
      expenses: 'id, category, expense_date, business_id, deleted_at',
      counters: 'id, key, business_id, deleted_at',
      sync_queue: 'id, table_name, record_id, sync_status, timestamp',
    });
  }
}

export const db = new EggKhataDB();
