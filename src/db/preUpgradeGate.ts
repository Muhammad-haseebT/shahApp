import Dexie from 'dexie';
import { DB_TARGET_DEXIE_VERSION } from './database';

export const EGG_KHATA_DB_NAME = 'egg_khata_db';
export const MONEY_V2_DONE_KEY = 'money_v2_migration_done';

export interface LegacyDatabaseInspection {
  exists: boolean;
  rawVersion: number | null;
  dexieVersion: number | null;
  needsUpgrade: boolean;
  targetDexieVersion: number;
}

async function checkNeedsUpgradeWithoutUpgrading(
  dexieVersion: number,
  targetDexieVersion: number,
): Promise<boolean> {
  const dyn = new Dexie(EGG_KHATA_DB_NAME);
  await dyn.open();
  try {
    const hasSyncMeta = dyn.tables.some((t) => t.name === 'sync_meta');
    if (hasSyncMeta) {
      const marker = await dyn.table('sync_meta').get(MONEY_V2_DONE_KEY);
      if (marker && typeof marker.value === 'string' && marker.value.length > 0) {
        if (marker.value === 'needs_review') {
          return true;
        }
        return dexieVersion < targetDexieVersion;
      }
    }

    const hasMissingIn = async (tableName: string): Promise<boolean> => {
      if (!dyn.tables.some((t) => t.name === tableName)) return false;
      const rows = (await dyn.table(tableName).toArray()) as Array<{
        deleted_at?: unknown;
        initial_paid?: unknown;
      }>;
      return rows.some(
        (r) =>
          (r.deleted_at === null || r.deleted_at === undefined) &&
          (r.initial_paid === undefined || r.initial_paid === null),
      );
    };

    const anyMissing = (await hasMissingIn('sales')) || (await hasMissingIn('purchases'));
    if (anyMissing) {
      return true;
    }

    // Marker absent and nothing is missing (fresh install or already complete) -> write 'done' if schema is ready
    if (hasSyncMeta && dexieVersion >= targetDexieVersion) {
      await dyn.table('sync_meta').put({
        key: MONEY_V2_DONE_KEY,
        value: 'done',
      });
    }
    return dexieVersion < targetDexieVersion;
  } finally {
    dyn.close();
  }
}

export async function markMoneyV2MigrationStatus(status: 'done' | 'needs_review'): Promise<void> {
  const { db } = await import('./database');
  await db.sync_meta.put({
    key: MONEY_V2_DONE_KEY,
    value: status,
  });
}

export async function markMoneyV2MigrationDone(): Promise<void> {
  await markMoneyV2MigrationStatus('done');
}

export async function inspectLegacyDatabase(): Promise<LegacyDatabaseInspection> {
  const targetDexieVersion = DB_TARGET_DEXIE_VERSION;
  if (typeof indexedDB === 'undefined') {
    return { exists: false, rawVersion: null, dexieVersion: null, needsUpgrade: false, targetDexieVersion };
  }

  if (typeof indexedDB.databases === 'function') {
    try {
      const list = await indexedDB.databases();
      const found = list.some((d) => d.name === EGG_KHATA_DB_NAME);
      if (!found) {
        return { exists: false, rawVersion: null, dexieVersion: null, needsUpgrade: false, targetDexieVersion };
      }
    } catch {
      // fall through to open probe
    }
  }

  return new Promise<LegacyDatabaseInspection>((resolve, reject) => {
    let createdByProbe = false;
    const req = indexedDB.open(EGG_KHATA_DB_NAME);

    req.onupgradeneeded = (ev) => {
      if (ev.oldVersion === 0) {
        createdByProbe = true;
        try {
          req.transaction?.abort();
        } catch {
          // ignore abort error; cleanup handled below
        }
      }
    };

    req.onerror = () => {
      if (createdByProbe) {
        const del = indexedDB.deleteDatabase(EGG_KHATA_DB_NAME);
        del.onsuccess = () =>
          resolve({ exists: false, rawVersion: null, dexieVersion: null, needsUpgrade: false, targetDexieVersion });
        del.onerror = () =>
          resolve({ exists: false, rawVersion: null, dexieVersion: null, needsUpgrade: false, targetDexieVersion });
        return;
      }
      reject(req.error ?? new Error('Failed to inspect IndexedDB'));
    };

    req.onsuccess = () => {
      const idb = req.result;
      const rawVersion = idb.version;
      idb.close();

      if (createdByProbe) {
        const del = indexedDB.deleteDatabase(EGG_KHATA_DB_NAME);
        del.onsuccess = () =>
          resolve({ exists: false, rawVersion: null, dexieVersion: null, needsUpgrade: false, targetDexieVersion });
        del.onerror = () =>
          resolve({ exists: false, rawVersion: null, dexieVersion: null, needsUpgrade: false, targetDexieVersion });
        return;
      }

      const dexieVersion = Math.round(rawVersion / 10);
      checkNeedsUpgradeWithoutUpgrading(dexieVersion, targetDexieVersion)
        .then((needsUpgrade) =>
          resolve({
            exists: true,
            rawVersion,
            dexieVersion,
            needsUpgrade,
            targetDexieVersion,
          }),
        )
        .catch(reject);
    };
  });
}

export async function exportLegacyDatabaseJSON(): Promise<string> {
  const dyn = new Dexie(EGG_KHATA_DB_NAME);
  await dyn.open();
  try {
    const dexieVersion = Math.round(dyn.verno);
    const tables: Record<string, unknown[]> = {};
    for (const table of dyn.tables) {
      tables[table.name] = await table.toArray();
    }
    return JSON.stringify(
      {
        exported_at: new Date().toISOString(),
        version: dexieVersion,
        tables,
      },
      null,
      2,
    );
  } finally {
    dyn.close();
  }
}

export async function verifyBackupJSON(json: string, checkDbCounts = true): Promise<Record<string, number>> {
  if (!json || json.trim().length === 0) {
    throw new Error('Backup is empty.');
  }
  let parsed: { tables?: Record<string, unknown[]> };
  try {
    parsed = JSON.parse(json) as { tables?: Record<string, unknown[]> };
  } catch {
    throw new Error('Backup JSON is invalid and could not be parsed.');
  }
  if (!parsed || typeof parsed !== 'object' || !parsed.tables || typeof parsed.tables !== 'object') {
    throw new Error('Backup JSON is invalid: missing tables.');
  }
  const counts: Record<string, number> = {};
  for (const [k, v] of Object.entries(parsed.tables)) {
    if (!Array.isArray(v)) {
      throw new Error(`Backup JSON is invalid: table "${k}" is not an array.`);
    }
    counts[k] = v.length;
  }

  if (checkDbCounts && typeof indexedDB !== 'undefined' && typeof indexedDB.databases === 'function') {
    try {
      const dbs = await indexedDB.databases();
      if (dbs.some((d) => d.name === EGG_KHATA_DB_NAME)) {
        const dyn = new Dexie(EGG_KHATA_DB_NAME);
        await dyn.open();
        try {
          for (const t of dyn.tables) {
            const actualCount = await t.count();
            if (counts[t.name] !== actualCount) {
              throw new Error(
                `Backup verification failed for "${t.name}": expected ${actualCount} rows, got ${counts[t.name] ?? 0}.`,
              );
            }
          }
        } finally {
          dyn.close();
        }
      }
    } catch (err) {
      if (err instanceof Error && err.message.startsWith('Backup verification failed')) {
        throw err;
      }
    }
  }

  return counts;
}

export function decideGate(input: {
  exists: boolean;
  needsUpgrade: boolean;
  backupConfirmed: boolean;
}): 'proceed' | 'require_backup' {
  if (!input.exists) return 'proceed';
  if (!input.needsUpgrade) return 'proceed';
  if (input.backupConfirmed) return 'proceed';
  return 'require_backup';
}
