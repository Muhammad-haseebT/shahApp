import 'fake-indexeddb/auto';
import { beforeEach, describe, expect, it } from 'vitest';
import { db } from '../../db/database';
import { seedDatabaseIfEmpty } from '../../db/seed';
import { customerRepo, saleRepo } from '../../repositories';
import type { CurrentUser } from '../../types/models';
import {
  pullRemoteChanges,
  pushPendingQueue,
  stripLocalSyncFields,
  type SyncClient,
} from '../syncEngine';

const BIZ_ID = '11111111-1111-4111-8111-111111111111';
const USER_ID = '22222222-2222-4222-8222-222222222222';

const TEST_USER: CurrentUser = {
  id: USER_ID,
  business_id: BIZ_ID,
  name: 'Owner',
  role: 'owner',
  business_name: 'Kazmi Eggs Traders',
};

function createMockSyncClient(opts?: {
  failRecordId?: string;
}): {
  client: SyncClient;
  remote: Map<string, Map<string, Record<string, unknown>>>;
  pushOrder: string[];
} {
  const remote = new Map<string, Map<string, Record<string, unknown>>>();
  const pushOrder: string[] = [];

  const getTable = (t: string) => {
    let m = remote.get(t);
    if (!m) {
      m = new Map();
      remote.set(t, m);
    }
    return m;
  };

  const client: SyncClient = {
    async ping() {
      return true;
    },
    async upsertBatch(table, rows) {
      pushOrder.push(table);
      for (const row of rows) {
        if (opts?.failRecordId && row.id === opts.failRecordId) {
          return { error: 'RLS policy violation on row' };
        }
      }
      const tbl = getTable(table);
      for (const row of rows) {
        tbl.set(String(row.id), {
          ...row,
          server_updated_at: new Date().toISOString(),
        });
      }
      return { error: null };
    },
    async pullPage(table, businessId, cursor, from, to) {
      const tbl = getTable(table);
      const matching = [...tbl.values()]
        .filter(
          (r) =>
            r.business_id === businessId &&
            String(r.server_updated_at ?? '') > cursor
        )
        .sort((a, b) =>
          String(a.server_updated_at ?? '').localeCompare(String(b.server_updated_at ?? ''))
        );
      return { rows: matching.slice(from, to + 1), error: null };
    },
  };

  return { client, remote, pushOrder };
}

describe('Sync Engine (2.5)', () => {
  beforeEach(async () => {
    const mem = new Map<string, string>();
    Object.defineProperty(globalThis, 'localStorage', {
      configurable: true,
      value: {
        getItem: (k: string) => mem.get(k) ?? null,
        setItem: (k: string, v: string) => { mem.set(k, v); },
        removeItem: (k: string) => { mem.delete(k); },
        clear: () => { mem.clear(); },
      },
    });
    await db.transaction('rw', db.tables, async () => {
      await Promise.all(db.tables.map((t) => t.clear()));
    });
    await seedDatabaseIfEmpty();
  });

  it('strips local-only sync_status before push', () => {
    const cleaned = stripLocalSyncFields({ id: '1', name: 'A', sync_status: 'pending' });
    expect(cleaned).toEqual({ id: '1', name: 'A' });
    expect('sync_status' in cleaned).toBe(false);
  });

  it('offline build-up then flush pushes parents before children and is idempotent', async () => {
    const cust = await customerRepo.create(
      { name: 'Offline Cust', phone: '03001111111', address: '', opening_balance: 0 },
      TEST_USER
    );
    await saleRepo.createSale(
      {
        customer_id: cust.id,
        bill_date: '2026-11-30',
        due_date: '2026-12-07',
        paid_amount: 0,
        notes: '',
        items: [{ product_id: 'prod_egg', unit: 'tray', quantity: 2, rate: 850 }],
      },
      TEST_USER
    );

    const { client, remote, pushOrder } = createMockSyncClient();
    const res1 = await pushPendingQueue(client, BIZ_ID);
    expect(res1.failed).toBe(0);
    expect(res1.pushed).toBeGreaterThanOrEqual(3);

    // Parents (customers, sales) pushed before children (sale_items)
    const custIdx = pushOrder.indexOf('customers');
    const saleIdx = pushOrder.indexOf('sales');
    const itemIdx = pushOrder.indexOf('sale_items');
    expect(custIdx).toBeGreaterThanOrEqual(0);
    expect(saleIdx).toBeGreaterThan(custIdx);
    expect(itemIdx).toBeGreaterThan(saleIdx);

    // Remote has clean payload without sync_status
    const remoteCust = remote.get('customers')?.get(cust.id);
    expect(remoteCust?.name).toBe('Offline Cust');
    expect('sync_status' in (remoteCust ?? {})).toBe(false);

    // Second flush is idempotent (0 pending)
    const res2 = await pushPendingQueue(client, BIZ_ID);
    expect(res2.pushed).toBe(0);
  });

  it('LWW both directions and no echo loop on pull', async () => {
    const cust = await customerRepo.create(
      { name: 'Local Name', phone: '03002222222', address: '', opening_balance: 0 },
      TEST_USER
    );
    const { client, remote } = createMockSyncClient();
    await pushPendingQueue(client, BIZ_ID);

    const queueCountBeforePull = await db.sync_queue.count();

    // 1. Remote newer -> overwrites local
    remote.get('customers')?.set(cust.id, {
      ...cust,
      name: 'Remote Newer Name',
      updated_at: '2099-01-01T00:00:00.000Z',
      server_updated_at: '2099-01-01T00:00:01.000Z',
    });

    const pull1 = await pullRemoteChanges(client, BIZ_ID);
    expect(pull1.applied).toBeGreaterThanOrEqual(1);
    const updatedLocal = await db.customers.get(cust.id);
    expect(updatedLocal?.name).toBe('Remote Newer Name');

    // No echo loop: sync_queue count unchanged
    expect(await db.sync_queue.count()).toBe(queueCountBeforePull);

    // 2. Remote older than local -> local wins
    remote.get('customers')?.set(cust.id, {
      ...cust,
      name: 'Stale Remote Name',
      updated_at: '2000-01-01T00:00:00.000Z',
      server_updated_at: '2099-01-02T00:00:01.000Z',
    });

    await pullRemoteChanges(client, BIZ_ID);
    const preservedLocal = await db.customers.get(cust.id);
    expect(preservedLocal?.name).toBe('Remote Newer Name');
  });

  it('one failing entry is marked failed without blocking other entries', async () => {
    const badCust = await customerRepo.create(
      { name: 'Bad Cust', phone: '03003333333', address: '', opening_balance: 0 },
      TEST_USER
    );
    const goodCust = await customerRepo.create(
      { name: 'Good Cust', phone: '03004444444', address: '', opening_balance: 0 },
      TEST_USER
    );

    const { client, remote } = createMockSyncClient({ failRecordId: badCust.id });
    const res = await pushPendingQueue(client, BIZ_ID);

    expect(res.failed).toBe(1);
    expect(res.pushed).toBeGreaterThanOrEqual(1);
    expect(remote.get('customers')?.has(goodCust.id)).toBe(true);
    expect(remote.get('customers')?.has(badCust.id)).toBe(false);

    const failedQueue = await db.sync_queue.where('sync_status').equals('failed').toArray();
    expect(failedQueue).toHaveLength(1);
    expect(failedQueue[0].record_id).toBe(badCust.id);
    expect(failedQueue[0].error_message).toContain('RLS');
  });
});
