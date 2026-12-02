import 'fake-indexeddb/auto';
import { beforeEach, describe, expect, it } from 'vitest';
import { db } from '../../db/database';
import { seedDatabaseIfEmpty } from '../../db/seed';
import { EGG_PRODUCT_ID, formatStock, getEggsPerTray, toBasePieces } from '../../lib/eggUnits';
import { customerRepo, purchaseRepo, saleRepo, supplierRepo } from '../index';
import type { CurrentUser } from '../../types/models';

const USER: CurrentUser = {
  id: 'local_owner',
  business_id: 'local_business',
  name: 'Syed Asghar Ali Kazmi',
  business_name: 'Kazmi Eggs Traders',
  role: 'owner',
};

describe('Step 1 — Form validation & stock banner', () => {
  beforeEach(async () => {
    await db.delete();
    await db.open();
    await seedDatabaseIfEmpty();
  });

  // ─── 1a: Paid > total rejected ──────────────────────────────────────────────

  it('S1-1: saleRepo.createSale rejects paid_amount > total with a validation error', async () => {
    const cust = await customerRepo.create(
      { name: 'Test Customer', phone: '', address: '', opening_balance: 0 },
      USER
    );
    // 2 trays × 850 = 1700 total; paid = 2000 → should throw
    await expect(
      saleRepo.createSale(
        {
          customer_id: cust.id,
          paid_amount: 2000,
          items: [{ product_id: EGG_PRODUCT_ID, unit: 'tray', quantity: 2, rate: 850 }],
        },
        USER
      )
    ).rejects.toThrow('Paid amount cannot exceed bill total');
  });

  it('S1-2: purchaseRepo.createPurchase rejects paid_amount > total with a validation error', async () => {
    const supp = await supplierRepo.create(
      { name: 'Test Supplier', phone: '', address: '', opening_balance: 0 },
      USER
    );
    // 3 trays × 780 = 2340 total; paid = 3000 → should throw
    await expect(
      purchaseRepo.createPurchase(
        {
          supplier_id: supp.id,
          paid_amount: 3000,
          items: [{ product_id: EGG_PRODUCT_ID, unit: 'tray', quantity: 3, rate: 780 }],
        },
        USER
      )
    ).rejects.toThrow('Paid amount cannot exceed bill total');
  });

  it('S1-3: saleRepo.createSale accepts paid_amount == total (fully paid)', async () => {
    const cust = await customerRepo.create(
      { name: 'Full Pay', phone: '', address: '', opening_balance: 0 },
      USER
    );
    const sale = await saleRepo.createSale(
      {
        customer_id: cust.id,
        paid_amount: 1700,
        items: [{ product_id: EGG_PRODUCT_ID, unit: 'tray', quantity: 2, rate: 850 }],
      },
      USER
    );
    expect(sale.paid_amount).toBe(1700);
    expect(sale.balance_amount).toBe(0);
    expect(sale.status).toBe('paid');
  });

  // ─── 1b: Stock banner math ──────────────────────────────────────────────────

  it('S1-4: stock banner — tray line: 2 trays = 60 pieces from stock', () => {
    const eggsPerTray = getEggsPerTray(); // 30
    const pieces = toBasePieces(2, 'tray', eggsPerTray);
    expect(pieces).toBe(60);
    expect(formatStock(pieces, eggsPerTray)).toBe('2 trays');
  });

  it('S1-5: stock banner — piece line: 45 pieces', () => {
    const eggsPerTray = getEggsPerTray();
    const pieces = toBasePieces(45, 'piece', 1);
    expect(pieces).toBe(45);
    expect(formatStock(pieces, eggsPerTray)).toBe('1 tray + 15 eggs');
  });

  it('S1-6: stock banner — mixed lines (1 tray + 5 pieces): total = 35 pieces', () => {
    const eggsPerTray = getEggsPerTray(); // 30
    const trayPieces = toBasePieces(1, 'tray', eggsPerTray);
    const piecePieces = toBasePieces(5, 'piece', 1);
    const total = trayPieces + piecePieces;
    expect(total).toBe(35);
    expect(formatStock(total, eggsPerTray)).toBe('1 tray + 5 eggs');
  });

  it('S1-7: stock banner — after-sale = currentStock - requested pieces', () => {
    const eggsPerTray = getEggsPerTray();
    const currentStock = 300; // 10 trays exactly
    const requested = toBasePieces(3, 'tray', eggsPerTray); // 90
    const afterSale = currentStock - requested;
    expect(afterSale).toBe(210);
    expect(formatStock(afterSale, eggsPerTray)).toBe('7 trays');
  });

  it('S1-8: stock banner — after-sale is negative when overselling (warning state)', () => {
    const eggsPerTray = getEggsPerTray();
    const currentStock = 10;
    const requested = toBasePieces(2, 'tray', eggsPerTray); // 60
    const afterSale = currentStock - requested;
    expect(afterSale).toBeLessThan(0); // triggers stockWarning = true
    // -50 pieces = -1 tray + 20 eggs (the negative sign covers the whole expression)
    expect(formatStock(afterSale, eggsPerTray)).toBe('-1 tray + 20 eggs');
  });

  // ─── edit-mode available stock ───────────────────────────────────────────────

  it('S1-9: edit-mode available stock = current stock + this sale own movements (not double-counted)', async () => {
    const eggsPerTray = getEggsPerTray();
    const cust = await customerRepo.create(
      { name: 'Edit Mode Customer', phone: '', address: '', opening_balance: 0 },
      USER
    );

    // Create a sale of 2 trays (60 pieces out of stock)
    const sale = await saleRepo.createSale(
      {
        customer_id: cust.id,
        paid_amount: 0,
        items: [{ product_id: EGG_PRODUCT_ID, unit: 'tray', quantity: 2, rate: 850, pack_size: eggsPerTray }],
      },
      USER
    );

    // Fetch this sale's own movements
    const ownMovs = await db.stock_movements
      .where('reference_id').equals(sale.id)
      .filter((m) => m.deleted_at === null && m.reference_type === 'sale')
      .toArray();
    const ownPieces = ownMovs.reduce((sum, m) => sum + Math.abs(m.quantity), 0);
    expect(ownPieces).toBe(60); // 2 trays × 30

    // Available for edit = current stock + own pieces (original quantity not double-counted)
    const allMovs = await db.stock_movements
      .where('product_id').equals(EGG_PRODUCT_ID)
      .filter((m) => m.deleted_at === null)
      .toArray();
    const currentStock = allMovs.reduce((sum, m) => sum + m.quantity, 0);
    const editAvailable = currentStock + ownPieces;
    // Before the sale we had 0 stock (seed has no stock movements); after sale = -60
    // edit available = -60 + 60 = 0 (the original sale is credited back)
    expect(editAvailable).toBe(0);
  });
});
