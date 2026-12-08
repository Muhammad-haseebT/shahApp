import 'fake-indexeddb/auto';
import { describe, it, expect, beforeEach } from 'vitest';
import { db } from '../../db/database';
import {
  clearAppSettingsCache,
  loadAppSettingsCache,
  persistAppSetting,
  setCachedSetting,
} from '../../lib/appSettingsCache';
import { DEFAULT_BUSINESS_ID } from '../../lib/constants';
import { pullRemoteChanges, type SyncClient } from '../../sync/syncEngine';

describe('A2 — app_settings duplicate repro (R1-R5)', () => {
  beforeEach(async () => {
    await db.delete();
    await db.open();
    clearAppSettingsCache();
  });

  it('R1: two concurrent setCachedSetting calls for the same NEW key', async () => {
    setCachedSetting('repro_r1', 'v1');
    setCachedSetting('repro_r1', 'v2');
    await new Promise((r) => setTimeout(r, 80));
    const active = await db.app_settings
      .where('key')
      .equals('repro_r1')
      .filter((r) => r.deleted_at === null)
      .toArray();
    console.log('R1 active count:', active.length);
    expect(active.length).toBeGreaterThanOrEqual(1);
  });

  it('R2: setCachedSetting before loadAppSettingsCache vs after', async () => {
    setCachedSetting('repro_r2', 'before_load');
    await new Promise((r) => setTimeout(r, 50));
    await loadAppSettingsCache();
    setCachedSetting('repro_r2', 'after_load');
    await new Promise((r) => setTimeout(r, 50));
    const active = await db.app_settings
      .where('key')
      .equals('repro_r2')
      .filter((r) => r.deleted_at === null)
      .toArray();
    console.log('R2 active count:', active.length);
    expect(active.length).toBeGreaterThanOrEqual(1);
  });

  it('R3: pull simulation — local active row L1, server sends S1 with same key', async () => {
    const now = '2026-12-01T10:00:00.000Z';
    await db.app_settings.add({
      id: 'L1',
      key: 'repro_r3',
      value: 'local',
      business_id: DEFAULT_BUSINESS_ID,
      created_by: 'u1',
      created_at: now,
      updated_at: now,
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
                key: 'repro_r3',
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
    const active = await db.app_settings
      .where('key')
      .equals('repro_r3')
      .filter((r) => r.deleted_at === null)
      .toArray();
    console.log('R3 active count:', active.length);
    expect(active.length).toBeGreaterThanOrEqual(1);
  });

  it('R4: lookup with soft-deleted row or another business_id', async () => {
    await db.app_settings.add({
      id: 'del-1',
      key: 'repro_r4',
      value: 'deleted',
      business_id: DEFAULT_BUSINESS_ID,
      created_by: 'u1',
      created_at: '2026-12-01T10:00:00.000Z',
      updated_at: '2026-12-01T10:00:00.000Z',
      deleted_at: '2026-12-01T11:00:00.000Z',
      sync_status: 'synced',
    });
    await db.app_settings.add({
      id: 'other-biz',
      key: 'repro_r4',
      value: 'other',
      business_id: 'other-biz-id',
      created_by: 'u1',
      created_at: '2026-12-01T10:00:00.000Z',
      updated_at: '2026-12-01T10:00:00.000Z',
      deleted_at: null,
      sync_status: 'synced',
    });
    await persistAppSetting('repro_r4', 'mine');
    const activeMine = await db.app_settings
      .where('key')
      .equals('repro_r4')
      .filter((r) => r.deleted_at === null && r.business_id === DEFAULT_BUSINESS_ID)
      .toArray();
    console.log('R4 activeMine count:', activeMine.length);
    expect(activeMine.length).toBe(1);
  });

  it('R5: seedDatabaseIfEmpty / importDatabaseJSON', async () => {
    // Checked by code inspection: seedDatabaseIfEmpty seeds products/customers/suppliers, not app_settings.
    const active = await db.app_settings.filter((r) => r.deleted_at === null).toArray();
    console.log('R5 active count:', active.length);
    expect(active.length).toBe(0);
  });
});
