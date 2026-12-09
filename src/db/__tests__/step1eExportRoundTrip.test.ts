import 'fake-indexeddb/auto';
import { describe, it, expect, beforeEach } from 'vitest';
import { db } from '../database';
import { exportDatabaseJSON, importDatabaseJSON } from '../seed';

describe('Step 1e — exportDatabaseJSON -> importDatabaseJSON round-trip', () => {
  beforeEach(async () => {
    await db.delete();
    await db.open();
  });

  it('round-trips every table except sync_meta (which importDatabaseJSON intentionally skips)', async () => {
    const now = '2026-12-08T10:00:00.000Z';
    await db.roles.add({ id: 'r1', name: 'owner', permissions: [] } as never);
    await db.users.add({ id: 'u1', name: 'U', phone_or_email: '0300-0000000', role_id: 'r1', business_id: 'b1', created_by: 'u1', created_at: now, updated_at: now, deleted_at: null, sync_status: 'synced' } as never);
    await db.products.add({ id: 'p1', name: 'Eggs', sku: 'E1', unit: 'pc', base_price: 100, purchase_price: 80, stock_quantity: 10, min_stock_alert: 1, created_at: now, updated_at: now, deleted_at: null } as never);
    await db.stock_movements.add({ id: 'sm1', product_id: 'p1', type: 'stock_in', quantity: 10, reference_id: 'pur1', movement_date: '2026-12-08', business_id: 'b1', created_by: 'u1', created_at: now, updated_at: now, deleted_at: null, sync_status: 'synced' } as never);
    await db.customers.add({ id: 'c1', name: 'C1', phone: '0300-1111111', address: 'A', opening_balance: 0, balance_receivable: 0, business_id: 'b1', created_by: 'u1', created_at: now, updated_at: now, deleted_at: null, sync_status: 'synced' } as never);
    await db.suppliers.add({ id: 'sup1', name: 'S1', phone: '0300-2222222', address: 'A', opening_balance: 0, balance_payable: 0, business_id: 'b1', created_by: 'u1', created_at: now, updated_at: now, deleted_at: null, sync_status: 'synced' } as never);
    await db.sales.add({ id: 's1', bill_no: 'INV-1', customer_id: 'c1', customer_name: 'C1', bill_date: '2026-12-08', due_date: '2026-12-15', total_amount: 100, paid_amount: 0, initial_paid: 0, balance_amount: 100, status: 'unpaid', business_id: 'b1', created_by: 'u1', created_at: now, updated_at: now, deleted_at: null, sync_status: 'synced' } as never);
    await db.sale_items.add({ id: 'si1', sale_id: 's1', product_id: 'p1', product_name: 'Eggs', unit: 'pc', quantity: 1, rate: 100, line_total: 100, business_id: 'b1', created_by: 'u1', created_at: now, updated_at: now, deleted_at: null, sync_status: 'synced' } as never);
    await db.purchases.add({ id: 'pur1', bill_no: 'PU-1', supplier_id: 'sup1', supplier_name: 'S1', bill_date: '2026-12-08', total_amount: 80, paid_amount: 0, initial_paid: 0, balance_amount: 80, status: 'unpaid', business_id: 'b1', created_by: 'u1', created_at: now, updated_at: now, deleted_at: null, sync_status: 'synced' } as never);
    await db.purchase_items.add({ id: 'pi1', purchase_id: 'pur1', product_id: 'p1', product_name: 'Eggs', unit: 'pc', quantity: 1, rate: 80, line_total: 80, business_id: 'b1', created_by: 'u1', created_at: now, updated_at: now, deleted_at: null, sync_status: 'synced' } as never);
    await db.estimates.add({ id: 'e1', estimate_no: 'EST-1', customer_id: 'c1', customer_name: 'C1', estimate_date: '2026-12-08', valid_until: '2026-12-15', total_amount: 100, status: 'draft', business_id: 'b1', created_by: 'u1', created_at: now, updated_at: now, deleted_at: null, sync_status: 'synced' } as never);
    await db.estimate_items.add({ id: 'ei1', estimate_id: 'e1', product_id: 'p1', product_name: 'Eggs', unit: 'pc', quantity: 1, rate: 100, line_total: 100, business_id: 'b1', created_by: 'u1', created_at: now, updated_at: now, deleted_at: null, sync_status: 'synced' } as never);
    await db.payments.add({ id: 'pay1', party_type: 'customer', party_id: 'c1', payment_date: '2026-12-08', direction: 'in', amount: 50, method: 'cash', business_id: 'b1', created_by: 'u1', created_at: now, updated_at: now, deleted_at: null, sync_status: 'synced' } as never);
    await db.expenses.add({ id: 'ex1', category: 'Misc', amount: 20, expense_date: '2026-12-08', business_id: 'b1', created_by: 'u1', created_at: now, updated_at: now, deleted_at: null, sync_status: 'synced' } as never);
    await db.counters.add({ id: 'cnt1', key: 'sale', value: 1, business_id: 'b1', created_by: 'u1', created_at: now, updated_at: now, deleted_at: null, sync_status: 'synced' } as never);
    await db.daily_rates.add({ id: 'dr1', rate_date: '2026-12-08', product_id: 'p1', unit: 'pc', kind: 'sale', rate: 100, business_id: 'b1', created_by: 'u1', created_at: now, updated_at: now, deleted_at: null, sync_status: 'synced' } as never);
    await db.app_settings.add({ id: 'as1', key: 'invoice_settings', value: { a: 1 }, business_id: 'b1', created_by: 'u1', created_at: now, updated_at: now, deleted_at: null, sync_status: 'synced' } as never);
    await db.sync_queue.add({ id: 'sq1', table_name: 'sales', record_id: 's1', operation: 'create', payload: {}, timestamp: now, sync_status: 'pending', business_id: 'b1', created_by: 'u1' } as never);
    await db.sync_meta.put({ key: 'cursor_sales', value: now });

    const json = await exportDatabaseJSON();
    const parsed = JSON.parse(json) as { tables: Record<string, unknown[]> };
    for (const table of db.tables) {
      expect(parsed.tables[table.name]).toHaveLength(1);
    }

    await db.delete();
    await db.open();
    await importDatabaseJSON(json);

    for (const table of db.tables) {
      const expected = table.name === 'sync_meta' ? 0 : 1;
      expect(await table.count(), `table ${table.name}`).toBe(expected);
    }
  });
});
