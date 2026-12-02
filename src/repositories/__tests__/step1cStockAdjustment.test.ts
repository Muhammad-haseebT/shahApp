import 'fake-indexeddb/auto';
import { beforeEach, describe, expect, it } from 'vitest';
import { db } from '../../db/database';
import {
  DEFAULT_EGGS_PER_TRAY,
  DEFAULT_TRAYS_PER_CRATE,
  EGG_PRODUCT_ID,
  formatStock,
  getLowStockThresholdPieces,
  getUnitPackSize,
  setEggsPerTray,
  setLowStockThresholdPieces,
  setTraysPerCrate,
  toBasePieces,
} from '../../lib/eggUnits';
import { productRepo } from '../index';
import type { CurrentUser } from '../../types/models';

const TEST_USER: CurrentUser = {
  id: 'user_test',
  name: 'Test Owner',
  business_name: 'Test Eggs',
  role: 'owner',
  business_id: 'biz_test',
};

describe('Step 1c & 1d: Stock Adjustment & Integrity', () => {
  beforeEach(async () => {
    setEggsPerTray(DEFAULT_EGGS_PER_TRAY);
    setTraysPerCrate(DEFAULT_TRAYS_PER_CRATE);
    setLowStockThresholdPieces(300);
    await db.transaction('rw', db.tables, async () => {
      for (const t of db.tables) await t.clear();
    });
    const now = new Date().toISOString();
    await db.products.put({
      id: EGG_PRODUCT_ID,
      business_id: TEST_USER.business_id,
      created_by: TEST_USER.id,
      created_at: now,
      updated_at: now,
      deleted_at: null,
      sync_status: 'pending',
      name: 'Egg',
      sku: 'EGG-01',
      unit: 'crate',
      default_sale_rate: 0,
      default_purchase_rate: 0,
      reorder_level: 300,
      note: '',
    });
  });

  it('50 crates opening = 18,000 eggs; Correction remove 3 trays; Correction add; Damage 2 trays', async () => {
    const openingQty = toBasePieces(50, 'crate', getUnitPackSize('crate'));
    expect(openingQty).toBe(18000);
    await productRepo.addStockMovement(
      { product_id: EGG_PRODUCT_ID, type: 'in', quantity: openingQty, reason: 'opening', party_name: 'Opening', movement_date: '2026-11-01', note: 'Opening: 50 crates' },
      TEST_USER
    );
    expect((await productRepo.getByIdWithStock(EGG_PRODUCT_ID))?.stock_qty).toBe(18000);

    // Correction remove 3 trays (-90)
    await productRepo.addStockMovement(
      { product_id: EGG_PRODUCT_ID, type: 'adjust', quantity: -toBasePieces(3, 'tray'), reason: 'correction', party_name: 'Correction', movement_date: '2026-11-02', note: 'Correction: 3 trays' },
      TEST_USER
    );
    expect((await productRepo.getByIdWithStock(EGG_PRODUCT_ID))?.stock_qty).toBe(17910);

    // Correction add 1 tray (+30)
    await productRepo.addStockMovement(
      { product_id: EGG_PRODUCT_ID, type: 'adjust', quantity: toBasePieces(1, 'tray'), reason: 'correction', party_name: 'Correction', movement_date: '2026-11-02', note: 'Correction: 1 tray' },
      TEST_USER
    );
    expect((await productRepo.getByIdWithStock(EGG_PRODUCT_ID))?.stock_qty).toBe(17940);

    // Damage 2 trays (-60)
    await productRepo.addStockMovement(
      { product_id: EGG_PRODUCT_ID, type: 'out', quantity: -toBasePieces(2, 'tray'), reason: 'damage', party_name: 'Damage', movement_date: '2026-11-03', note: 'Damage: 2 trays' },
      TEST_USER
    );
    const finalStock = await productRepo.getByIdWithStock(EGG_PRODUCT_ID);
    expect(finalStock?.stock_qty).toBe(17880);
    expect(formatStock(finalStock?.stock_qty ?? 0)).toBe('49 crates + 8 trays');

    const integrity = await productRepo.checkStockLedgerIntegrity();
    expect(integrity.ok).toBe(true);
    expect(integrity.issues).toEqual([]);
  });

  it('backdated getStockAsOf checks stock as of that date', async () => {
    await productRepo.addStockMovement(
      { product_id: EGG_PRODUCT_ID, type: 'in', quantity: 360, reason: 'opening', party_name: 'Opening', movement_date: '2026-11-01' },
      TEST_USER
    );
    await productRepo.addStockMovement(
      { product_id: EGG_PRODUCT_ID, type: 'in', quantity: 360, reason: 'purchase', party_name: 'Purchase', movement_date: '2026-11-05' },
      TEST_USER
    );
    expect(await productRepo.getStockAsOf(EGG_PRODUCT_ID, '2026-11-03')).toBe(360);
    expect(await productRepo.getStockAsOf(EGG_PRODUCT_ID, '2026-11-05')).toBe(720);
  });

  it('low-stock threshold works in crate, tray, and pc', async () => {
    setLowStockThresholdPieces(toBasePieces(1, 'crate'));
    expect(getLowStockThresholdPieces()).toBe(360);
    await productRepo.addStockMovement(
      { product_id: EGG_PRODUCT_ID, type: 'in', quantity: 300, reason: 'opening', party_name: 'Opening', movement_date: '2026-11-01' },
      TEST_USER
    );
    expect((await productRepo.getByIdWithStock(EGG_PRODUCT_ID))?.is_low_stock).toBe(true);

    setLowStockThresholdPieces(toBasePieces(5, 'tray'));
    expect(getLowStockThresholdPieces()).toBe(150);
    expect((await productRepo.getByIdWithStock(EGG_PRODUCT_ID))?.is_low_stock).toBe(false);
  });
});
