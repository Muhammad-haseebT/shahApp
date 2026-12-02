import { db } from '../db/database';
import type { AppSettingRecord, CurrentUser } from '../types/models';
import { DEFAULT_BUSINESS_ID, DEFAULT_USER_ID } from './constants';
import { emitDataChanged } from './dataEvents';
import { generateUUID } from './uuid';

export const SETTINGS_MIGRATED_KEY = 'egg_khata_settings_migrated';

const LEGACY_LOCALSTORAGE_MAP: Array<{ lsKey: string; settingKey: string; parseJson?: boolean; parseInt?: boolean }> = [
  { lsKey: 'egg_khata_eggs_per_tray', settingKey: 'eggs_per_tray', parseInt: true },
  { lsKey: 'egg_khata_trays_per_crate', settingKey: 'trays_per_crate', parseInt: true },
  { lsKey: 'egg_khata_low_stock_pieces', settingKey: 'low_stock_threshold_pieces', parseInt: true },
  { lsKey: 'egg_khata_invoice_settings', settingKey: 'invoice_settings', parseJson: true },
  { lsKey: 'egg_khata_business_profile', settingKey: 'business_profile', parseJson: true },
  { lsKey: 'egg_khata_max_days_back', settingKey: 'max_days_back', parseInt: true },
  { lsKey: 'egg_khata_reminder_settings', settingKey: 'reminder_settings', parseJson: true },
];

const cache = new Map<string, unknown>();

export function getCachedSetting<T>(key: string, fallback: T): T {
  if (!cache.has(key)) return fallback;
  return cache.get(key) as T;
}

export function clearAppSettingsCache(): void {
  cache.clear();
}

export async function persistAppSetting(
  key: string,
  value: unknown,
  user?: CurrentUser
): Promise<void> {
  cache.set(key, value);
  const now = new Date().toISOString();
  const businessId = user?.business_id ?? DEFAULT_BUSINESS_ID;
  const userId = user?.id ?? DEFAULT_USER_ID;

  await db.transaction('rw', [db.app_settings, db.sync_queue], async () => {
    const existing = await db.app_settings
      .where('key')
      .equals(key)
      .filter((r) => r.deleted_at === null && r.business_id === businessId)
      .first();

    if (existing) {
      const updated: AppSettingRecord = {
        ...existing,
        value,
        updated_at: now,
        sync_status: 'pending',
      };
      await db.app_settings.put(updated);
      await db.sync_queue.add({
        id: generateUUID(),
        table_name: 'app_settings',
        record_id: existing.id,
        operation: 'update',
        payload: updated as unknown as Record<string, unknown>,
        timestamp: now,
        sync_status: 'pending',
        business_id: businessId,
        created_by: userId,
      });
    } else {
      const created: AppSettingRecord = {
        id: generateUUID(),
        key,
        value,
        business_id: businessId,
        created_by: userId,
        created_at: now,
        updated_at: now,
        deleted_at: null,
        sync_status: 'pending',
      };
      await db.app_settings.add(created);
      await db.sync_queue.add({
        id: generateUUID(),
        table_name: 'app_settings',
        record_id: created.id,
        operation: 'create',
        payload: created as unknown as Record<string, unknown>,
        timestamp: now,
        sync_status: 'pending',
        business_id: businessId,
        created_by: userId,
      });
    }
  });
  setTimeout(() => emitDataChanged(), 0);
}

export function setCachedSetting(key: string, value: unknown, user?: CurrentUser): void {
  cache.set(key, value);
  void persistAppSetting(key, value, user).catch(() => {});
}

export async function loadAppSettingsCache(): Promise<void> {
  const rows = await db.app_settings.filter((r) => r.deleted_at === null).toArray();
  cache.clear();
  for (const row of rows) {
    cache.set(row.key, row.value);
  }

  const hasLs = typeof localStorage !== 'undefined' && typeof localStorage.getItem === 'function';
  if (!hasLs) return;

  if (localStorage.getItem(SETTINGS_MIGRATED_KEY) !== '1') {
    for (const item of LEGACY_LOCALSTORAGE_MAP) {
      const raw = localStorage.getItem(item.lsKey);
      if (raw !== null && !cache.has(item.settingKey)) {
        try {
          let parsed: unknown = raw;
          if (item.parseJson) parsed = JSON.parse(raw);
          else if (item.parseInt) {
            const n = Number.parseInt(raw, 10);
            if (!Number.isFinite(n)) continue;
            parsed = n;
          }
          await persistAppSetting(item.settingKey, parsed);
        } catch {
          // skip malformed legacy localStorage value
        }
      }
      if (raw !== null && typeof localStorage.removeItem === 'function') {
        localStorage.removeItem(item.lsKey);
      }
    }
    if (typeof localStorage.setItem === 'function') {
      localStorage.setItem(SETTINGS_MIGRATED_KEY, '1');
    }
  }
}
