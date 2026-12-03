# SYNC_PARKED.md (Supabase Sync — Parked for Local Mode)

Remote Supabase sync is parked (`VITE_BACKEND_MODE=local` is default). When enabling sync later:
1. **LWW by epoch**: Resolve conflicts using `updated_at` epoch timestamps.
2. **Business scoping**: Scope all queries and RLS policies by `business_id`; enforce a different-business login guard before overwriting local Dexie data.
3. **Consolidated ALTER migration**: Run `supabase/*.sql` migrations for existing tables and map any legacy non-UUID IDs (`prod_egg` -> UUID).
4. **Real-Supabase E2E**: Run E2E against a dedicated staging Supabase project with `ALLOW_REMOTE_DB=yes`.
