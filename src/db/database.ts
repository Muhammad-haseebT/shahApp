import Dexie, { type Table } from 'dexie';
import { generateUUID } from '../lib/uuid';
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

export const DB_TARGET_DEXIE_VERSION = 10;

function fnv1a8(str: string): string {
  let h = 0x811c9dc5;
  for (let i = 0; i < str.length; i++) {
    h ^= str.charCodeAt(i);
    h = Math.imul(h, 0x01000193);
  }
  return (h >>> 0).toString(16).padStart(8, '0');
}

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

    this.version(8)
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
        daily_rates: 'id, rate_date, product_id, [rate_date+product_id+unit+kind], business_id, deleted_at',
        app_settings: 'id, key, business_id, deleted_at',
        sync_queue: 'id, table_name, record_id, sync_status, timestamp',
        sync_meta: 'key',
      })
      .upgrade(async (tx) => {
        const now = new Date().toISOString();
        const productsTable = tx.table('products');
        const allProducts = await productsTable.toArray();
        let fullProduct = allProducts.find(
          (p) => !p.deleted_at && (p.id === 'prod_egg' || p.name === 'Egg' || p.name === 'Full')
        );
        if (fullProduct) {
          await productsTable.update(fullProduct.id, {
            name: 'Full',
            is_active: true,
            updated_at: now,
          });
        } else {
          fullProduct = {
            id: generateUUID(),
            business_id: allProducts[0]?.business_id ?? 'biz_default',
            name: 'Full',
            sku: 'EGG-FULL',
            unit: 'pcs',
            default_sale_rate: 850,
            default_purchase_rate: 780,
            reorder_level: 300,
            note: 'Full egg product (stock tracked in pieces)',
            is_active: true,
            created_by: 'system',
            created_at: now,
            updated_at: now,
            deleted_at: null,
            sync_status: 'pending',
          };
          await productsTable.add(fullProduct);
        }

        const hasGram = allProducts.some(
          (p) => !p.deleted_at && p.name.toLowerCase() === 'gram'
        );
        if (!hasGram) {
          await productsTable.add({
            id: generateUUID(),
            business_id: fullProduct.business_id,
            name: 'Gram',
            sku: 'EGG-GRAM',
            unit: 'pcs',
            default_sale_rate: 800,
            default_purchase_rate: 730,
            reorder_level: 300,
            note: 'Gram egg product (stock tracked in pieces)',
            is_active: true,
            created_by: 'system',
            created_at: now,
            updated_at: now,
            deleted_at: null,
            sync_status: 'pending',
          });
        }

        // Migrate legacy wide daily_rates rows into normalized (rate_date, product_id, unit, kind, rate)
        const ratesTable = tx.table('daily_rates');
        const oldRates = await ratesTable.toArray();
        const legacyRows = oldRates.filter(
          (r) => r.product_id === undefined && (r.sale_rate_tray !== undefined || r.sale_rate_crate !== undefined)
        );
        for (const r of legacyRows) {
          const pairs: Array<{ unit: 'crate' | 'tray'; kind: 'sale' | 'purchase'; rate: number | undefined }> = [
            { unit: 'crate', kind: 'sale', rate: r.sale_rate_crate },
            { unit: 'tray', kind: 'sale', rate: r.sale_rate_tray },
            { unit: 'crate', kind: 'purchase', rate: r.purchase_rate_crate },
            { unit: 'tray', kind: 'purchase', rate: r.purchase_rate_tray },
          ];
          for (const pair of pairs) {
            if (typeof pair.rate === 'number' && pair.rate > 0) {
              await ratesTable.add({
                id: generateUUID(),
                business_id: r.business_id,
                rate_date: r.rate_date,
                product_id: fullProduct.id,
                unit: pair.unit,
                kind: pair.kind,
                rate: Math.round(pair.rate),
                created_by: r.created_by ?? 'system',
                created_at: r.created_at ?? now,
                updated_at: now,
                deleted_at: r.deleted_at ?? null,
                sync_status: 'pending',
              });
            }
          }
          await ratesTable.delete(r.id);
        }
      });

    // STEP 1a (MONEY_FIX V2): additive schema step for the money refactor.
    // Dexie stores declare INDEXES only — `initial_paid` is a plain property on
    // sales/purchases rows (src/types/models.ts), so this version keeps the
    // store definitions identical to v8: no index changes, no unique index here
    // (the app_settings unique index is a separate, later step), and NO data
    // backfill — legacy initial_paid reconstruction belongs to STEP 1e.
    this.version(9).stores({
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
      daily_rates: 'id, rate_date, product_id, [rate_date+product_id+unit+kind], business_id, deleted_at',
      app_settings: 'id, key, business_id, deleted_at',
      sync_queue: 'id, table_name, record_id, sync_status, timestamp',
      sync_meta: 'key',
    });

    // v10: one-time dedupe of active app_settings rows (no schema/index change).
    this.version(DB_TARGET_DEXIE_VERSION).stores({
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
      daily_rates: 'id, rate_date, product_id, [rate_date+product_id+unit+kind], business_id, deleted_at',
      app_settings: 'id, key, business_id, deleted_at',
      sync_queue: 'id, table_name, record_id, sync_status, timestamp',
      sync_meta: 'key',
    }).upgrade(async (tx) => {
      const table = tx.table('app_settings');
      const all = await table.toArray();
      const activeByKey = new Map<string, Array<{ id: string; updated_at?: string; deleted_at?: string | null; business_id?: string; key?: string; value?: unknown }>>();
      for (const row of all) {
        if (row.deleted_at !== null && row.deleted_at !== undefined) continue;
        const groupKey = `${row.business_id ?? ''}\0${row.key ?? ''}`;
        const list = activeByKey.get(groupKey);
        if (list) list.push(row);
        else activeByKey.set(groupKey, [row]);
      }
      const now = new Date().toISOString();
      const dedupeReport: Array<{
        key: string;
        rows: number;
        winner_id8: string;
        winner_value_len: number;
        winner_value_sha8: string;
        losers: Array<{ id8: string; value_len: number; value_sha8: string }>;
      }> = [];
      const valStr = (v: unknown): string => (typeof v === 'string' ? v : JSON.stringify(v) ?? '');

      for (const group of activeByKey.values()) {
        if (group.length <= 1) continue;
        group.sort((a, b) =>
          String(b.updated_at ?? '').localeCompare(String(a.updated_at ?? '')) ||
          String(b.id ?? '').localeCompare(String(a.id ?? ''))
        );
        const winner = group[0];
        const wStr = valStr(winner.value);
        const losers: Array<{ id8: string; value_len: number; value_sha8: string }> = [];
        for (let i = 1; i < group.length; i++) {
          const loser = group[i];
          const lStr = valStr(loser.value);
          losers.push({
            id8: String(loser.id ?? '').slice(0, 8),
            value_len: lStr.length,
            value_sha8: fnv1a8(lStr),
          });
          await table.update(loser.id, { deleted_at: now });
        }
        dedupeReport.push({
          key: String(winner.key ?? ''),
          rows: group.length,
          winner_id8: String(winner.id ?? '').slice(0, 8),
          winner_value_len: wStr.length,
          winner_value_sha8: fnv1a8(wStr),
          losers,
        });
      }
      try {
        if (dedupeReport.length > 0 && typeof localStorage !== 'undefined' && typeof localStorage.setItem === 'function') {
          localStorage.setItem('app_settings_dedupe_report_v10', JSON.stringify(dedupeReport));
        }
      } catch {
        // never throw from upgrade
      }
    });
  }
}

export const db = new EggKhataDB();
