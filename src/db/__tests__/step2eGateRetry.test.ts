// @vitest-environment jsdom
import 'fake-indexeddb/auto';
import Dexie from 'dexie';
import { beforeEach, describe, expect, it } from 'vitest';
import { db } from '../database';
import { EGG_KHATA_DB_NAME, inspectLegacyDatabase } from '../preUpgradeGate';
import { customerRepo } from '../../repositories/index';
import { runInitialPaidMigration } from '../../repositories/dexie/initialPaidMigration';
import { defaultRunUpgradeAndMigrate } from '../../components/UpgradeGate';

const V10_STORES = {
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

async function seedV10LegacySales(count: number): Promise<void> {
  const raw = new Dexie(EGG_KHATA_DB_NAME);
  raw.version(10).stores(V10_STORES);
  await raw.open();
  const now = '2026-12-01T10:00:00.000Z';
  await raw.table('customers').add({
    id: 'c-legacy',
    name: 'Legacy Cust',
    phone: '0300-0000001',
    address: 'Addr',
    opening_balance: 0,
    balance_receivable: 500,
    business_id: 'biz-1',
    created_by: 'u1',
    created_at: now,
    updated_at: now,
    deleted_at: null,
    sync_status: 'synced',
  });
  const sales = [];
  for (let i = 0; i < count; i++) {
    sales.push({
      id: `s-${i + 1}`,
      bill_no: `INV-000${i + 1}`,
      customer_id: 'c-legacy',
      customer_name: 'Legacy Cust',
      bill_date: `2026-12-0${i + 1}`,
      due_date: `2026-12-1${i + 1}`,
      total_amount: 1000,
      paid_amount: 500,
      balance_amount: 500,
      status: 'partial',
      notes: '',
      business_id: 'biz-1',
      created_by: 'u1',
      created_at: `2026-12-0${i + 1}T10:00:00.000Z`,
      updated_at: now,
      deleted_at: null,
      sync_status: 'synced',
    });
  }
  await raw.table('sales').bulkAdd(sales);
  raw.close();
}

describe('Step 2e (F1) — UpgradeGate retry & money_v2_migration_done marker', () => {
  beforeEach(async () => {
    db.close();
    await db.delete();
  });

  it('F1-a: legacy DB (3 sales without initial_paid), db.open() only, restart -> gate shown again', async () => {
    await seedV10LegacySales(3);
    // Simulate db.open() completing v10 schema without running initial_paid migration
    await db.open();
    db.close();

    const info = await inspectLegacyDatabase();
    expect(info.exists).toBe(true);
    expect(info.dexieVersion).toBe(10);
    expect(info.needsUpgrade).toBe(true);
  });

  it('F1-b: migration throws -> restart -> gate shown again; rows unchanged', async () => {
    await seedV10LegacySales(3);
    await db.open();

    // Simulate failed migration (never writes marker)
    const before = await db.sales.toArray();
    expect(before.every((s) => s.initial_paid === undefined)).toBe(true);
    db.close();

    const info = await inspectLegacyDatabase();
    expect(info.needsUpgrade).toBe(true);

    await db.open();
    const after = await db.sales.toArray();
    expect(after.every((s) => s.initial_paid === undefined)).toBe(true);
  });

  it('F1-c: success -> marker written -> restart -> proceed; second migration changes nothing', async () => {
    await seedV10LegacySales(1);
    await db.open();
    await db.payments.add({
      id: 'p-1',
      party_type: 'customer',
      party_id: 'c-legacy',
      party_name: 'Legacy Cust',
      direction: 'in',
      amount: 500,
      payment_date: '2026-12-02',
      method: 'cash',
      reference_bill_id: null,
      note: '',
      business_id: 'biz-1',
      created_by: 'u1',
      created_at: '2026-12-02T10:00:00.000Z',
      updated_at: '2026-12-02T10:00:00.000Z',
      deleted_at: null,
      sync_status: 'synced',
    });

    const summary = await defaultRunUpgradeAndMigrate();
    expect(summary.result.summary.appliedUpdates).toBe(1);
    expect(summary.missingAfter).toEqual({ sales: 0, purchases: 0 });
    expect((await db.sales.get('s-1'))?.initial_paid).toBe(0);
    const prof = await customerRepo.getByIdWithProfile('c-legacy');
    expect(prof?.customer.balance_receivable).toBe(500);

    // Marker written after migration + verification succeed
    const marker = await db.sync_meta.get('money_v2_migration_done');
    expect(marker?.value).toBeTruthy();
    db.close();

    const infoAfter = await inspectLegacyDatabase();
    expect(infoAfter.needsUpgrade).toBe(false);

    await db.open();
    const second = await runInitialPaidMigration();
    expect(second.summary.appliedUpdates).toBe(0);
  });

  it('F1-d: fresh empty DB -> proceed and write marker', async () => {
    await db.open();
    db.close();

    const info = await inspectLegacyDatabase();
    expect(info.needsUpgrade).toBe(false);

    await db.open();
    const marker = await db.sync_meta.get('money_v2_migration_done');
    expect(marker?.value).toBeTruthy();
  });
});
