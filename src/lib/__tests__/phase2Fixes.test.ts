import 'fake-indexeddb/auto';
import { beforeEach, describe, expect, it } from 'vitest';
import { db } from '../../db/database';
import { seedDatabaseIfEmpty } from '../../db/seed';
import { DEFAULT_BUSINESS_ID, DEFAULT_USER_ID } from '../../lib/constants';
import {
  formatPartyBalance,
  formatStatementBalance,
  getMonthRangePKT,
  toPKTDateString,
} from '../../lib/formatters';
import { customerRepo, saleRepo } from '../../repositories';
import type { CurrentUser } from '../../types/models';

const TEST_USER: CurrentUser = {
  id: DEFAULT_USER_ID,
  business_id: DEFAULT_BUSINESS_ID,
  name: 'Owner',
  role: 'owner',
  business_name: 'Kazmi Eggs Traders',
};

describe('Phase 2 Fixes — PKT Dates, Advance Display & As-Of Invoice Balance', () => {
  beforeEach(async () => {
    await db.transaction('rw', db.tables, async () => {
      await Promise.all(db.tables.map((t) => t.clear()));
    });
    await seedDatabaseIfEmpty();
  });

  it('toPKTDateString formats Asia/Karachi dates accurately around midnight UTC', () => {
    // 2026-11-29 18:55 UTC = 2026-11-29 23:55 PKT
    expect(toPKTDateString(new Date('2026-11-29T18:55:00.000Z'))).toBe('2026-11-29');
    // 2026-11-29 19:05 UTC = 2026-11-30 00:05 PKT
    expect(toPKTDateString(new Date('2026-11-29T19:05:00.000Z'))).toBe('2026-11-30');
    expect(getMonthRangePKT(new Date('2026-11-29T19:05:00.000Z'))).toEqual({
      startDate: '2026-11-01',
      endDate: '2026-11-30',
    });
  });

  it('formats negative balances as advances and never with a minus sign', () => {
    expect(formatPartyBalance(-2000)).toBe('Advance PKR 2,000');
    expect(formatPartyBalance(1500)).toBe('PKR 1,500');
    expect(formatStatementBalance(-2000)).toBe('PKR 2,000 (advance)');
    expect(formatStatementBalance(1500)).toBe('PKR 1,500');
  });

  it('computes invoice previousBalance as of that bill (bill_date, created_at), not today', async () => {
    const cust = await customerRepo.create(
      { name: 'History Cust', phone: '03005556667', address: '', opening_balance: -2000 },
      TEST_USER
    );

    const bill1 = await saleRepo.createSale(
      {
        customer_id: cust.id,
        bill_date: '2026-11-10',
        due_date: '2026-11-17',
        paid_amount: 2250,
        notes: 'Bill 1',
        items: [{ product_id: 'prod_egg', unit: 'tray', quantity: 5, rate: 850 }], // 4250 total, 2000 bal
      },
      TEST_USER
    );

    const bill2 = await saleRepo.createSale(
      {
        customer_id: cust.id,
        bill_date: '2026-11-20',
        due_date: '2026-11-27',
        paid_amount: 0,
        notes: 'Bill 2',
        items: [{ product_id: 'prod_egg', unit: 'tray', quantity: 2, rate: 850 }], // 1700 total, 1700 bal
      },
      TEST_USER
    );

    // Before bill1: only opening_balance = -2000
    expect(await customerRepo.getBalanceBeforeSale(cust.id, bill1)).toBe(-2000);
    // Before bill2: -2000 + 2000 = 0
    expect(await customerRepo.getBalanceBeforeSale(cust.id, bill2)).toBe(0);
  });
});
