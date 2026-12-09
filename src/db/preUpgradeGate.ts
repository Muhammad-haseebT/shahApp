import Dexie from 'dexie';
import { DB_TARGET_DEXIE_VERSION } from './database';

export const EGG_KHATA_DB_NAME = 'egg_khata_db';

export interface LegacyDatabaseInspection {
  exists: boolean;
  rawVersion: number | null;
  dexieVersion: number | null;
  needsUpgrade: boolean;
  targetDexieVersion: number;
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
      resolve({
        exists: true,
        rawVersion,
        dexieVersion,
        needsUpgrade: dexieVersion < targetDexieVersion,
        targetDexieVersion,
      });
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
