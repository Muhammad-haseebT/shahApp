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

describe('Phase 4.1 / Phase 3: normalized per-product daily_rates', () => {
  beforeEach(async () => {
    await db.daily_rates.clear();
    await seedDatabaseIfEmpty();
  });

  it('returns null when no rate exists and resolves latest rate on or before date per product/unit/kind', async () => {
    const products = await productRepo.getAllWithStock();
    const full = products.find((p) => p.name === 'Full')!;
    const gram = products.find((p) => p.name === 'Gram')!;
    expect(full).toBeTruthy();
    expect(gram).toBeTruthy();

    expect(await dailyRateRepo.getRateFor('2026-04-01', full.id, 'crate', 'sale')).toBeNull();

    await dailyRateRepo.setRatesForDate(
      '2026-04-01',
      [
        { product_id: full.id, unit: 'crate', kind: 'sale', rate: 10800 },
        { product_id: full.id, unit: 'tray', kind: 'sale', rate: 900 },
        { product_id: gram.id, unit: 'crate', kind: 'sale', rate: 9600 },
      ],
      owner
    );

    await dailyRateRepo.setRatesForDate(
      '2026-04-05',
      [{ product_id: full.id, unit: 'crate', kind: 'sale', rate: 11200 }],
      owner
    );

    expect(await dailyRateRepo.getRateFor('2026-04-03', full.id, 'crate', 'sale')).toBe(10800);
    expect(await dailyRateRepo.getRateFor('2026-04-05', full.id, 'crate', 'sale')).toBe(11200);
    expect(await dailyRateRepo.getRateFor('2026-04-05', full.id, 'tray', 'sale')).toBe(900);
    expect(await dailyRateRepo.getRateFor('2026-04-05', gram.id, 'crate', 'sale')).toBe(9600);
  });
});
