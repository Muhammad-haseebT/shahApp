import 'fake-indexeddb/auto';
import { describe, it, expect, beforeEach } from 'vitest';
import { db } from '../../db/database';
import {
  clearAppSettingsCache,
  getCachedSetting,
  loadAppSettingsCache,
  persistAppSetting,
  setCachedSetting,
} from '../../lib/appSettingsCache';
import { DEFAULT_BUSINESS_ID } from '../../lib/constants';
import { pullRemoteChanges, type SyncClient } from '../../sync/syncEngine';

describe('Step 1d — app_settings writer & readers (T3, T4, T10, T13)', () => {
  beforeEach(async () => {
    await db.delete();
    await db.open();
    clearAppSettingsCache();
  });

  it('T3: writer upsert — 5 writes including concurrent Promise.all leave 1 active row with last value', async () => {
    await persistAppSetting('t3_key', 'v1');
    await persistAppSetting('t3_key', 'v2');
    await persistAppSetting('t3_key', 'v3');
    await Promise.all([
      persistAppSetting('t3_key', 'v4'),
      persistAppSetting('t3_key', 'v5'),
    ]);
    const active = await db.app_settings
      .where('key')
      .equals('t3_key')
      .filter((r) => r.deleted_at === null && r.business_id === DEFAULT_BUSINESS_ID)
      .toArray();
    expect(active).toHaveLength(1);
    expect(active[0].value).toBe('v5');
  });

  it('T4: reader determinism — newest updated_at, tie -> larger id', async () => {
    await db.app_settings.bulkAdd([
      {
        id: 'id-1',
        key: 't4_key',
        value: 'A',
        business_id: DEFAULT_BUSINESS_ID,
        created_by: 'u1',
        created_at: '2026-12-01T10:00:00.000Z',
        updated_at: '2026-12-01T10:00:00.000Z',
        deleted_at: null,
        sync_status: 'synced',
      },
      {
        id: 'id-2',
        key: 't4_key',
        value: 'B',
        business_id: DEFAULT_BUSINESS_ID,
        created_by: 'u1',
        created_at: '2026-12-03T10:00:00.000Z',
        updated_at: '2026-12-03T10:00:00.000Z',
        deleted_at: null,
        sync_status: 'synced',
      },
      {
        id: 'id-9',
        key: 't4_key',
        value: 'C',
        business_id: DEFAULT_BUSINESS_ID,
        created_by: 'u1',
        created_at: '2026-12-03T10:00:00.000Z',
        updated_at: '2026-12-03T10:00:00.000Z',
        deleted_at: null,
        sync_status: 'synced',
      },
    ]);
    await loadAppSettingsCache();
    expect(getCachedSetting('t4_key', '')).toBe('C');
  });

  it('T10: reader ignores soft-deleted duplicate even with newer updated_at', async () => {
    await db.app_settings.bulkAdd([
      {
        id: 'active-1',
        key: 't10_key',
        value: 'active_val',
        business_id: DEFAULT_BUSINESS_ID,
        created_by: 'u1',
        created_at: '2026-12-01T10:00:00.000Z',
        updated_at: '2026-12-01T10:00:00.000Z',
        deleted_at: null,
        sync_status: 'synced',
      },
      {
        id: 'deleted-newer',
        key: 't10_key',
        value: 'deleted_val',
        business_id: DEFAULT_BUSINESS_ID,
        created_by: 'u1',
        created_at: '2026-12-05T10:00:00.000Z',
        updated_at: '2026-12-05T10:00:00.000Z',
        deleted_at: '2026-12-05T11:00:00.000Z',
        sync_status: 'synced',
      },
    ]);
    await loadAppSettingsCache();
    expect(getCachedSetting('t10_key', '')).toBe('active_val');
  });

  it('T13: R1-R3 regression — exactly 1 active row after concurrent writes, startup load, and pull', async () => {
    setCachedSetting('t13_r1', 'v1');
    setCachedSetting('t13_r1', 'v2');
    await new Promise((r) => setTimeout(r, 80));
    expect(
      await db.app_settings.where('key').equals('t13_r1').filter((r) => r.deleted_at === null).count(),
    ).toBe(1);

    await db.app_settings.add({
      id: 'L1',
      key: 't13_r3',
      value: 'local',
      business_id: DEFAULT_BUSINESS_ID,
      created_by: 'u1',
      created_at: '2026-12-01T10:00:00.000Z',
      updated_at: '2026-12-01T10:00:00.000Z',
      deleted_at: null,
      sync_status: 'synced',
    });
    const mockClient: SyncClient = {
      ping: async () => true,
      upsertBatch: async () => ({ ok: true, error: null }),
      pullPage: async (table) => {
        if (table === 'app_settings') {
          return {
            rows: [
              {
                id: 'S1',
                key: 't13_r3',
                value: 'server',
                business_id: DEFAULT_BUSINESS_ID,
                created_by: 'u1',
                created_at: '2026-12-02T10:00:00.000Z',
                updated_at: '2026-12-02T10:00:00.000Z',
                server_updated_at: '2026-12-02T10:00:00.000Z',
                deleted_at: null,
              },
            ],
            error: null,
          };
        }
        return { rows: [], error: null };
      },
    };
    await pullRemoteChanges(mockClient, DEFAULT_BUSINESS_ID);
    const activeR3 = await db.app_settings
      .where('key')
      .equals('t13_r3')
      .filter((r) => r.deleted_at === null)
      .toArray();
    expect(activeR3).toHaveLength(1);
    expect(activeR3[0].id).toBe('L1');
    expect(activeR3[0].value).toBe('server');
  });
});
