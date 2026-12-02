import Dexie, { type Table } from 'dexie';
import type {
  CounterRecord,
  CustomerRecord,
  DailyRateRecord,
  EstimateItemRecord,
  EstimateRecord,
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
  SyncMetaRecord,
  SyncQueueRecord,
  UserRecord,
} from '../types/models';
import type { AppSettingRecord } from '../types/models';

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
  estimates!: Table<EstimateRecord, string>;
  estimate_items!: Table<EstimateItemRecord, string>;
  payments!: Table<PaymentRecord, string>;
  expenses!: Table<ExpenseRecord, string>;
  counters!: Table<CounterRecord, string>;
  daily_rates!: Table<DailyRateRecord, string>;
  app_settings!: Table<AppSettingRecord, string>;
  sync_queue!: Table<SyncQueueRecord, string>;
  sync_meta!: Table<SyncMetaRecord, string>;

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

    this.version(2)
      .stores({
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
      })
      .upgrade(async (tx) => {
        const now = new Date().toISOString();
        const productsTable = tx.table('products');
        const egg = await productsTable.get('prod_egg');
        if (!egg) {
          await productsTable.put({
            id: 'prod_egg',
            business_id: 'local_business',
            created_by: 'local_owner',
            created_at: now,
            updated_at: now,
            deleted_at: null,
            sync_status: 'pending',
            name: 'Egg',
            sku: 'EGG-01',
            unit: 'pcs',
            default_sale_rate: 390,
            default_purchase_rate: 350,
            reorder_level: 300,
            note: 'Single egg product (stock tracked in pieces)',
          });
        }
        await tx
          .table('sale_items')
          .toCollection()
          .modify((item: Record<string, unknown>) => {
            const packSize = item.unit === 'tray' ? 30 : 1;
            const qty = Math.round(Number(item.quantity ?? 0));
            if (item.pack_size == null) item.pack_size = packSize;
            if (item.quantity_base == null) item.quantity_base = qty * packSize;
          });
        await tx
          .table('purchase_items')
          .toCollection()
          .modify((item: Record<string, unknown>) => {
            const packSize = item.unit === 'tray' ? 30 : 1;
            const qty = Math.round(Number(item.quantity ?? 0));
            if (item.pack_size == null) item.pack_size = packSize;
            if (item.quantity_base == null) item.quantity_base = qty * packSize;
          });
      });

    this.version(3)
      .stores({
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
        estimates: 'id, estimate_no, customer_id, estimate_date, status, business_id, deleted_at',
        estimate_items: 'id, estimate_id, product_id, business_id, deleted_at',
        payments: 'id, party_type, party_id, payment_date, direction, business_id, deleted_at',
        expenses: 'id, category, expense_date, business_id, deleted_at',
        counters: 'id, key, business_id, deleted_at',
        sync_queue: 'id, table_name, record_id, sync_status, timestamp',
      })
      .upgrade(async (tx) => {
        const now = new Date().toISOString();
        const countersTable = tx.table('counters');
        const estCounter = await countersTable.where('key').equals('estimate').first();
        if (!estCounter) {
          await countersTable.add({
            id: `cnt_est_${Date.now()}`,
            business_id: 'local_business',
            created_by: 'local_owner',
            created_at: now,
            updated_at: now,
            deleted_at: null,
            sync_status: 'pending',
            key: 'estimate',
            prefix: 'EST-',
            next_seq: 1,
          });
        }
      });

    this.version(4).stores({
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
      estimates: 'id, estimate_no, customer_id, estimate_date, status, business_id, deleted_at',
      estimate_items: 'id, estimate_id, product_id, business_id, deleted_at',
      payments: 'id, party_type, party_id, payment_date, direction, business_id, deleted_at',
      expenses: 'id, category, expense_date, business_id, deleted_at',
      counters: 'id, key, business_id, deleted_at',
      sync_queue: 'id, table_name, record_id, sync_status, timestamp',
      sync_meta: 'key',
    });

    // v5: daily_rates (Today's rate) — Phase 4.1
    this.version(5).stores({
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
      estimates: 'id, estimate_no, customer_id, estimate_date, status, business_id, deleted_at',
      estimate_items: 'id, estimate_id, product_id, business_id, deleted_at',
      payments: 'id, party_type, party_id, payment_date, direction, business_id, deleted_at',
      expenses: 'id, category, expense_date, business_id, deleted_at',
      counters: 'id, key, business_id, deleted_at',
      daily_rates: 'id, rate_date, business_id, deleted_at',
      sync_queue: 'id, table_name, record_id, sync_status, timestamp',
      sync_meta: 'key',
    });

    // v6: normalize legacy 'piece'/'pcs' -> 'pc' and recompute quantity_base
    this.version(6)
      .stores({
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
        estimates: 'id, estimate_no, customer_id, estimate_date, status, business_id, deleted_at',
        estimate_items: 'id, estimate_id, product_id, business_id, deleted_at',
        payments: 'id, party_type, party_id, payment_date, direction, business_id, deleted_at',
        expenses: 'id, category, expense_date, business_id, deleted_at',
        counters: 'id, key, business_id, deleted_at',
        daily_rates: 'id, rate_date, business_id, deleted_at',
        sync_queue: 'id, table_name, record_id, sync_status, timestamp',
        sync_meta: 'key',
      })
      .upgrade(async (tx) => {
        const migrateItems = async (tableName: string) => {
          await tx
            .table(tableName)
            .toCollection()
            .modify((item: Record<string, unknown>) => {
              if (item.unit === 'piece' || item.unit === 'pcs') {
                item.unit = 'pc';
              }
              const qty = Math.round(Number(item.quantity ?? 0));
              const packSize =
                item.pack_size != null && Number(item.pack_size) >= 1
                  ? Math.round(Number(item.pack_size))
                  : item.unit === 'crate'
                    ? 360
                    : item.unit === 'tray'
                      ? 30
                      : 1;
              item.pack_size = packSize;
              item.quantity_base = qty * packSize;
            });
        };
        await migrateItems('sale_items');
        await migrateItems('purchase_items');
        await migrateItems('estimate_items');
      });

    // v7: add app_settings table
    this.version(7).stores({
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
      estimates: 'id, estimate_no, customer_id, estimate_date, status, business_id, deleted_at',
      estimate_items: 'id, estimate_id, product_id, business_id, deleted_at',
      payments: 'id, party_type, party_id, payment_date, direction, business_id, deleted_at',
      expenses: 'id, category, expense_date, business_id, deleted_at',
      counters: 'id, key, business_id, deleted_at',
      daily_rates: 'id, rate_date, business_id, deleted_at',
      app_settings: 'id, key, business_id, deleted_at',
      sync_queue: 'id, table_name, record_id, sync_status, timestamp',
      sync_meta: 'key',
    });
  }
}

export const db = new EggKhataDB();
