// @vitest-environment jsdom
import 'fake-indexeddb/auto';
import Dexie from 'dexie';
import { describe, it, expect, beforeEach } from 'vitest';
import { db } from '../database';
import {
  decideGate,
  EGG_KHATA_DB_NAME,
  exportLegacyDatabaseJSON,
  inspectLegacyDatabase,
} from '../preUpgradeGate';
import { importDatabaseJSON } from '../seed';
import { customerRepo } from '../../repositories/index';
import {
  countBillsMissingInitialPaid,
  ensureMigrated,
} from '../../repositories/dexie/initialPaidMigration';

const V8_STORES = {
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
};

async function readRawVersion(): Promise<number> {
  return new Promise((resolve, reject) => {
    const req = indexedDB.open(EGG_KHATA_DB_NAME);
    req.onerror = () => reject(req.error);
    req.onsuccess = () => {
      const v = req.result.version;
      req.result.close();
      resolve(v);
    };
  });
}

async function seedLegacyV8Fixture(): Promise<void> {
  const raw = new Dexie(EGG_KHATA_DB_NAME);
  raw.version(8).stores(V8_STORES);
  await raw.open();
  const now = '2026-12-01T10:00:00.000Z';
  await raw.table('customers').add({
    id: 'cust-1',
    name: 'Legacy Cust',
    phone: '0300-1111111',
    address: 'Addr',
    opening_balance: 0,
    balance_receivable: 600,
    business_id: 'biz-1',
    created_by: 'u1',
    created_at: now,
    updated_at: now,
    deleted_at: null,
    sync_status: 'synced',
  });
  await raw.table('sales').bulkAdd([
    {
      id: 'sale-1',
      bill_no: 'INV-0001',
      customer_id: 'cust-1',
      customer_name: 'Legacy Cust',
      bill_date: '2026-12-01',
      due_date: '2026-12-08',
      total_amount: 1000,
      paid_amount: 400,
      balance_amount: 600,
      status: 'partial',
      notes: '',
      business_id: 'biz-1',
      created_by: 'u1',
      created_at: '2026-12-01T10:00:00.000Z',
      updated_at: now,
      deleted_at: null,
      sync_status: 'synced',
    },
    {
      id: 'sale-2',
      bill_no: 'INV-0002',
      customer_id: 'cust-1',
      customer_name: 'Legacy Cust',
      bill_date: '2026-12-02',
      due_date: '2026-12-09',
      total_amount: 500,
      paid_amount: 500,
      balance_amount: 0,
      status: 'paid',
      notes: '',
      business_id: 'biz-1',
      created_by: 'u1',
      created_at: '2026-12-02T10:00:00.000Z',
      updated_at: now,
      deleted_at: null,
      sync_status: 'synced',
    },
  ]);
  await raw.table('payments').add({
    id: 'pay-1',
    party_type: 'customer',
    party_id: 'cust-1',
    payment_date: '2026-12-03',
    direction: 'in',
    amount: 100,
    method: 'cash',
    business_id: 'biz-1',
    created_by: 'u1',
    created_at: '2026-12-03T10:00:00.000Z',
    updated_at: now,
    deleted_at: null,
    sync_status: 'synced',
  });
  await raw.table('app_settings').bulkAdd([
    {
      id: 'k1-old',
      key: 'k1',
      value: 'SECRET_OLD_VALUE',
      business_id: 'biz-1',
      created_by: 'u1',
      created_at: now,
      updated_at: '2026-12-01T10:00:00.000Z',
      deleted_at: null,
      sync_status: 'synced',
    },
    {
      id: 'k1-mid',
      key: 'k1',
      value: 'SECRET_MID_VALUE',
      business_id: 'biz-1',
      created_by: 'u1',
      created_at: now,
      updated_at: '2026-12-01T11:00:00.000Z',
      deleted_at: null,
      sync_status: 'synced',
    },
    {
      id: 'k1-new',
      key: 'k1',
      value: 'SECRET_NEW_VALUE',
      business_id: 'biz-1',
      created_by: 'u1',
      created_at: now,
      updated_at: '2026-12-01T12:00:00.000Z',
      deleted_at: null,
      sync_status: 'synced',
    },
  ]);
  await raw.table('sync_meta').put({ key: 'cursor_sales', value: now });
  raw.close();
}

describe('Step 1g — pre-upgrade gate, backup, dedupe report & migration (G1-G7, G10)', () => {
  beforeEach(async () => {
    db.close();
    await db.delete();
    if (typeof localStorage === 'undefined' || typeof localStorage.clear !== 'function') {
      const store = new Map<string, string>();
      Object.defineProperty(globalThis, 'localStorage', {
        configurable: true,
        value: {
          getItem: (k: string) => store.get(k) ?? null,
          setItem: (k: string, v: string) => { store.set(k, String(v)); },
          removeItem: (k: string) => { store.delete(k); },
          clear: () => { store.clear(); },
        },
      });
    } else {
      localStorage.clear();
    }
  });

  it('G1: decideGate truth table', () => {
    expect(decideGate({ exists: false, needsUpgrade: false, backupConfirmed: false })).toBe('proceed');
    expect(decideGate({ exists: true, needsUpgrade: false, backupConfirmed: false })).toBe('proceed');
    expect(decideGate({ exists: true, needsUpgrade: true, backupConfirmed: false })).toBe('require_backup');
    expect(decideGate({ exists: true, needsUpgrade: true, backupConfirmed: true })).toBe('proceed');
    expect(decideGate({ exists: false, needsUpgrade: true, backupConfirmed: false })).toBe('proceed');
  });

  it('G2: inspectLegacyDatabase on non-existent DB returns exists:false and leaves no DB', async () => {
    const res = await inspectLegacyDatabase();
    expect(res.exists).toBe(false);
    const list = await indexedDB.databases();
    expect(list.some((d) => d.name === EGG_KHATA_DB_NAME)).toBe(false);
  });

  it('G3: inspectLegacyDatabase does not upgrade raw v80', async () => {
    await seedLegacyV8Fixture();
    const info = await inspectLegacyDatabase();
    expect(info.exists).toBe(true);
    expect(info.dexieVersion).toBe(8);
    expect(info.needsUpgrade).toBe(true);
    expect(await readRawVersion()).toBe(80);
  });

  it('G4: exportLegacyDatabaseJSON does not upgrade raw v80 and exports every row', async () => {
    await seedLegacyV8Fixture();
    const json = await exportLegacyDatabaseJSON();
    const parsed = JSON.parse(json) as { version: number; tables: Record<string, unknown[]> };
    expect(parsed.tables.customers).toHaveLength(1);
    expect(parsed.tables.sales).toHaveLength(2);
    expect(parsed.tables.payments).toHaveLength(1);
    expect(parsed.tables.app_settings).toHaveLength(3);
    expect(parsed.tables.sync_meta).toHaveLength(1);
    expect(await readRawVersion()).toBe(80);
  });

  it('G5: round trip backup -> upgrade -> importDatabaseJSON into fresh DB', async () => {
    await seedLegacyV8Fixture();
    const backup = await exportLegacyDatabaseJSON();
    await db.open();
    db.close();
    await db.delete();
    await db.open();
    await importDatabaseJSON(backup);
    expect(await db.customers.count()).toBe(1);
    expect(await db.sales.count()).toBe(2);
    expect(await db.payments.count()).toBe(1);
    expect(await db.app_settings.count()).toBe(3);
    expect(await db.sync_meta.count()).toBe(0);
  });

  it('G6: v10 upgrade keeps total rows, one active row per key, losers soft-deleted', async () => {
    await seedLegacyV8Fixture();
    await db.open();
    expect(db.verno).toBe(10);

    const allSettings = await db.app_settings.where('key').equals('k1').toArray();
    expect(allSettings).toHaveLength(3);
    const active = allSettings.filter((r) => r.deleted_at === null);
    expect(active).toHaveLength(1);
    expect(active[0].id).toBe('k1-new');
    expect(allSettings.filter((r) => r.deleted_at !== null)).toHaveLength(2);
  });

  it('G7: ensureMigrated reconstructs initial_paid and enqueues one update per changed sale', async () => {
    await seedLegacyV8Fixture();
    await db.open();
    await ensureMigrated();
    expect(await countBillsMissingInitialPaid()).toEqual({ sales: 0, purchases: 0 });
    expect((await db.sales.get('sale-1'))?.initial_paid).toBe(300);
    expect((await db.sales.get('sale-2'))?.initial_paid).toBe(500);
    const prof = await customerRepo.getByIdWithProfile('cust-1');
    expect(prof?.customer.balance_receivable).toBe(600);
    const sq = await db.sync_queue.toArray();
    expect(sq).toHaveLength(2);
    expect(sq.every((q) => q.table_name === 'sales' && q.operation === 'update')).toBe(true);
  });

  it('G10: dedupe report contains only key/rows/id8/value_len/value_sha8 and no seeded text', async () => {
    await seedLegacyV8Fixture();
    await db.open();
    const rawReport = localStorage.getItem('app_settings_dedupe_report_v10');
    expect(rawReport).not.toBeNull();
    expect(rawReport!).not.toContain('SECRET_OLD_VALUE');
    expect(rawReport!).not.toContain('SECRET_MID_VALUE');
    expect(rawReport!).not.toContain('SECRET_NEW_VALUE');
    const report = JSON.parse(rawReport!) as Array<Record<string, unknown>>;
    expect(report).toHaveLength(1);
    expect(report[0].key).toBe('k1');
    expect(report[0].rows).toBe(3);

    expect(Object.keys(report[0]).sort()).toEqual([
      'key',
      'losers',
      'rows',
      'winner_id8',
      'winner_value_len',
      'winner_value_sha8',
    ]);
    const losers = report[0].losers as Array<Record<string, unknown>>;
    for (const l of losers) {
      expect(Object.keys(l).sort()).toEqual(['id8', 'value_len', 'value_sha8']);
    }
  });
});
