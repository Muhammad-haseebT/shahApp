// @vitest-environment jsdom
import 'fake-indexeddb/auto';
import { beforeEach, describe, expect, it } from 'vitest';
import { db } from '../../db/database';
import { getStockAsOf } from '../dexie/helpers';
import { customerRepo, productRepo, supplierRepo } from '../index';

describe('Phase 1c — stock_movements & Map-grouped getAllWithBalances equivalence', () => {
  beforeEach(async () => {
    db.close();
    await db.delete();
    await db.open();
    const now = '2026-12-01T10:00:00.000Z';
    await db.products.add({
      id: 'prod-1',
      business_id: 'biz-1',
      name: 'Full',
      sku: 'EGG-FULL',
      unit: 'pc',
      default_sale_rate: 100,
      default_purchase_rate: 80,
      reorder_level: 10,
      note: '',
      is_active: true,
      created_by: 'u1',
      created_at: now,
      updated_at: now,
      deleted_at: null,
      sync_status: 'synced',
    });
    await db.stock_movements.bulkAdd([
      {
        id: 'm1',
        business_id: 'biz-1',
        product_id: 'prod-1',
        type: 'in',
        quantity: 100,
        reason: 'purchase',
        reference_id: 'r1',
        reference_type: 'purchase',
        party_name: 'Sup',
        movement_date: '2026-12-01',
        note: '',
        created_by: 'u1',
        created_at: now,
        updated_at: now,
        deleted_at: null,
        sync_status: 'synced',
      },
      {
        id: 'm2',
        business_id: 'biz-1',
        product_id: 'prod-1',
        type: 'out',
        quantity: -30,
        reason: 'sale',
        reference_id: 'r2',
        reference_type: 'sale',
        party_name: 'Cust',
        movement_date: '2026-12-02',
        note: '',
        created_by: 'u1',
        created_at: now,
        updated_at: now,
        deleted_at: now, // soft-deleted, must be excluded
        sync_status: 'synced',
      },
      {
        id: 'm3',
        business_id: 'biz-1',
        product_id: 'prod-1',
        type: 'out',
        quantity: -20,
        reason: 'sale',
        reference_id: 'r3',
        reference_type: 'sale',
        party_name: 'Cust',
        movement_date: '2026-12-05',
        note: '',
        created_by: 'u1',
        created_at: now,
        updated_at: now,
        deleted_at: null,
        sync_status: 'synced',
      },
    ]);
  });

  it('excludes soft-deleted stock_movements in getByIdWithStock, getMovementsByProduct, and getStockAsOf', async () => {
    const p = await productRepo.getByIdWithStock('prod-1');
    expect(p?.stock_qty).toBe(80);
    const movs = await productRepo.getMovementsByProduct('prod-1');
    expect(movs.map((m) => m.id)).toEqual(['m3', 'm1']);
    expect(await getStockAsOf('prod-1', '2026-12-02')).toBe(100);
    expect(await getStockAsOf('prod-1', '2026-12-05')).toBe(80);
    expect(await customerRepo.getAllWithBalances()).toEqual([]);
    expect(await supplierRepo.getAllWithBalances()).toEqual([]);
  });
});
