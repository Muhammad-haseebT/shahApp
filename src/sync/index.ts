/**
 * Sync Engine Placeholder (Phase 2 - Supabase Integration)
 *
 * TODO:
 * 1. Read pending entries from `sync_queue` ordered by `timestamp` ASC.
 * 2. Push batched mutations (create/update/delete) to Supabase Postgres tables.
 * 3. Mark synced `sync_queue` entries and underlying records as `sync_status = 'synced'`.
 * 4. Pull remote deltas by `updated_at > last_synced_at` and merge into Dexie.
 * 5. Handle conflict resolution (server-wins or last-write-wins per table).
 */
export async function triggerSyncPlaceholder(): Promise<{ pendingCount: number }> {
  // Intentionally a no-op in Phase 1.
  return { pendingCount: 0 };
}
