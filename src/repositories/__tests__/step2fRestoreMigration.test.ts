// @vitest-environment jsdom
import 'fake-indexeddb/auto';
import { beforeEach, describe, expect, it } from 'vitest';
import { db } from '../../db/database';
import { MONEY_V2_DONE_KEY } from '../../db/preUpgradeGate';
import { customerRepo, settingsRepo } from '../index';

describe('Step 2f (F4) — Restore (importJSON) removes marker, migrates initial_paid, applies A2 rule & refreshes caches', () => {
  beforeEach(async () => {
    db.close();
    await db.delete();
    await db.open();
  });

  it('pre-V2 backup (bill 1000, paid_amount 500, payment 500, no initial_paid) -> initial_paid 0, party balance 500, marker done', async () => {
    await db.sync_meta.put({ key: MONEY_V2_DONE_KEY, value: 'done' });
    const now = '2026-12-01T10:00:00.000Z';
    const backup = JSON.stringify({
      version: 1,
      tables: {
        customers: [
          {
            id: 'c1',
            business_id: 'biz-1',
            name: 'Cust 1',
            phone: '0300-1111111',
            address: 'Addr',
            opening_balance: 0,
            notes: '',
            status: 'active',
            created_by: 'u1',
            created_at: now,
            updated_at: now,
            deleted_at: null,
            sync_status: 'synced',
          },
        ],
        sales: [
          {
            id: 's1',
            business_id: 'biz-1',
            bill_no: 'INV-1',
            customer_id: 'c1',
            customer_name: 'Cust 1',
            bill_date: '2026-12-01',
            due_date: '2026-12-08',
            total_amount: 1000,
            discount_amount: 0,
            paid_amount: 500,
            balance_amount: 500,
            status: 'partial',
            notes: '',
            created_by: 'u1',
            created_at: now,
            updated_at: now,
            deleted_at: null,
            sync_status: 'synced',
          },
        ],
        payments: [
          {
            id: 'p1',
            business_id: 'biz-1',
            party_type: 'customer',
            party_id: 'c1',
            party_name: 'Cust 1',
            direction: 'in',
            amount: 500,
            payment_date: '2026-12-01',
            method: 'cash',
            reference_bill_id: null,
            note: '',
            created_by: 'u1',
            created_at: now,
            updated_at: now,
            deleted_at: null,
            sync_status: 'synced',
          },
        ],
      },
    });

    await settingsRepo.importJSON(backup);

    const s1 = await db.sales.get('s1');
    expect(s1?.initial_paid).toBe(0);
    const prof = await customerRepo.getByIdWithProfile('c1');
    expect(prof?.customer.balance_receivable).toBe(500);
    expect((await db.sync_meta.get(MONEY_V2_DONE_KEY))?.value).toBe('done');
  });
});
