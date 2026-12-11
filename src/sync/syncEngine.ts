import type { SupabaseClient } from '@supabase/supabase-js';
import { db } from '../db/database';
import { loadAppSettingsCache } from '../lib/appSettingsCache';
import { ensureFreshSupabaseSession, getStoredAuthMeta } from '../lib/authSession';
import { emitDataChanged, onDataChanged } from '../lib/dataEvents';
import { getBackendMode, getSupabaseClient, isSupabaseConfigured } from '../lib/supabase';
import { refreshCustomerPartyCache, refreshSupplierPartyCache } from '../repositories/dexie/partyCache';
import { useUIStore } from '../store/uiStore';
import type { SyncQueueRecord } from '../types/models';

export const SYNC_TABLE_ORDER = [
  'roles',
  'users',
  'products',
  'customers',
  'suppliers',
  'counters',
  'sales',
  'sale_items',
  'purchases',
  'purchase_items',
  'estimates',
  'estimate_items',
  'payments',
  'expenses',
  'stock_movements',
  'daily_rates',
  'app_settings',
] as const;

const BATCH_SIZE = 50;
const PULL_PAGE_SIZE = 200;
const CURSOR_PREFIX = 'khata_sync_cursor';
const LAST_SYNC_KEY = 'khata_last_synced_at';
const SYNC_HISTORY_KEY = 'khata_sync_history';

export interface SyncHistoryEntry {
  timestamp: string;
  direction: 'push' | 'pull';
  table: string;
  count: number;
  status: 'ok' | 'error';
  error?: string;
}

export function getSyncHistory(): SyncHistoryEntry[] {
  try {
    const raw = localStorage.getItem(SYNC_HISTORY_KEY);
    return raw ? (JSON.parse(raw) as SyncHistoryEntry[]) : [];
  } catch {
    return [];
  }
}

export function appendSyncHistory(entry: SyncHistoryEntry): void {
  try {
    const list = [entry, ...getSyncHistory()].slice(0, 50);
    localStorage.setItem(SYNC_HISTORY_KEY, JSON.stringify(list));
  } catch {
    // ignore storage errors
  }
}

export interface TableComparisonRow {
  table: string;
  localCount: number;
  cloudCount: number;
  diff: number;
}

export async function compareLocalAndCloud(businessId: string): Promise<TableComparisonRow[]> {
  const supabase = getSupabaseClient();
  if (!supabase || !businessId) return [];

  const rows: TableComparisonRow[] = [];
  for (const table of SYNC_TABLE_ORDER) {
    const dexieTable = (db as unknown as Record<string, { filter: (fn: (r: { deleted_at: string | null }) => boolean) => { count: () => Promise<number> } }>)[table];
    const localCount = dexieTable
      ? await dexieTable.filter((r) => r.deleted_at === null).count()
      : 0;
    const { count, error } = await supabase
      .from(table)
      .select('id', { count: 'exact', head: true })
      .eq('business_id', businessId)
      .is('deleted_at', null);
    const cloudCount = error || count === null ? -1 : count;
    rows.push({
      table,
      localCount,
      cloudCount,
      diff: cloudCount < 0 ? 0 : localCount - cloudCount,
    });
  }
  return rows;
}
const BACKOFF_MS = [5_000, 15_000, 30_000, 60_000];

export type CloudSyncState = 'synced' | 'syncing' | 'offline' | 'pending' | 'needs_attention';

export interface SyncStatusSnapshot {
  state: CloudSyncState;
  pendingCount: number;
  failedCount: number;
  lastSyncedAt: string | null;
  lastError: string | null;
  configured: boolean;
}

export interface SyncClient {
  ping(): Promise<boolean>;
  upsertBatch(table: string, rows: Record<string, unknown>[]): Promise<{ error: string | null }>;
  pullPage(
    table: string,
    businessId: string,
    cursor: string,
    from: number,
    to: number
  ): Promise<{ rows: Record<string, unknown>[]; error: string | null }>;
}

export function createSupabaseSyncClient(supabase: SupabaseClient): SyncClient {
  return {
    async ping() {
      try {
        const { error } = await supabase.from('businesses').select('id').limit(1);
        return !error;
      } catch {
        return false;
      }
    },
    async upsertBatch(table, rows) {
      try {
        const onConflict =
          table === 'daily_rates'
            ? 'business_id,rate_date'
            : table === 'counters'
              ? 'business_id,key'
              : 'id';
        const { error } = await supabase.from(table).upsert(rows, { onConflict });
        return { error: error ? error.message : null };
      } catch (err) {
        return { error: err instanceof Error ? err.message : 'Network error during upsert' };
      }
    },
    async pullPage(table, businessId, cursor, from, to) {
      try {
        const { data, error } = await supabase
          .from(table)
          .select('*')
          .eq('business_id', businessId)
          .gt('server_updated_at', cursor)
          .order('server_updated_at', { ascending: true })
          .range(from, to);
        if (error) return { rows: [], error: error.message };
        return { rows: (data as Record<string, unknown>[]) ?? [], error: null };
      } catch (err) {
        return { rows: [], error: err instanceof Error ? err.message : 'Network error during pull' };
      }
    },
  };
}

export function stripLocalSyncFields(payload: Record<string, unknown>): Record<string, unknown> {
  const copy = { ...payload };
  delete copy.sync_status;
  delete copy.server_updated_at;
  return copy;
}

const EPOCH_CURSOR = '1970-01-01T00:00:00.000Z';

async function getCursor(businessId: string, table: string): Promise<string> {
  const row = await db.sync_meta.get(`${CURSOR_PREFIX}:${businessId}:${table}`);
  return row?.value ?? EPOCH_CURSOR;
}

async function setCursor(businessId: string, table: string, value: string): Promise<void> {
  await db.sync_meta.put({ key: `${CURSOR_PREFIX}:${businessId}:${table}`, value });
}

async function readLastSyncedAt(): Promise<string | null> {
  const row = await db.sync_meta.get(LAST_SYNC_KEY);
  return row?.value ?? null;
}

async function writeLastSyncedAt(iso: string): Promise<void> {
  await db.sync_meta.put({ key: LAST_SYNC_KEY, value: iso });
}

async function isLocalBusinessDataEmpty(): Promise<boolean> {
  const counts = await Promise.all([
    db.customers.count(),
    db.suppliers.count(),
    db.sales.count(),
    db.purchases.count(),
    db.estimates.count(),
    db.payments.count(),
    db.expenses.count(),
    db.stock_movements.count(),
  ]);
  return counts.every((c) => c === 0);
}

export async function pushPendingQueue(
  client: SyncClient,
  businessId?: string
): Promise<{ pushed: number; failed: number; lastError: string | null }> {
  const allPending = await db.sync_queue
    .where('sync_status')
    .equals('pending')
    .toArray();

  const filtered = businessId
    ? allPending.filter((q) => q.business_id === businessId)
    : allPending;
  filtered.sort((a, b) => a.timestamp.localeCompare(b.timestamp));

  if (filtered.length === 0) return { pushed: 0, failed: 0, lastError: null };

  // Group by table in parent-before-child order
  const byTable = new Map<string, SyncQueueRecord[]>();
  for (const item of filtered) {
    const list = byTable.get(item.table_name) ?? [];
    list.push(item);
    byTable.set(item.table_name, list);
  }

  const orderedTables = [
    ...SYNC_TABLE_ORDER.filter((t) => byTable.has(t)),
    ...[...byTable.keys()].filter((t) => !(SYNC_TABLE_ORDER as readonly string[]).includes(t)),
  ];

  let pushed = 0;
  let failed = 0;
  let lastError: string | null = null;

  for (const table of orderedTables) {
    const entries = byTable.get(table) ?? [];
    // Deduplicate by record_id keeping latest payload, while tracking all queue ids
    const latestByRecord = new Map<string, { payload: Record<string, unknown>; queueIds: string[] }>();
    for (const entry of entries) {
      const existing = latestByRecord.get(entry.record_id);
      if (existing) {
        existing.payload = stripLocalSyncFields(entry.payload);
        existing.queueIds.push(entry.id);
      } else {
        latestByRecord.set(entry.record_id, {
          payload: stripLocalSyncFields(entry.payload),
          queueIds: [entry.id],
        });
      }
    }

    const items = [...latestByRecord.entries()];
    for (let i = 0; i < items.length; i += BATCH_SIZE) {
      const batch = items.slice(i, i + BATCH_SIZE);
      const rows = batch.map(([, v]) => v.payload);
      const res = await client.upsertBatch(table, rows);

      if (!res.error) {
        const qIds = batch.flatMap(([, v]) => v.queueIds);
        const recIds = batch.map(([recId]) => recId);
        await markQueueAndRecordsSynced(table, qIds, recIds);
        pushed += qIds.length;
      } else {
        // Fallback to single-row upserts so one failing entry does not block others
        for (const [recId, val] of batch) {
          const singleRes = await client.upsertBatch(table, [val.payload]);
          if (!singleRes.error) {
            await markQueueAndRecordsSynced(table, val.queueIds, [recId]);
            pushed += val.queueIds.length;
          } else {
            lastError = singleRes.error;
            failed += val.queueIds.length;
            await db.sync_queue
              .where('id')
              .anyOf(val.queueIds)
              .modify((q) => {
                q.sync_status = 'failed';
                q.error_message = singleRes.error ?? 'Unknown sync error';
                q.attempts = (q.attempts ?? 0) + 1;
              });
          }
        }
      }
    }
  }

  return { pushed, failed, lastError };
}

async function markQueueAndRecordsSynced(
  table: string,
  queueIds: string[],
  recordIds: string[]
): Promise<void> {
  const dexieTable = db.tables.find((t) => t.name === table);
  await db.transaction('rw', dexieTable ? [db.sync_queue, dexieTable] : [db.sync_queue], async () => {
    await db.sync_queue.where('id').anyOf(queueIds).modify({ sync_status: 'synced', error_message: undefined });
    if (dexieTable) {
      await dexieTable.where('id').anyOf(recordIds).modify({ sync_status: 'synced' });
    }
  });
}

let isApplyingPull = false;

export interface AppSettingPullRow {
  id: string;
  business_id?: string;
  key?: string;
  value?: unknown;
  updated_at?: string;
  deleted_at?: string | null;
  [k: string]: unknown;
}

export function mergeAppSettingsPull(
  localActiveRows: AppSettingPullRow[],
  serverRows: AppSettingPullRow[],
  pendingKeys: Set<string>,
): { toPut: AppSettingPullRow[]; toSoftDeleteLocalIds: string[] } {
  const localByKey = new Map<string, AppSettingPullRow>();
  for (const row of localActiveRows) {
    if (row.deleted_at !== null && row.deleted_at !== undefined) continue;
    const k = `${row.business_id ?? ''}\0${row.key ?? ''}`;
    const prev = localByKey.get(k);
    if (
      !prev ||
      String(row.updated_at ?? '').localeCompare(String(prev.updated_at ?? '')) > 0 ||
      (String(row.updated_at ?? '') === String(prev.updated_at ?? '') &&
        String(row.id).localeCompare(String(prev.id)) > 0)
    ) {
      localByKey.set(k, row);
    }
  }

  const serverWinnerByKey = new Map<string, AppSettingPullRow>();
  for (const row of serverRows) {
    const k = `${row.business_id ?? ''}\0${row.key ?? ''}`;
    const prev = serverWinnerByKey.get(k);
    if (
      !prev ||
      String(row.updated_at ?? '').localeCompare(String(prev.updated_at ?? '')) > 0 ||
      (String(row.updated_at ?? '') === String(prev.updated_at ?? '') &&
        String(row.id).localeCompare(String(prev.id)) > 0)
    ) {
      serverWinnerByKey.set(k, row);
    }
  }

  const toPut: AppSettingPullRow[] = [];
  for (const [k, winner] of serverWinnerByKey.entries()) {
    if (pendingKeys.has(k)) continue;
    const local = localByKey.get(k);
    if (local) {
      if (String(winner.updated_at ?? '') > String(local.updated_at ?? '')) {
        const clean: AppSettingPullRow = { ...winner, id: local.id };
        delete clean.server_updated_at;
        clean.sync_status = 'synced';
        toPut.push(clean);
      }
    } else {
      const clean: AppSettingPullRow = { ...winner };
      delete clean.server_updated_at;
      clean.sync_status = 'synced';
      toPut.push(clean);
    }
  }

  return { toPut, toSoftDeleteLocalIds: [] };
}

export async function pullRemoteChanges(
  client: SyncClient,
  businessId: string
): Promise<{ applied: number; error: string | null }> {
  const forceFullPull = await isLocalBusinessDataEmpty();

  // Stage all table pulls in memory first so an initial_paid violation aborts
  // the entire pull before any local write or cursor advance.
  const stagedTables: Array<{
    table: string;
    dexieTable: (typeof db.tables)[number];
    toPut: Record<string, unknown>[];
    cursor: string;
    maxServerUpdatedAt: string;
  }> = [];
  let missingInitialPaidCount = 0;
  const touchedCustomerIds = new Set<string>();
  const touchedSupplierIds = new Set<string>();

  for (const table of SYNC_TABLE_ORDER) {
    const cursor = forceFullPull ? EPOCH_CURSOR : await getCursor(businessId, table);
    let offset = 0;
    let maxServerUpdatedAt = cursor;
    const dexieTable = db.tables.find((t) => t.name === table);
    if (!dexieTable) continue;

    const toPut: Record<string, unknown>[] = [];
    let pendingAppSettingKeys: Set<string> | null = null;
    let localActiveAppSettings: AppSettingPullRow[] | null = null;

    while (true) {
      const { rows, error } = await client.pullPage(
        table,
        businessId,
        cursor,
        offset,
        offset + PULL_PAGE_SIZE - 1
      );
      if (error) return { applied: 0, error };
      if (rows.length === 0) break;

      for (const remote of rows) {
        const srvTs = typeof remote.server_updated_at === 'string' ? remote.server_updated_at : '';
        if (srvTs && srvTs > maxServerUpdatedAt) {
          maxServerUpdatedAt = srvTs;
        }
      }

      if (table === 'app_settings') {
        if (!localActiveAppSettings) {
          localActiveAppSettings = (await db.app_settings
            .filter((r) => r.deleted_at === null)
            .toArray()) as unknown as AppSettingPullRow[];
        }
        if (!pendingAppSettingKeys) {
          const pendingQueue = await db.sync_queue
            .where('table_name')
            .equals('app_settings')
            .filter((q) => q.sync_status === 'pending')
            .toArray();
          pendingAppSettingKeys = new Set<string>();
          for (const q of pendingQueue) {
            const bid = q.business_id ?? (q.payload?.business_id as string | undefined) ?? '';
            const k = String(q.payload?.key ?? '');
            if (k) pendingAppSettingKeys.add(`${bid}\0${k}`);
          }
        }
        const merged = mergeAppSettingsPull(localActiveAppSettings, rows as AppSettingPullRow[], pendingAppSettingKeys);
        toPut.push(...merged.toPut);
      } else {
        for (const remote of rows) {
          const id = String(remote.id ?? '');
          if (!id) continue;
          const local = (await dexieTable.get(id)) as Record<string, unknown> | undefined;
          const remoteUpdated = String(remote.updated_at ?? '');
          const localUpdated = String(local?.updated_at ?? '');
          if (!local || remoteUpdated >= localUpdated) {
            const clean = { ...remote };
            delete clean.server_updated_at;
            clean.sync_status = 'synced';
            if (table === 'sales' || table === 'purchases') {
              const hasRemoteIp = clean.initial_paid !== undefined && clean.initial_paid !== null;
              if (!hasRemoteIp) {
                const localIp = local?.initial_paid;
                if (typeof localIp === 'number' && Number.isFinite(localIp)) {
                  clean.initial_paid = localIp;
                } else if (clean.deleted_at === null || clean.deleted_at === undefined) {
                  missingInitialPaidCount++;
                  continue;
                }
              }
            }
            if (table === 'sales' && typeof local?.customer_id === 'string' && local.customer_id !== clean.customer_id) {
              touchedCustomerIds.add(local.customer_id);
            } else if (table === 'purchases' && typeof local?.supplier_id === 'string' && local.supplier_id !== clean.supplier_id) {
              touchedSupplierIds.add(local.supplier_id);
            } else if (table === 'payments' && local && (local.party_id !== clean.party_id || local.party_type !== clean.party_type)) {
              if (local.party_type === 'customer' && typeof local.party_id === 'string') {
                touchedCustomerIds.add(local.party_id);
              } else if (local.party_type === 'supplier' && typeof local.party_id === 'string') {
                touchedSupplierIds.add(local.party_id);
              }
            }
            toPut.push(clean);
          }
        }
      }

      if (rows.length < PULL_PAGE_SIZE) break;
      offset += PULL_PAGE_SIZE;
    }

    stagedTables.push({ table, dexieTable, toPut, cursor, maxServerUpdatedAt });
  }

  if (missingInitialPaidCount > 0) {
    return {
      applied: 0,
      error: `Sync blocked: ${missingInitialPaidCount} remote bill(s) are missing initial_paid. Please update the source device first.`,
    };
  }

  const tablesToWrite = stagedTables.filter((s) => s.toPut.length > 0).map((s) => s.dexieTable);
  const txTables = Array.from(new Set<typeof db.sync_meta | (typeof db.tables)[number]>([db.sync_meta, ...tablesToWrite]));

  let applied = 0;
  let appSettingsChanged = false;

  await db.transaction('rw', txTables, async () => {
    for (const staged of stagedTables) {
      if (staged.toPut.length > 0) {
        await staged.dexieTable.bulkPut(staged.toPut as never[]);
        applied += staged.toPut.length;

        if (staged.table === 'app_settings') {
          appSettingsChanged = true;
        } else if (staged.table === 'sales') {
          for (const r of staged.toPut) {
            if (typeof r.customer_id === 'string') touchedCustomerIds.add(r.customer_id);
          }
        } else if (staged.table === 'purchases') {
          for (const r of staged.toPut) {
            if (typeof r.supplier_id === 'string') touchedSupplierIds.add(r.supplier_id);
          }
        } else if (staged.table === 'payments') {
          for (const r of staged.toPut) {
            if (r.party_type === 'customer' && typeof r.party_id === 'string') {
              touchedCustomerIds.add(r.party_id);
            } else if (r.party_type === 'supplier' && typeof r.party_id === 'string') {
              touchedSupplierIds.add(r.party_id);
            }
          }
        }
      }

      if (staged.maxServerUpdatedAt > staged.cursor) {
        await setCursor(businessId, staged.table, staged.maxServerUpdatedAt);
      }
    }
  });

  try {
    if (appSettingsChanged) {
      await loadAppSettingsCache();
      const [customers, suppliers] = await Promise.all([
        db.customers.filter((c) => c.deleted_at === null).toArray(),
        db.suppliers.filter((s) => s.deleted_at === null).toArray(),
      ]);
      for (const c of customers) await refreshCustomerPartyCache(c.id);
      for (const s of suppliers) await refreshSupplierPartyCache(s.id);
    } else {
      for (const cid of touchedCustomerIds) await refreshCustomerPartyCache(cid);
      for (const sid of touchedSupplierIds) await refreshSupplierPartyCache(sid);
    }
  } catch {
    // Derived cache refresh failure after commit must not fail the committed pull
  }

  if (applied > 0) {
    isApplyingPull = true;
    try {
      emitDataChanged();
    } finally {
      isApplyingPull = false;
    }
  }

  return { applied, error: null };
}

// --- Live Sync Coordinator & Status Store ---

let currentSnapshot: SyncStatusSnapshot = {
  state: isSupabaseConfigured() ? 'synced' : 'offline',
  pendingCount: 0,
  failedCount: 0,
  lastSyncedAt: null,
  lastError: null,
  configured: isSupabaseConfigured(),
};

const statusListeners = new Set<(s: SyncStatusSnapshot) => void>();

export function getSyncStatusSnapshot(): SyncStatusSnapshot {
  return currentSnapshot;
}

export function subscribeSyncStatus(cb: (s: SyncStatusSnapshot) => void): () => void {
  statusListeners.add(cb);
  cb(currentSnapshot);
  return () => {
    statusListeners.delete(cb);
  };
}

function setSnapshot(patch: Partial<SyncStatusSnapshot>): void {
  currentSnapshot = { ...currentSnapshot, ...patch };
  for (const cb of statusListeners) {
    try {
      cb(currentSnapshot);
    } catch {
      // ignore
    }
  }
}

export async function getFailedSyncEntries(): Promise<SyncQueueRecord[]> {
  return db.sync_queue.where('sync_status').equals('failed').toArray();
}

export async function retryFailedSyncEntry(queueId: string): Promise<void> {
  await db.sync_queue.update(queueId, { sync_status: 'pending', error_message: undefined });
  await refreshQueueCounts();
  void syncNow();
}

export async function refreshQueueCounts(): Promise<{ pendingCount: number; failedCount: number }> {
  const businessId = getStoredAuthMeta()?.businessId;
  const [pendingRows, failedRows] = await Promise.all([
    db.sync_queue.where('sync_status').equals('pending').toArray(),
    db.sync_queue.where('sync_status').equals('failed').toArray(),
  ]);
  const pendingCount = businessId ? pendingRows.filter((q) => q.business_id === businessId).length : pendingRows.length;
  const failedCount = businessId ? failedRows.filter((q) => q.business_id === businessId).length : failedRows.length;
  const state: CloudSyncState =
    failedCount > 0
      ? 'needs_attention'
      : !isSupabaseConfigured()
        ? 'offline'
        : currentSnapshot.state === 'syncing'
          ? 'syncing'
          : currentSnapshot.state === 'offline'
            ? 'offline'
            : pendingCount > 0
              ? 'pending'
              : 'synced';
  setSnapshot({ pendingCount, failedCount, state });
  return { pendingCount, failedCount };
}

let inFlightSync: Promise<SyncStatusSnapshot> | null = null;
let failureStreak = 0;
let pushTimer: ReturnType<typeof setTimeout> | null = null;
let backoffTimer: ReturnType<typeof setTimeout> | null = null;

export async function syncNow(clientOverride?: SyncClient): Promise<SyncStatusSnapshot> {
  if (inFlightSync) return inFlightSync;

  inFlightSync = (async () => {
    try {
      const supabase = getSupabaseClient();
    const client = clientOverride ?? (supabase ? createSupabaseSyncClient(supabase) : null);
    const auth = getStoredAuthMeta();

    if (!client || !auth?.businessId) {
      const counts = await refreshQueueCounts();
      setSnapshot({
        state: counts.failedCount > 0 ? 'needs_attention' : 'offline',
        configured: isSupabaseConfigured(),
      });
      return currentSnapshot;
    }

    setSnapshot({ state: 'syncing', configured: true });

    const online = await client.ping();
    if (!online) {
      failureStreak = Math.min(failureStreak + 1, BACKOFF_MS.length - 1);
      const counts = await refreshQueueCounts();
      setSnapshot({
        state: counts.failedCount > 0 ? 'needs_attention' : 'offline',
        lastError: 'Offline — server unreachable',
      });
      scheduleBackoffRetry();
      return currentSnapshot;
    }

    if (!clientOverride) {
      const sessionCheck = await ensureFreshSupabaseSession();
      if (!sessionCheck.ok) {
        if (sessionCheck.reason === 'rejected') {
          useUIStore.getState().setLoggedIn(false);
          setSnapshot({
            state: 'offline',
            lastError: 'Session expired. Please log in again.',
          });
          return currentSnapshot;
        }
        // Network error during refresh: stay offline & keep user logged in
        const counts = await refreshQueueCounts();
        setSnapshot({
          state: counts.failedCount > 0 ? 'needs_attention' : 'offline',
          lastError: 'Offline — will refresh session when online',
        });
        scheduleBackoffRetry();
        return currentSnapshot;
      }
    }

    const pushRes = await pushPendingQueue(client, auth.businessId);
    const pullRes = await pullRemoteChanges(client, auth.businessId);

    const nowIso = new Date().toISOString();
    const errorMsg = pushRes.lastError ?? pullRes.error ?? null;
    if (!errorMsg && pushRes.failed === 0) {
      failureStreak = 0;
      await writeLastSyncedAt(nowIso);
    }

    const lastSyncedAt =
      !errorMsg && pushRes.failed === 0 ? nowIso : await readLastSyncedAt();
    const counts = await refreshQueueCounts();
    setSnapshot({
      lastSyncedAt,
      lastError: errorMsg,
      state:
        counts.failedCount > 0
          ? 'needs_attention'
          : counts.pendingCount > 0
            ? 'pending'
            : 'synced',
    });
    return currentSnapshot;
    } catch (err) {
      failureStreak = Math.min(failureStreak + 1, BACKOFF_MS.length - 1);
      const message = err instanceof Error ? err.message : 'Sync failed';
      const counts = await refreshQueueCounts().catch(() => ({ pendingCount: 0, failedCount: 0 }));
      setSnapshot({
        state: counts.failedCount > 0 ? 'needs_attention' : 'offline',
        lastError: message,
      });
      scheduleBackoffRetry();
      return currentSnapshot;
    }
  })().finally(() => {
    inFlightSync = null;
  });

  return inFlightSync;
}

function scheduleBackoffRetry(): void {
  if (backoffTimer) clearTimeout(backoffTimer);
  const delay = BACKOFF_MS[Math.min(failureStreak, BACKOFF_MS.length - 1)];
  backoffTimer = setTimeout(() => {
    void syncNow();
  }, delay);
}

const AUTO_SYNC_KEY = 'khata_auto_sync_enabled';

export function isAutoSyncEnabled(): boolean {
  try {
    return localStorage.getItem(AUTO_SYNC_KEY) !== 'false';
  } catch {
    return true;
  }
}

export function setAutoSyncEnabled(enabled: boolean): void {
  try {
    localStorage.setItem(AUTO_SYNC_KEY, enabled ? 'true' : 'false');
  } catch {
    // ignore storage errors
  }
}

export function scheduleSyncPush(): void {
  if (getBackendMode() !== 'supabase') return;
  if (isApplyingPull) return;
  void refreshQueueCounts();
  if (!isAutoSyncEnabled()) return;
  if (pushTimer) clearTimeout(pushTimer);
  pushTimer = setTimeout(() => {
    void syncNow();
  }, 1200);
}

let lifecycleStarted = false;

export function startSyncLifecycle(): () => void {
  if (getBackendMode() !== 'supabase') return () => {};
  if (lifecycleStarted) return () => {};
  lifecycleStarted = true;

  const unsubData = onDataChanged(() => {
    scheduleSyncPush();
  });

  const handleOnline = () => {
    failureStreak = 0;
    if (isAutoSyncEnabled()) void syncNow();
  };
  const handleFocus = () => {
    if (isAutoSyncEnabled()) void syncNow();
  };
  const handleVisibility = () => {
    if (document.visibilityState === 'visible' && isAutoSyncEnabled()) {
      void syncNow();
    }
  };

  window.addEventListener('online', handleOnline);
  window.addEventListener('focus', handleFocus);
  document.addEventListener('visibilitychange', handleVisibility);

  const intervalId = setInterval(() => {
    if (isAutoSyncEnabled()) void syncNow();
  }, 45_000);

  void readLastSyncedAt().then((ts) => {
    if (ts && !currentSnapshot.lastSyncedAt) {
      setSnapshot({ lastSyncedAt: ts });
    }
  });
  void refreshQueueCounts().then(() => syncNow());

  return () => {
    lifecycleStarted = false;
    unsubData();
    window.removeEventListener('online', handleOnline);
    window.removeEventListener('focus', handleFocus);
    document.removeEventListener('visibilitychange', handleVisibility);
    clearInterval(intervalId);
    if (pushTimer) clearTimeout(pushTimer);
    if (backoffTimer) clearTimeout(backoffTimer);
  };
}
