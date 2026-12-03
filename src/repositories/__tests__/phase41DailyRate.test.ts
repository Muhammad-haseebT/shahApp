import 'fake-indexeddb/auto';
import { beforeEach, describe, expect, it } from 'vitest';
import { db } from '../../db/database';
import { seedDatabaseIfEmpty } from '../../db/seed';
import { dailyRateRepo, productRepo } from '../index';
import type { CurrentUser } from '../../types/models';

const owner: CurrentUser = {
  id: 'u1',
  name: 'Owner',
  role: 'owner',
  business_id: 'biz_default',
  business_name: 'Test Business',
};

describe('Phase 4.1 / Phase 3 / 12B-1: normalized per-product daily_rates (7 tests)', () => {
  let fullId = '';
  let gramId = '';

  beforeEach(async () => {
    await db.daily_rates.clear();
    await seedDatabaseIfEmpty();
    const products = await productRepo.getAllWithStock();
    fullId = products.find((p) => p.name === 'Full')!.id;
    gramId = products.find((p) => p.name === 'Gram')!.id;
  });

  it('1. set and get rate for a specific date, product, unit, and kind', async () => {
    await dailyRateRepo.setRatesForDate(
      '2026-04-01',
      [{ product_id: fullId, unit: 'crate', kind: 'sale', rate: 10800 }],
      owner
    );
    expect(await dailyRateRepo.getRateFor('2026-04-01', fullId, 'crate', 'sale')).toBe(10800);
  });

  it('2. returns latest rate on or before the requested date', async () => {
    await dailyRateRepo.setRatesForDate(
      '2026-04-01',
      [{ product_id: fullId, unit: 'crate', kind: 'sale', rate: 10800 }],
      owner
    );
    await dailyRateRepo.setRatesForDate(
      '2026-04-05',
      [{ product_id: fullId, unit: 'crate', kind: 'sale', rate: 11200 }],
      owner
    );
    expect(await dailyRateRepo.getRateFor('2026-04-03', fullId, 'crate', 'sale')).toBe(10800);
    expect(await dailyRateRepo.getRateFor('2026-04-05', fullId, 'crate', 'sale')).toBe(11200);
    expect(await dailyRateRepo.getRateFor('2026-04-10', fullId, 'crate', 'sale')).toBe(11200);
  });

  it('3. backdated lookup ignores future rates after the requested date', async () => {
    await dailyRateRepo.setRatesForDate(
      '2026-04-10',
      [{ product_id: fullId, unit: 'tray', kind: 'sale', rate: 950 }],
      owner
    );
    expect(await dailyRateRepo.getRateFor('2026-04-05', fullId, 'tray', 'sale')).toBeNull();
  });

  it('4. returns null when no rate exists', async () => {
    expect(await dailyRateRepo.getRateFor('2026-04-01', fullId, 'crate', 'sale')).toBeNull();
  });

  it('5. isolates rates between products, units, and kinds', async () => {
    await dailyRateRepo.setRatesForDate(
      '2026-04-01',
      [
        { product_id: fullId, unit: 'crate', kind: 'sale', rate: 10800 },
        { product_id: fullId, unit: 'tray', kind: 'sale', rate: 900 },
        { product_id: fullId, unit: 'crate', kind: 'purchase', rate: 10000 },
        { product_id: gramId, unit: 'crate', kind: 'sale', rate: 9600 },
      ],
      owner
    );
    expect(await dailyRateRepo.getRateFor('2026-04-01', fullId, 'crate', 'sale')).toBe(10800);
    expect(await dailyRateRepo.getRateFor('2026-04-01', fullId, 'tray', 'sale')).toBe(900);
    expect(await dailyRateRepo.getRateFor('2026-04-01', fullId, 'crate', 'purchase')).toBe(10000);
    expect(await dailyRateRepo.getRateFor('2026-04-01', gramId, 'crate', 'sale')).toBe(9600);
    expect(await dailyRateRepo.getRateFor('2026-04-01', gramId, 'tray', 'sale')).toBeNull();
  });

  it('6. overwrites existing rate on the same date without creating duplicates', async () => {
    await dailyRateRepo.setRatesForDate(
      '2026-04-01',
      [{ product_id: fullId, unit: 'crate', kind: 'sale', rate: 10800 }],
      owner
    );
    await dailyRateRepo.setRatesForDate(
      '2026-04-01',
      [{ product_id: fullId, unit: 'crate', kind: 'sale', rate: 11000 }],
      owner
    );
    expect(await dailyRateRepo.getRateFor('2026-04-01', fullId, 'crate', 'sale')).toBe(11000);
    const count = await db.daily_rates
      .where('rate_date')
      .equals('2026-04-01')
      .filter((r) => r.deleted_at === null && r.product_id === fullId && r.unit === 'crate' && r.kind === 'sale')
      .count();
    expect(count).toBe(1);
  });

  it('7. ignores soft-deleted rate rows', async () => {
    await dailyRateRepo.setRatesForDate(
      '2026-04-01',
      [{ product_id: fullId, unit: 'crate', kind: 'sale', rate: 10800 }],
      owner
    );
    const row = await db.daily_rates.where('rate_date').equals('2026-04-01').first();
    expect(row).toBeTruthy();
    await db.daily_rates.update(row!.id, { deleted_at: new Date().toISOString() });
    expect(await dailyRateRepo.getRateFor('2026-04-01', fullId, 'crate', 'sale')).toBeNull();
  });
});
