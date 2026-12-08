import 'fake-indexeddb/auto';
// @ts-expect-error node:fs is available in vitest
import fs from 'node:fs';
// @ts-expect-error node:path is available in vitest
import path from 'node:path';
import Dexie from 'dexie';
import { describe, it, expect, beforeEach } from 'vitest';
import { db } from '../../db/database';

describe('Step 1d — app_settings v10 upgrade & no unique index (T5, T9)', () => {
  beforeEach(async () => {
    await db.delete();
  });

  it('T5: v9 -> v10 dedupes active app_settings deterministically and is idempotent', async () => {
    const raw = new Dexie(db.name);
    raw.version(9).stores({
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
    await raw.open();
    await raw.table('app_settings').bulkAdd([
      { id: 'inv-1', key: 'invoice_settings', value: { v: 1 }, business_id: 'b1', created_by: 'u1', created_at: '2026-12-01T10:00:00.000Z', updated_at: '2026-12-01T10:00:00.000Z', deleted_at: null, sync_status: 'synced' },
      { id: 'inv-2', key: 'invoice_settings', value: { v: 2 }, business_id: 'b1', created_by: 'u1', created_at: '2026-12-01T11:00:00.000Z', updated_at: '2026-12-01T11:00:00.000Z', deleted_at: null, sync_status: 'synced' },
      { id: 'inv-3', key: 'invoice_settings', value: { v: 3 }, business_id: 'b1', created_by: 'u1', created_at: '2026-12-01T12:00:00.000Z', updated_at: '2026-12-01T12:00:00.000Z', deleted_at: null, sync_status: 'synced' },
      { id: 'a1', key: 'business_profile', value: { n: 'A' }, business_id: 'b1', created_by: 'u1', created_at: '2026-12-01T10:00:00.000Z', updated_at: '2026-12-01T10:00:00.000Z', deleted_at: null, sync_status: 'synced' },
      { id: 'b2', key: 'business_profile', value: { n: 'B' }, business_id: 'b1', created_by: 'u1', created_at: '2026-12-01T10:00:00.000Z', updated_at: '2026-12-01T10:00:00.000Z', deleted_at: null, sync_status: 'synced' },
      { id: 'pao-1', key: 'payment_allocation_opening', value: 'bills_first', business_id: 'b1', created_by: 'u1', created_at: '2026-12-01T10:00:00.000Z', updated_at: '2026-12-01T10:00:00.000Z', deleted_at: null, sync_status: 'synced' },
    ]);
    await raw.table('sales').bulkAdd([
      { id: 's1', bill_no: 'INV-1', customer_id: 'c1', bill_date: '2026-12-01', due_date: '2026-12-08', total_amount: 100, paid_amount: 0, balance_amount: 100, status: 'unpaid', business_id: 'b1', created_by: 'u1', created_at: '2026-12-01T10:00:00.000Z', updated_at: '2026-12-01T10:00:00.000Z', deleted_at: null, sync_status: 'synced' },
      { id: 's2', bill_no: 'INV-2', customer_id: 'c1', bill_date: '2026-12-01', due_date: '2026-12-08', total_amount: 200, paid_amount: 0, balance_amount: 200, status: 'unpaid', business_id: 'b1', created_by: 'u1', created_at: '2026-12-01T10:00:00.000Z', updated_at: '2026-12-01T10:00:00.000Z', deleted_at: null, sync_status: 'synced' },
    ]);
    await raw.table('payments').add({ id: 'pay1', party_type: 'customer', party_id: 'c1', payment_date: '2026-12-01', direction: 'in', amount: 50, method: 'cash', business_id: 'b1', created_by: 'u1', created_at: '2026-12-01T10:00:00.000Z', updated_at: '2026-12-01T10:00:00.000Z', deleted_at: null, sync_status: 'synced' });
    await raw.table('sync_queue').add({ id: 'sq1', table_name: 'sales', record_id: 's1', operation: 'create', payload: {}, timestamp: '2026-12-01T10:00:00.000Z', sync_status: 'pending', business_id: 'b1', created_by: 'u1' });
    raw.close();

    await db.open();
    const allSettings = await db.app_settings.toArray();
    const activeSettings = allSettings.filter((r) => r.deleted_at === null);
    expect(allSettings).toHaveLength(6);
    expect(activeSettings).toHaveLength(3);
    expect(activeSettings.find((r) => r.key === 'invoice_settings')?.id).toBe('inv-3');
    expect(activeSettings.find((r) => r.key === 'business_profile')?.id).toBe('b2');
    expect(allSettings.filter((r) => r.deleted_at !== null)).toHaveLength(3);
    expect(await db.sales.count()).toBe(2);
    expect(await db.payments.count()).toBe(1);
    expect(await db.sync_queue.count()).toBe(1);

    // Reopen -> idempotent
    db.close();
    await db.open();
    expect(await db.app_settings.count()).toBe(6);
    expect(await db.app_settings.filter((r) => r.deleted_at === null).count()).toBe(3);

    // Fresh DB opens with 0 rows
    await db.delete();
    await db.open();
    expect(await db.app_settings.count()).toBe(0);
  });

  it('T9: database.ts has no unique index on app_settings', () => {
    const src = fs.readFileSync(path.resolve('src/db/database.ts'), 'utf8');
    expect(src).not.toContain('&[business_id+key]');
    expect(src).not.toContain('&business_id');
  });
});
