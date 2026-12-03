# SYNC_PARKED.md (Supabase Sync — Parked for Local Mode)

Remote Supabase sync is parked (`VITE_BACKEND_MODE=local` is default). When enabling sync later, the consolidated ALTER migration must cover:
1. `products`: `is_active boolean DEFAULT true`, legacy `'prod_egg'` -> UUID mapping.
2. `daily_rates`: normalized columns `(rate_date, product_id, unit, kind, rate)` replacing wide `sale_rate_*` / `purchase_rate_*` columns.
3. `sales` & `estimates`: `discount_amount integer DEFAULT 0`.
4. `sale_items` & `estimate_items`: `standard_rate integer NULL`.
5. `app_settings`: `key`, `value` JSONB (including `signature_settings` with <= 200 KB PNG data URL, `eggs_per_tray`, `trays_per_crate`, `business_profile`, `invoice_settings`).
6. `counters`: per-business sequence counters (`sale`, `purchase`, `estimate`).
7. **LWW & Scoping**: Resolve conflicts by `updated_at` epoch, scope all RLS policies by `business_id`, enforce different-business login guard, and run real-Supabase E2E with `ALLOW_REMOTE_DB=yes`.
