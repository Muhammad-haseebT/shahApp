import 'fake-indexeddb/auto';
import { beforeEach, describe, expect, it } from 'vitest';
import { db } from '../../db/database';
import { seedDatabaseIfEmpty } from '../../db/seed';
import { DEFAULT_BUSINESS_ID, DEFAULT_USER_ID } from '../../lib/constants';
import { addDaysISODate, getTodayISODate } from '../../lib/formatters';
import type { CurrentUser } from '../../types/models';
import { dailyRateRepo } from '../index';

const TEST_USER: CurrentUser = {
  id: DEFAULT_USER_ID,
  name: 'Owner',
  role: 'owner',
  business_id: DEFAULT_BUSINESS_ID,
  business_name: 'Kazmi Eggs Traders',
};

const RATE = {
  sale_rate_tray: 420,
  sale_rate_piece: 15,
  purchase_rate_tray: 390,
  purchase_rate_piece: 13,
};

async function resetDb() {
  await db.transaction('rw', db.tables, async () => {
    await Promise.all(db.tables.map((t) => t.clear()));
  });
  await seedDatabaseIfEmpty();
}

describe('Phase 4.1 — daily_rates (Today\'s rate)', () => {
  beforeEach(async () => {
    await resetDb();
  });

  it('returns null when no rate has been set', async () => {
    expect(await dailyRateRepo.getForDate(getTodayISODate())).toBeNull();
  });

  it('stores a rate for today and reads it back for today', async () => {
    const today = getTodayISODate();
    const saved = await dailyRateRepo.setForDate({ rate_date: today, ...RATE }, TEST_USER);
    expect(saved.rate_date).toBe(today);

    const read = await dailyRateRepo.getForDate(today);
    expect(read).not.toBeNull();
    expect(read?.sale_rate_tray).toBe(420);
    expect(read?.sale_rate_piece).toBe(15);
    expect(read?.purchase_rate_tray).toBe(390);
    expect(read?.purchase_rate_piece).toBe(13);
  });

  it('keeps ONE row per date: a second save for the same date updates it', async () => {
    const today = getTodayISODate();
    const first = await dailyRateRepo.setForDate({ rate_date: today, ...RATE }, TEST_USER);
    const second = await dailyRateRepo.setForDate(
      { rate_date: today, ...RATE, sale_rate_tray: 450 },
      TEST_USER
    );

    expect(second.id).toBe(first.id);
    expect(await db.daily_rates.count()).toBe(1);
    expect((await dailyRateRepo.getForDate(today))?.sale_rate_tray).toBe(450);
  });

  it('uses the latest rate on or before the requested date (backdated entry)', async () => {
    const today = getTodayISODate();
    const older = addDaysISODate(today, -60);
    const evenOlder = addDaysISODate(today, -120);

    await dailyRateRepo.setForDate(
      { rate_date: evenOlder, ...RATE, sale_rate_tray: 380 },
      TEST_USER
    );
    await dailyRateRepo.setForDate({ rate_date: older, ...RATE, sale_rate_tray: 400 }, TEST_USER);

    // A date between the two rows sees the older row's rate
    const between = addDaysISODate(today, -30);
    expect((await dailyRateRepo.getForDate(between))?.sale_rate_tray).toBe(400);
    // Today sees the newest row
    expect((await dailyRateRepo.getForDate(today))?.sale_rate_tray).toBe(400);
    // Before every row: nothing to inherit
    expect(await dailyRateRepo.getForDate(addDaysISODate(evenOlder, -1))).toBeNull();
  });

  it('enqueues sync for both create and update', async () => {
    const today = getTodayISODate();
    await dailyRateRepo.setForDate({ rate_date: today, ...RATE }, TEST_USER);
    await dailyRateRepo.setForDate({ rate_date: today, ...RATE, sale_rate_tray: 460 }, TEST_USER);

    const queued = await db.sync_queue.where('table_name').equals('daily_rates').toArray();
    expect(queued).toHaveLength(2);
    expect(queued.map((q) => q.operation).sort()).toEqual(['create', 'update']);
    expect(queued.every((q) => q.business_id === DEFAULT_BUSINESS_ID)).toBe(true);
    expect(queued.every((q) => q.sync_status === 'pending')).toBe(true);
  });

  it('rounds to integer PKR and never stores negatives', async () => {
    const today = getTodayISODate();
    const saved = await dailyRateRepo.setForDate(
      {
        rate_date: today,
        sale_rate_tray: 419.6,
        sale_rate_piece: -5,
        purchase_rate_tray: 0,
        purchase_rate_piece: 12.4,
      },
      TEST_USER
    );
    expect(saved.sale_rate_tray).toBe(420);
    expect(saved.sale_rate_piece).toBe(0);
    expect(saved.purchase_rate_piece).toBe(12);
  });

  it('skips soft-deleted rows when picking the rate in effect', async () => {
    const today = getTodayISODate();
    const older = addDaysISODate(today, -10);
    const created = await dailyRateRepo.setForDate(
      { rate_date: older, ...RATE, sale_rate_tray: 444 },
      TEST_USER
    );
    await db.daily_rates.update(created.id, {
      deleted_at: new Date().toISOString(),
      updated_at: new Date().toISOString(),
      sync_status: 'pending',
    });

    expect(await dailyRateRepo.getForDate(today)).toBeNull();
  });
});
