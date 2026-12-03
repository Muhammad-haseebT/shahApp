import 'fake-indexeddb/auto';
import { describe, expect, it } from 'vitest';
import { db } from '../../db/database';
import { resolveLineUnitAndPackSize } from '../../lib/eggUnits';
import { productRepo } from '../index';
import { generateUUID } from '../../lib/uuid';

describe('Phase 1: pack_size registry resolution & integrity rules', () => {
  it('computes pack_size from registry and rejects unknown units or conflicting pack_size', () => {
    expect(resolveLineUnitAndPackSize('crate')).toEqual({ unit: 'crate', packSize: 360 });
    expect(resolveLineUnitAndPackSize('tray')).toEqual({ unit: 'tray', packSize: 30 });
    expect(resolveLineUnitAndPackSize('pc')).toEqual({ unit: 'pc', packSize: 1 });
    expect(() => resolveLineUnitAndPackSize('dozen')).toThrow(/Valid unit/i);
    expect(() => resolveLineUnitAndPackSize('crate', 1)).toThrow(/Conflicting pack_size/i);
  });

  it('checkStockLedgerIntegrity flags crate pack_size <= tray pack_size and quantity_base mismatch', async () => {
    const now = new Date().toISOString();
    const saleId = generateUUID();
    const itemId = generateUUID();

    await db.sales.add({
      id: saleId,
      business_id: 'biz-test',
      bill_no: 'S-BAD-1',
      customer_id: generateUUID(),
      customer_name: 'Test',
      bill_date: '2026-12-01',
      due_date: '2026-12-01',
      total_amount: 1000,
      paid_amount: 0,
      balance_amount: 1000,
      status: 'unpaid',
      notes: '',
      created_by: 'test',
      created_at: now,
      updated_at: now,
      deleted_at: null,
      sync_status: 'pending',
    });
    await db.sale_items.add({
      id: itemId,
      business_id: 'biz-test',
      sale_id: saleId,
      product_id: generateUUID(),
      product_name: 'Eggs',
      unit: 'crate',
      quantity: 10,
      pack_size: 1,
      quantity_base: 3600,
      rate: 100,
      line_total: 1000,
      created_by: 'test',
      created_at: now,
      updated_at: now,
      deleted_at: null,
      sync_status: 'pending',
    });

    const res = await productRepo.checkStockLedgerIntegrity();
    expect(res.ok).toBe(false);
    expect(res.issues.some((i: string) => i.includes('crate pack_size (1) must be > tray pack_size'))).toBe(true);
    expect(res.issues.some((i: string) => i.includes('quantity_base (3600) != quantity (10) x pack_size (1)'))).toBe(true);

    await db.sale_items.delete(itemId);
    await db.sales.delete(saleId);
  });
});
