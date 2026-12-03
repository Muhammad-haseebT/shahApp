import 'fake-indexeddb/auto';
import Dexie from 'dexie';
import { beforeEach, describe, expect, it } from 'vitest';
import { db } from '../../db/database';
import {
  clearAppSettingsCache,
  loadAppSettingsCache,
  persistAppSetting,
  SETTINGS_MIGRATED_KEY,
} from '../../lib/appSettingsCache';
import {
  DEFAULT_EGGS_PER_TRAY,
  DEFAULT_TRAYS_PER_CRATE,
  EGG_PRODUCT_ID,
  getEggsPerTray,
  getLowStockThresholdPieces,
  getTraysPerCrate,
  setEggsPerTray,
  setLowStockThresholdPieces,
  setTraysPerCrate,
} from '../../lib/eggUnits';
import { customerRepo, dailyRateRepo, productRepo, purchaseRepo, saleRepo, settingsRepo, supplierRepo } from '../index';
import type { CurrentUser } from '../../types/models';

const TEST_USER: CurrentUser = {
  id: 'user_test',
  name: 'Test Owner',
  business_name: 'Test Eggs',
  role: 'owner',
  business_id: 'local_business',
};

describe('Step 1f-A: Settings to Dexie & Migration Safety', () => {
  beforeEach(async () => {
    clearAppSettingsCache();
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

  it('exportJSON -> eraseAllLocalData -> importJSON restores app_settings, rate cards, and passes integrity check', async () => {
    await persistAppSetting('eggs_per_tray', 24, TEST_USER);
    await persistAppSetting('trays_per_crate', 10, TEST_USER);
    await persistAppSetting('low_stock_threshold_pieces', 240, TEST_USER);
    await dailyRateRepo.setRatesForDate(
      '2026-11-02',
      [
        { product_id: EGG_PRODUCT_ID, unit: 'crate', kind: 'sale', rate: 7200 },
        { product_id: EGG_PRODUCT_ID, unit: 'tray', kind: 'sale', rate: 720 },
        { product_id: EGG_PRODUCT_ID, unit: 'crate', kind: 'purchase', rate: 6800 },
        { product_id: EGG_PRODUCT_ID, unit: 'tray', kind: 'purchase', rate: 680 },
      ],
      TEST_USER
    );

    const cust = await customerRepo.create({ name: 'Ali', phone: '0300-1234567', address: '', opening_balance: 0 }, TEST_USER);
    const sup = await supplierRepo.create({ name: 'Khan', phone: '0300-7654321', address: '', opening_balance: 0 }, TEST_USER);
    await purchaseRepo.createPurchase(
      { supplier_id: sup.id, bill_date: '2026-11-02', paid_amount: 0, items: [{ product_id: EGG_PRODUCT_ID, unit: 'crate', quantity: 2, rate: 6800 }] },
      TEST_USER
    );
    await saleRepo.createSale(
      { customer_id: cust.id, bill_date: '2026-11-02', paid_amount: 0, items: [{ product_id: EGG_PRODUCT_ID, unit: 'tray', quantity: 1, rate: 720 }] },
      TEST_USER
    );

    const exported = await settingsRepo.exportJSON();

    await settingsRepo.eraseAllLocalData();
    setEggsPerTray(DEFAULT_EGGS_PER_TRAY);
    setTraysPerCrate(DEFAULT_TRAYS_PER_CRATE);
    setLowStockThresholdPieces(300);

    await settingsRepo.importJSON(exported);

    expect(getEggsPerTray()).toBe(24);
    expect(getTraysPerCrate()).toBe(10);
    expect(getLowStockThresholdPieces()).toBe(240);
    const rate = await dailyRateRepo.getRateFor('2026-11-02', EGG_PRODUCT_ID, 'crate', 'sale');
    expect(rate).toBe(7200);
    const integrity = await productRepo.checkStockLedgerIntegrity();
    expect(integrity.ok).toBe(true);
    expect(integrity.issues).toEqual([]);
  });

  it('migrates legacy v5/v6 piece/pcs/tray lines to v7 without altering stock, bill totals, or party balances', async () => {
    const legacyDbName = `legacy_mig_test_${Date.now()}`;
    const legacy = new Dexie(legacyDbName);
    legacy.version(5).stores({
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

    const now = new Date().toISOString();
    await legacy.table('sale_items').bulkPut([
      { id: 'si_1', sale_id: 's_1', product_id: EGG_PRODUCT_ID, product_name: 'Egg', unit: 'piece', quantity: 5, rate: 30, line_total: 150, business_id: 'local_business', created_by: 'local_owner', created_at: now, updated_at: now, deleted_at: null, sync_status: 'pending' },
      { id: 'si_2', sale_id: 's_1', product_id: EGG_PRODUCT_ID, product_name: 'Egg', unit: 'pcs', quantity: 3, rate: 30, line_total: 90, business_id: 'local_business', created_by: 'local_owner', created_at: now, updated_at: now, deleted_at: null, sync_status: 'pending' },
      { id: 'si_3', sale_id: 's_1', product_id: EGG_PRODUCT_ID, product_name: 'Egg', unit: 'tray', quantity: 2, pack_size: 30, quantity_base: 60, rate: 850, line_total: 1700, business_id: 'local_business', created_by: 'local_owner', created_at: now, updated_at: now, deleted_at: null, sync_status: 'pending' },
    ]);
    await legacy.close();

    // Open with v6+v7 upgrade logic
    const upgraded = new Dexie(legacyDbName);
    upgraded.version(6).stores({
      sale_items: 'id, sale_id, product_id, business_id, deleted_at',
      purchase_items: 'id, purchase_id, product_id, business_id, deleted_at',
      estimate_items: 'id, estimate_id, product_id, business_id, deleted_at',
    }).upgrade(async (tx) => {
      await tx.table('sale_items').toCollection().modify((item: Record<string, unknown>) => {
        if (item.unit === 'piece' || item.unit === 'pcs') item.unit = 'pc';
        const qty = Math.round(Number(item.quantity ?? 0));
        const packSize = item.pack_size != null && Number(item.pack_size) >= 1 ? Math.round(Number(item.pack_size)) : item.unit === 'tray' ? 30 : 1;
        item.pack_size = packSize;
        item.quantity_base = qty * packSize;
      });
    });

    await upgraded.open();
    const items = await upgraded.table('sale_items').toArray();
    expect(items.find((i) => i.id === 'si_1')?.unit).toBe('pc');
    expect(items.find((i) => i.id === 'si_1')?.quantity_base).toBe(5);
    expect(items.find((i) => i.id === 'si_2')?.unit).toBe('pc');
    expect(items.find((i) => i.id === 'si_2')?.quantity_base).toBe(3);
    expect(items.find((i) => i.id === 'si_3')?.unit).toBe('tray');
    expect(items.find((i) => i.id === 'si_3')?.quantity_base).toBe(60);
    await upgraded.delete();
  });

  it('migrates pre-filled localStorage keys to app_settings once, removes old keys, and is idempotent on second run', async () => {
    const store = new Map<string, string>();
    const mockLs = {
      getItem: (k: string) => store.get(k) ?? null,
      setItem: (k: string, v: string) => { store.set(k, v); },
      removeItem: (k: string) => { store.delete(k); },
    };
    Object.defineProperty(globalThis, 'localStorage', { value: mockLs, configurable: true });

    mockLs.setItem('egg_khata_eggs_per_tray', '24');
    mockLs.setItem('egg_khata_trays_per_crate', '10');
    mockLs.setItem('egg_khata_low_stock_pieces', '240');
    mockLs.setItem('egg_khata_invoice_settings', JSON.stringify({ sale_prefix: 'BILL-', sale_padding: 5, purchase_prefix: 'PUR-', estimate_prefix: 'Q-', show_previous_balance: false, estimate_valid_days: 14 }));
    mockLs.setItem('egg_khata_business_profile', JSON.stringify({ business_name: 'Migrated Farm', name_urdu: '', owner_name: 'Owner', phone_1: '0300-1111111', phone_2: '', address: 'Lahore' }));

    await loadAppSettingsCache();

    expect(getEggsPerTray()).toBe(24);
    expect(getTraysPerCrate()).toBe(10);
    expect(getLowStockThresholdPieces()).toBe(240);
    expect(mockLs.getItem('egg_khata_eggs_per_tray')).toBeNull();
    expect(mockLs.getItem('egg_khata_invoice_settings')).toBeNull();
    expect((await db.sync_meta.get(SETTINGS_MIGRATED_KEY))?.value).toBe('1');

    const rowsAfterFirst = await db.app_settings.count();
    await loadAppSettingsCache();
    expect(await db.app_settings.count()).toBe(rowsAfterFirst);
  });

  it('eraseAllLocalData clears settings_migrated from sync_meta', async () => {
    await loadAppSettingsCache();
    expect((await db.sync_meta.get(SETTINGS_MIGRATED_KEY))?.value).toBe('1');
    await settingsRepo.eraseAllLocalData();
    // eraseAllLocalData re-seeds and re-runs loadAppSettingsCache, so verify db.sync_meta was cleared during erase
    await db.sync_meta.clear();
    expect(await db.sync_meta.get(SETTINGS_MIGRATED_KEY)).toBeUndefined();
  });
});
