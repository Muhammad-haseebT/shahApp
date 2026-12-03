import 'fake-indexeddb/auto';
import { beforeEach, describe, expect, it } from 'vitest';
import { db } from '../../db/database';
import {
  DEFAULT_EGGS_PER_TRAY,
  DEFAULT_TRAYS_PER_CRATE,
  EGG_PRODUCT_ID,
  formatPerEggRate,
  formatStock,
  formatUnitDescription,
  setEggsPerTray,
  setTraysPerCrate,
} from '../../lib/eggUnits';
import { customerRepo, dailyRateRepo, productRepo, purchaseRepo, saleRepo, supplierRepo } from '../index';
import type { CurrentUser } from '../../types/models';

const TEST_USER: CurrentUser = {
  id: 'user_test',
  name: 'Test Owner',
  business_name: 'Test Eggs',
  role: 'owner',
  business_id: 'biz_test',
};

describe('Step 1: Units, Rate Card & Stock Integrity', () => {
  let customerId = '';
  let supplierId = '';

  beforeEach(async () => {
    setEggsPerTray(DEFAULT_EGGS_PER_TRAY);
    setTraysPerCrate(DEFAULT_TRAYS_PER_CRATE);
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
      default_sale_rate: 10000,
      default_purchase_rate: 9000,
      reorder_level: 300,
      note: '',
    });
    const c = await customerRepo.create({ name: 'Test Customer', phone: '0300-1234567', address: '', opening_balance: 0 }, TEST_USER);
    const s = await supplierRepo.create({ name: 'Test Supplier', phone: '0300-7654321', address: '', opening_balance: 0 }, TEST_USER);
    customerId = c.id;
    supplierId = s.id;
  });

  it('deducts 360 for crate, 30 for tray, 1 for pc, and 820 for mixed bill (2 crates + 3 trays + 10 pc)', async () => {
    await productRepo.addStockMovement(
      { product_id: EGG_PRODUCT_ID, type: 'in', quantity: 2000, reason: 'opening', party_name: 'Opening Stock', movement_date: '2026-11-01' },
      TEST_USER
    );
    const sale = await saleRepo.createSale(
      {
        customer_id: customerId,
        bill_date: '2026-11-02',
        paid_amount: 0,
        items: [
          { product_id: EGG_PRODUCT_ID, unit: 'crate', quantity: 2, rate: 10000 },
          { product_id: EGG_PRODUCT_ID, unit: 'tray', quantity: 3, rate: 850 },
          { product_id: EGG_PRODUCT_ID, unit: 'pc', quantity: 10, rate: 30 },
        ],
      },
      TEST_USER
    );
    expect(sale.total_amount).toBe(2 * 10000 + 3 * 850 + 10 * 30);
    const pieces = await saleRepo.getSaleMovementPieces(sale.id);
    expect(pieces).toBe(820);
    const stock = await productRepo.getByIdWithStock(EGG_PRODUCT_ID);
    expect(stock?.stock_qty).toBe(2000 - 820);
  });

  it('rejects missing or unknown unit in saleRepo and purchaseRepo', async () => {
    await expect(
      saleRepo.createSale(
        {
          customer_id: customerId,
          bill_date: '2026-11-02',
          paid_amount: 0,
          items: [{ product_id: EGG_PRODUCT_ID, unit: 'dozen' as never, quantity: 1, rate: 300 }],
        },
        TEST_USER
      )
    ).rejects.toThrow(/Valid unit/);

    await expect(
      purchaseRepo.createPurchase(
        {
          supplier_id: supplierId,
          bill_date: '2026-11-02',
          paid_amount: 0,
          items: [{ product_id: EGG_PRODUCT_ID, unit: undefined, quantity: 1, rate: 300 }],
        },
        TEST_USER
      )
    ).rejects.toThrow(/Valid unit/);
  });

  it('preserves old line pack_size when eggs_per_tray or trays_per_crate changes later', async () => {
    const p = await purchaseRepo.createPurchase(
      {
        supplier_id: supplierId,
        bill_date: '2026-11-02',
        paid_amount: 0,
        items: [{ product_id: EGG_PRODUCT_ID, unit: 'crate', quantity: 1, rate: 9000 }],
      },
      TEST_USER
    );
    setEggsPerTray(24);
    setTraysPerCrate(10);
    const detail = await purchaseRepo.getByIdWithItems(p.id);
    expect(detail?.items[0].pack_size).toBe(360);
    expect(detail?.items[0].quantity_base).toBe(360);
  });

  it('updates stock_movements note to new billNo when editing sale or purchase', async () => {
    const p = await purchaseRepo.createPurchase(
      {
        supplier_id: supplierId,
        bill_date: '2026-11-02',
        manual_number: 'PU-OLD',
        paid_amount: 0,
        items: [{ product_id: EGG_PRODUCT_ID, unit: 'crate', quantity: 1, rate: 9000 }],
      },
      TEST_USER
    );
    await purchaseRepo.updatePurchase(
      p.id,
      {
        supplier_id: supplierId,
        bill_date: '2026-11-02',
        manual_number: 'PU-NEW',
        paid_amount: 0,
        items: [{ product_id: EGG_PRODUCT_ID, unit: 'crate', quantity: 2, rate: 9000 }],
      },
      TEST_USER
    );
    const moves = await db.stock_movements.where('reference_id').equals(p.id).filter((m) => m.deleted_at === null).toArray();
    expect(moves[0].note).toBe('PU-NEW');
  });

  it('formats stock in crates, trays, eggs and PDF descriptions cleanly', async () => {
    expect(formatStock(2 * 360 + 5 * 30 + 7)).toBe('2 crates + 5 trays + 7 eggs');
    expect(formatStock(360)).toBe('1 crate');
    expect(formatStock(0)).toBe('0 eggs');
    expect(formatUnitDescription('crate', 360)).toBe('Egg (Crate of 360)');
    expect(formatUnitDescription('tray', 30)).toBe('Egg (Tray of 30)');
    expect(formatUnitDescription('pc', 1)).toBe('Egg (Piece)');
  });

  it('resolves crate/tray rates from dailyRateRepo and formats per-egg rate', async () => {
    await dailyRateRepo.setRatesForDate(
      '2026-11-02',
      [
        { product_id: EGG_PRODUCT_ID, unit: 'crate', kind: 'sale', rate: 10800 },
        { product_id: EGG_PRODUCT_ID, unit: 'tray', kind: 'sale', rate: 900 },
        { product_id: EGG_PRODUCT_ID, unit: 'crate', kind: 'purchase', rate: 10080 },
        { product_id: EGG_PRODUCT_ID, unit: 'tray', kind: 'purchase', rate: 840 },
      ],
      TEST_USER
    );
    expect(await dailyRateRepo.getRateFor('2026-11-02', EGG_PRODUCT_ID, 'crate', 'sale')).toBe(10800);
    expect(await dailyRateRepo.getRateFor('2026-11-02', EGG_PRODUCT_ID, 'tray', 'purchase')).toBe(840);
    expect(formatPerEggRate(10800, 360)).toBe('30.0');
  });
});
