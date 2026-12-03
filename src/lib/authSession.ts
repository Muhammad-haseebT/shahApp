import { db } from '../db/database';
import { seedDatabaseIfEmpty } from '../db/seed';
import { DEFAULT_BUSINESS_ID, DEFAULT_USER_ID } from './constants';
import { getSupabaseClient, isSupabaseConfigured } from './supabase';
import { generateUUID } from './uuid';
import type { UserRoleName } from '../types/models';

const AUTH_META_KEY = 'khata_auth_meta';

export interface StoredAuthMeta {
  userId: string;
  businessId: string;
  email: string;
  role: UserRoleName;
}

export function getStoredAuthMeta(): StoredAuthMeta | null {
  try {
    if (typeof localStorage === 'undefined') return null;
    const raw = localStorage.getItem(AUTH_META_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<StoredAuthMeta>;
    if (!parsed.userId || !parsed.businessId) return null;
    return {
      userId: parsed.userId,
      businessId: parsed.businessId,
      email: parsed.email ?? '',
      role: parsed.role ?? 'owner',
    };
  } catch {
    return null;
  }
}

export function setStoredAuthMeta(meta: StoredAuthMeta): void {
  try {
    if (typeof localStorage === 'undefined') return;
    localStorage.setItem(AUTH_META_KEY, JSON.stringify(meta));
  } catch {
    // ignore storage errors
  }
}

export function clearStoredAuthMeta(): void {
  try {
    if (typeof localStorage === 'undefined') return;
    localStorage.removeItem(AUTH_META_KEY);
  } catch {
    // ignore storage errors
  }
}

export interface AdoptionReport {
  tablesUpdated: Record<string, number>;
  counterIdsRestamped: number;
  enqueuedCount: number;
}

/**
 * Re-stamp any pre-login local_business / local_owner records with the authenticated
 * business_id and user_id so they pass Supabase UUID checks and RLS policies.
 * Also updates matching sync_queue.record_id when counter IDs are re-stamped and
 * ensures every re-stamped record is queued for upload.
 */
export async function adoptLocalBusinessRecords(
  businessId: string,
  userId: string
): Promise<AdoptionReport> {
  const report: AdoptionReport = {
    tablesUpdated: {},
    counterIdsRestamped: 0,
    enqueuedCount: 0,
  };
  if (!businessId || businessId === DEFAULT_BUSINESS_ID) return report;

  const domainTables = db.tables.filter(
    (t) => t.name !== 'sync_queue' && t.name !== 'sync_meta'
  );
  const idRemap = new Map<string, string>();
  const restampedRecords: Array<{ table: string; id: string; payload: Record<string, unknown> }> = [];

  await db.transaction('rw', db.tables, async () => {
    for (const table of domainTables) {
      const rows = await table.toArray();
      let tableCount = 0;

      for (const raw of rows) {
        const row = { ...(raw as Record<string, unknown>) };
        const oldId = String(row.id ?? '');
        let changed = false;

        if (row.business_id === DEFAULT_BUSINESS_ID || row.business_id === 'local_business') {
          row.business_id = businessId;
          changed = true;
        }
        if (row.created_by === DEFAULT_USER_ID || row.created_by === 'local_owner') {
          row.created_by = userId;
          changed = true;
        }
        if (table.name === 'counters' && oldId.startsWith('cnt_')) {
          const newId = generateUUID();
          idRemap.set(oldId, newId);
          row.id = newId;
          report.counterIdsRestamped += 1;
          changed = true;
        }

        if (changed) {
          row.sync_status = 'pending';
          if (table.name === 'counters' && idRemap.has(oldId)) {
            await table.delete(oldId);
            await table.put(row as never);
          } else {
            await table.put(row as never);
          }
          tableCount += 1;
          restampedRecords.push({
            table: table.name,
            id: String(row.id),
            payload: row,
          });
        }
      }

      if (tableCount > 0) {
        report.tablesUpdated[table.name] = tableCount;
      }
    }

    const pendingKeys = new Set<string>();
    await db.sync_queue.toCollection().modify((q) => {
      if (q.business_id === DEFAULT_BUSINESS_ID || q.business_id === 'local_business') {
        q.business_id = businessId;
      }
      if (q.created_by === DEFAULT_USER_ID || q.created_by === 'local_owner') {
        q.created_by = userId;
      }
      const remapped = idRemap.get(q.record_id);
      if (remapped) {
        q.record_id = remapped;
      }
      if (q.payload && typeof q.payload === 'object') {
        if (q.payload.business_id === DEFAULT_BUSINESS_ID || q.payload.business_id === 'local_business') {
          q.payload.business_id = businessId;
        }
        if (q.payload.created_by === DEFAULT_USER_ID || q.payload.created_by === 'local_owner') {
          q.payload.created_by = userId;
        }
        if (remapped) {
          q.payload.id = remapped;
        }
      }
      if (q.sync_status === 'pending') {
        pendingKeys.add(`${q.table_name}:${q.record_id}`);
      }
    });

    const nowIso = new Date().toISOString();
    for (const rec of restampedRecords) {
      const key = `${rec.table}:${rec.id}`;
      if (!pendingKeys.has(key)) {
        await db.sync_queue.add({
          id: generateUUID(),
          table_name: rec.table,
          record_id: rec.id,
          operation: 'update',
          payload: rec.payload,
          timestamp: nowIso,
          sync_status: 'pending',
          business_id: businessId,
          created_by: userId,
        });
        pendingKeys.add(key);
        report.enqueuedCount += 1;
      }
    }
  });

  return report;
}

export interface SessionRefreshClient {
  auth: {
    getSession: () => Promise<{ data: { session: { expires_at?: number } | null } }>;
    refreshSession: () => Promise<{ error: { message?: string; status?: number; name?: string } | null }>;
    signOut: () => Promise<unknown>;
  };
}

export async function ensureFreshSupabaseSession(
  clientOverride?: SessionRefreshClient
): Promise<{ ok: true } | { ok: false; reason: 'network' | 'rejected'; message?: string }> {
  const client = (clientOverride ?? getSupabaseClient()) as SessionRefreshClient | null;
  if (!client) return { ok: true };

  try {
    const { data } = await client.auth.getSession();
    const session = data.session;
    if (!session) {
      return { ok: true };
    }
    const expiresAtMs = (session.expires_at ?? 0) * 1000;
    const needsRefresh = expiresAtMs > 0 && expiresAtMs - Date.now() < 60_000;
    if (!needsRefresh) return { ok: true };

    const { error } = await client.auth.refreshSession();
    if (!error) return { ok: true };

    const msg = (error.message ?? '').toLowerCase();
    const isNetwork =
      msg.includes('fetch') ||
      msg.includes('network') ||
      msg.includes('timeout') ||
      error.status === 0;
    if (isNetwork) {
      return { ok: false, reason: 'network', message: error.message };
    }

    const isRejected =
      error.status === 400 ||
      error.status === 401 ||
      error.status === 403 ||
      msg.includes('invalid') ||
      msg.includes('expired') ||
      msg.includes('refresh_token');
    if (isRejected) {
      await client.auth.signOut().catch(() => {});
      clearStoredAuthMeta();
      return { ok: false, reason: 'rejected', message: error.message };
    }

    return { ok: false, reason: 'network', message: error.message };
  } catch (err) {
    return {
      ok: false,
      reason: 'network',
      message: err instanceof Error ? err.message : 'Network error',
    };
  }
}

const PRE_LOGIN_USER_TABLES = [
  'customers',
  'suppliers',
  'sales',
  'purchases',
  'estimates',
  'payments',
  'expenses',
  'stock_movements',
] as const;

export async function countPreLoginLocalRecords(): Promise<number> {
  let total = 0;
  for (const name of PRE_LOGIN_USER_TABLES) {
    const tbl = db.tables.find((t) => t.name === name);
    if (!tbl) continue;
    const cnt = await tbl
      .filter(
        (r: Record<string, unknown>) =>
          r.deleted_at === null &&
          (r.business_id === DEFAULT_BUSINESS_ID || r.business_id === 'local_business')
      )
      .count();
    total += cnt;
  }
  return total;
}

export async function discardPreLoginLocalRecords(
  businessId: string,
  userId: string
): Promise<void> {
  await db.transaction('rw', db.tables, async () => {
    await Promise.all(db.tables.map((t) => t.clear()));
  });
  await seedDatabaseIfEmpty();
  if (businessId) {
    await adoptLocalBusinessRecords(businessId, userId);
  }
}

export async function signInWithSupabaseEmail(
  email: string,
  password: string
): Promise<
  | {
      ok: true;
      offlineOnly?: boolean;
      pendingAdoptionCount?: number;
      userId?: string;
      businessId?: string;
      email?: string;
      role?: UserRoleName;
    }
  | { ok: false; field: 'email' | 'password'; message: string }
> {
  const supabase = getSupabaseClient();
  if (!supabase) {
    return { ok: true, offlineOnly: true };
  }

  const { data, error } = await supabase.auth.signInWithPassword({ email, password });
  if (error || !data.user) {
    return { ok: false, field: 'password', message: error?.message ?? 'Invalid email or password.' };
  }

  const { data: member } = await supabase
    .from('business_members')
    .select('business_id, role')
    .eq('user_id', data.user.id)
    .is('deleted_at', null)
    .limit(1)
    .maybeSingle();

  const businessId = (member?.business_id as string) || '';
  const role = ((member?.role as UserRoleName) || 'owner');

  setStoredAuthMeta({
    userId: data.user.id,
    businessId,
    email: data.user.email ?? email,
    role,
  });

  if (!businessId) {
    return { ok: true, pendingAdoptionCount: 0, userId: data.user.id, businessId: '', email: data.user.email ?? email, role };
  }

  const preLoginCount = await countPreLoginLocalRecords();
  if (preLoginCount > 0) {
    return {
      ok: true,
      pendingAdoptionCount: preLoginCount,
      userId: data.user.id,
      businessId,
      email: data.user.email ?? email,
      role,
    };
  }

  await adoptLocalBusinessRecords(businessId, data.user.id);
  return { ok: true, pendingAdoptionCount: 0, userId: data.user.id, businessId, email: data.user.email ?? email, role };
}

export async function sendSupabasePasswordReset(email: string): Promise<{ error: string | null }> {
  const supabase = getSupabaseClient();
  if (!supabase) return { error: null };
  const { error } = await supabase.auth.resetPasswordForEmail(email, {
    redirectTo: `${window.location.origin}/settings/change-password`,
  });
  return { error: error ? error.message : null };
}

export async function updateSupabasePassword(
  newPassword: string,
  currentPassword?: string
): Promise<{ error: string | null }> {
  const supabase = getSupabaseClient();
  if (!supabase) return { error: null };
  if (typeof navigator !== 'undefined' && navigator.onLine === false) {
    return { error: 'You are offline. Connect to the internet to change your password.' };
  }
  const { data } = await supabase.auth.getSession();
  if (!data.session) return { error: null };
  if (currentPassword && data.session.user?.email) {
    const { error: reauthErr } = await supabase.auth.signInWithPassword({
      email: data.session.user.email,
      password: currentPassword,
    });
    if (reauthErr) {
      return { error: 'Current password is incorrect.' };
    }
  }
  const { error } = await supabase.auth.updateUser({ password: newPassword });
  return { error: error ? error.message : null };
}

export async function signOutSupabaseSession(): Promise<void> {
  const supabase = getSupabaseClient();
  if (supabase) {
    await supabase.auth.signOut().catch(() => {});
  }
  clearStoredAuthMeta();
}

export { isSupabaseConfigured };
