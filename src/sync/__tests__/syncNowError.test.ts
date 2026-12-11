// @vitest-environment jsdom
import 'fake-indexeddb/auto';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { db } from '../../db/database';
import * as authSession from '../../lib/authSession';
import { getSyncStatusSnapshot, syncNow, type SyncClient } from '../syncEngine';

describe('syncNow error handling', () => {
  beforeEach(async () => {
    db.close();
    await db.delete();
    await db.open();
    vi.spyOn(authSession, 'getStoredAuthMeta').mockReturnValue({
      userId: 'u1',
      email: 'owner@local',
      role: 'owner',
      businessId: 'biz-1',
    });
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('ends in an error state (not stuck syncing) when pull throws', async () => {
    const client: SyncClient = {
      ping: async () => true,
      upsertBatch: async () => ({ error: null }),
      pullPage: async () => {
        throw new Error('Disk write failed during pull');
      },
    };

    const snap = await syncNow(client);
    expect(snap.state).not.toBe('syncing');
    expect(snap.lastError).toContain('Disk write failed during pull');
    expect(getSyncStatusSnapshot().state).not.toBe('syncing');
  });
});
