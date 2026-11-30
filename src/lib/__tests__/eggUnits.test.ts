import 'fake-indexeddb/auto';
import { describe, it, expect, beforeEach } from 'vitest';
import {
  DEFAULT_EGGS_PER_TRAY,
  EGG_PRODUCT_ID,
  formatStock,
  setEggsPerTray,
  toBasePieces,
} from '../eggUnits';
import { db } from '../../db/database';
import { customerRepo, saleRepo, settingsRepo } from '../../repositories';
import type { CurrentUser } from '../../types/models';

const TEST_USER: CurrentUser = {
  id: 'local_owner',
  business_id: 'local_business',
  name: 'Test Owner',
  business_name: 'Egg Khata',
  role: 'owner',
};

describe('eggUnits & Egg-Only Mode', () => {
  it('formatStock handles edge cases (0, 29, 30, 61)', () => {
    expect(formatStock(0, 30)).toBe('0 eggs');
    expect(formatStock(29, 30)).toBe('29 eggs');
    expect(formatStock(30, 30)).toBe('1 tray');
    expect(formatStock(61, 30)).toBe('2 trays + 1 egg');
    expect(formatStock(-30, 30)).toBe('-1 tray');
  });

  it('toBasePieces converts tray and piece without float drift', () => {
    expect(toBasePieces(1, 'tray', 30)).toBe(30);
    expect(toBasePieces(5, 'piece', 30)).toBe(5);
    // Mixed bill: 1 tray + 5 pieces = 35 pieces
    expect(toBasePieces(1, 'tray', 30) + toBasePieces(5, 'piece', 30)).toBe(35);
  });

  describe('saleRepo Egg-Only ledger & pack_size immutability', () => {
    beforeEach(async () => {
      setEggsPerTray(DEFAULT_EGGS_PER_TRAY);
      await settingsRepo.eraseAllLocalData();
    });

    it('tray sale deducts -30 pieces and changing eggs_per_tray never alters old bills', async () => {
      const customer = await customerRepo.create(
        { name: 'Test Customer', phone: '0300-1111111', address: 'Chakwal', opening_balance: 0 },
        TEST_USER
      );
      const customerId = customer.id;

      const sale = await saleRepo.createSale(
        {
          customer_id: customerId,
          paid_amount: 0,
          items: [
            { product_id: EGG_PRODUCT_ID, quantity: 1, rate: 850, unit: 'tray', pack_size: 30 },
          ],
        },
        TEST_USER
      );

      const movements = await db.stock_movements
        .where('reference_id')
        .equals(sale.id)
        .toArray();
      expect(movements).toHaveLength(1);
      expect(movements[0].quantity).toBe(-30);

      // Change eggs_per_tray to 24
      setEggsPerTray(24);
      const detail = await saleRepo.getByIdWithItems(sale.id);
      expect(detail?.items[0].pack_size).toBe(30);
      expect(detail?.items[0].quantity_base).toBe(30);

      // Soft-delete reverses exact 30 pieces
      await saleRepo.softDelete(sale.id, TEST_USER);
      const activeMovements = (
        await db.stock_movements.where('reference_id').equals(sale.id).toArray()
      ).filter((m) => m.deleted_at === null);
      expect(activeMovements).toHaveLength(0);
    });
  });
});
