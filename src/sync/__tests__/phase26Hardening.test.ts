import 'fake-indexeddb/auto';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { db } from '../../db/database';
import { eraseAllLocalData, importDatabaseJSON, seedDatabaseIfEmpty } from '../../db/seed';
import {
  adoptLocalBusinessRecords,
  ensureFreshSupabaseSession,
  getStoredAuthMeta,
  setStoredAuthMeta,
} from '../../lib/authSession';
import { DEFAULT_BUSINESS_ID, DEFAULT_USER_ID } from '../../lib/constants';
import { pullRemoteChanges, type SyncClient } from '../syncEngine';

const BIZ_ID = '11111111-1111-4111-8111-111111111111';
const USER_ID = '22222222-2222-4222-8222-222222222222';

describe('Phase 2.6 Hardening', () => {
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

  it('sync_meta cursors are reset on eraseAllLocalData and importDatabaseJSON, and empty local data triggers full pull', async () => {
    await db.sync_meta.put({ key: `khata_sync_cursor:${BIZ_ID}:customers`, value: '2099-01-01T00:00:00.000Z' });
    expect(await db.sync_meta.count()).toBe(1);

    await eraseAllLocalData();
    expect(await db.sync_meta.count()).toBe(0);

    // Put a future cursor while local business tables are empty -> pullRemoteChanges must reset to epoch and pull
    await db.sync_meta.put({ key: `khata_sync_cursor:${BIZ_ID}:customers`, value: '2099-01-01T00:00:00.000Z' });
    const pulledCursors: string[] = [];
    const client: SyncClient = {
      ping: async () => true,
      upsertBatch: async () => ({ error: null }),
      pullPage: async (table, _biz, cursor) => {
        if (table === 'customers') pulledCursors.push(cursor);
        return { rows: [], error: null };
      },
    };
    await pullRemoteChanges(client, BIZ_ID);
    expect(pulledCursors[0]).toBe('1970-01-01T00:00:00.000Z');

    // Import JSON also clears sync_meta
    await db.sync_meta.put({ key: 'khata_last_synced_at', value: '2026-11-30T10:00:00.000Z' });
    await importDatabaseJSON(JSON.stringify({ version: 1, tables: { sync_meta: [{ key: 'stale', value: '1' }] } }));
    expect(await db.sync_meta.count()).toBe(0);
  });

  it('adoptLocalBusinessRecords re-stamps cnt_ counter ids, updates sync_queue.record_id, and enqueues unqueued records', async () => {
    const now = new Date().toISOString();
    await db.counters.add({
      id: 'cnt_est_12345',
      business_id: DEFAULT_BUSINESS_ID,
      created_by: DEFAULT_USER_ID,
      created_at: now,
      updated_at: now,
      deleted_at: null,
      sync_status: 'pending',
      key: 'estimate',
      prefix: 'EST-',
      next_seq: 2,
    });
    await db.sync_queue.add({
      id: 'q_cnt_1',
      table_name: 'counters',
      record_id: 'cnt_est_12345',
      operation: 'update',
      payload: { id: 'cnt_est_12345', business_id: DEFAULT_BUSINESS_ID, created_by: DEFAULT_USER_ID },
      timestamp: now,
      sync_status: 'pending',
      business_id: DEFAULT_BUSINESS_ID,
      created_by: DEFAULT_USER_ID,
    });

    const report = await adoptLocalBusinessRecords(BIZ_ID, USER_ID);
    expect(report.counterIdsRestamped).toBe(1);
    expect(report.tablesUpdated.counters).toBeGreaterThanOrEqual(1);
    expect(report.enqueuedCount).toBeGreaterThanOrEqual(1);

    const oldCounter = await db.counters.get('cnt_est_12345');
    expect(oldCounter).toBeUndefined();

    const updatedQueue = await db.sync_queue.get('q_cnt_1');
    expect(updatedQueue?.record_id).not.toBe('cnt_est_12345');
    expect(updatedQueue?.business_id).toBe(BIZ_ID);
    expect(updatedQueue?.payload.id).toBe(updatedQueue?.record_id);
  });

  it('ensureFreshSupabaseSession never logs out on network error, only on genuine server rejection', async () => {
    setStoredAuthMeta({ userId: USER_ID, businessId: BIZ_ID, email: 'a@b.com', role: 'owner' });

    const signOutNet = vi.fn(async () => ({}));
    const netRes = await ensureFreshSupabaseSession({
      auth: {
        getSession: async () => ({ data: { session: { expires_at: 1 } } }), // expired
        refreshSession: async () => ({ error: { message: 'Failed to fetch', status: 0 } }),
        signOut: signOutNet,
      },
    });
    expect(netRes).toEqual({ ok: false, reason: 'network', message: 'Failed to fetch' });
    expect(signOutNet).not.toHaveBeenCalled();
    expect(getStoredAuthMeta()?.businessId).toBe(BIZ_ID);

    const signOutRej = vi.fn(async () => ({}));
    const rejRes = await ensureFreshSupabaseSession({
      auth: {
        getSession: async () => ({ data: { session: { expires_at: 1 } } }), // expired
        refreshSession: async () => ({ error: { message: 'Invalid Refresh Token', status: 400 } }),
        signOut: signOutRej,
      },
    });
    expect(rejRes).toEqual({ ok: false, reason: 'rejected', message: 'Invalid Refresh Token' });
    expect(signOutRej).toHaveBeenCalledTimes(1);
    expect(getStoredAuthMeta()).toBeNull();
  });
});
