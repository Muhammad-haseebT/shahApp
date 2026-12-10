// @vitest-environment jsdom
import 'fake-indexeddb/auto';
import Dexie from 'dexie';
import { beforeEach, describe, expect, it } from 'vitest';
import { db, DB_TARGET_DEXIE_VERSION } from '../database';
import { EGG_KHATA_DB_NAME, inspectLegacyDatabase, MONEY_V2_DONE_KEY } from '../preUpgradeGate';
import { countBillsMissingInitialPaid } from '../../repositories/dexie/initialPaidMigration';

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

describe('Step 2f (A1-A3) — Gate gaps', () => {
  beforeEach(async () => {
    db.close();
    await db.delete();
  });

  it('A1: marker done present on older Dexie version -> needsUpgrade = dexieVersion < target (true)', async () => {
    const raw = new Dexie(EGG_KHATA_DB_NAME);
    raw.version(8).stores(V8_STORES);
    await raw.open();
    await raw.table('sync_meta').put({ key: MONEY_V2_DONE_KEY, value: 'done' });
    raw.close();

    const info = await inspectLegacyDatabase();
    expect(info.dexieVersion).toBe(8);
    expect(info.targetDexieVersion).toBe(DB_TARGET_DEXIE_VERSION);
    expect(info.needsUpgrade).toBe(true);
  });

  it('A2-pre: needs_review marker re-shows gate and automatic nothing-missing path never overwrites needs_review', async () => {
    await db.open();
    await db.sync_meta.put({ key: MONEY_V2_DONE_KEY, value: 'needs_review' });
    db.close();

    const info = await inspectLegacyDatabase();
    expect(info.needsUpgrade).toBe(true);

    await db.open();
    const marker = await db.sync_meta.get(MONEY_V2_DONE_KEY);
    expect(marker?.value).toBe('needs_review');
  });

  it('A3: soft-deleted bill without initial_paid is excluded by both countBillsMissingInitialPaid and gate', async () => {
    await db.open();
    const now = '2026-12-01T10:00:00.000Z';
    await db.sales.add({
      id: 's-void',
      business_id: 'biz-1',
      bill_no: 'INV-VOID',
      customer_id: 'c1',
      customer_name: 'C1',
      bill_date: '2026-12-01',
      due_date: '2026-12-08',
      total_amount: 1000,
      discount_amount: 0,
      paid_amount: 0,
      balance_amount: 1000,
      status: 'unpaid',
      notes: '',
      created_by: 'u1',
      created_at: now,
      updated_at: now,
      deleted_at: now,
      sync_status: 'synced',
    });

    const missing = await countBillsMissingInitialPaid();
    expect(missing).toEqual({ sales: 0, purchases: 0 });
    db.close();

    const info = await inspectLegacyDatabase();
    expect(info.needsUpgrade).toBe(false);
  });
});
