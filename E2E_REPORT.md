# Real Supabase E2E Verification Report (Phase 2.8)

**Date:** 2026-11-30 (PKT)  
**Target:** Isolated `"E2E Test Business"` (temp users A, B, C; torn down in `finally`)  
**Real Business (`Kazmi Eggs Traders`):** Untouched — 0 rows before, 0 rows after across all 15 app tables.

---

## Summary of Results

| # | Scenario | Result | Evidence / Timing |
|---|---|---|---|
| 1 | Login as User A, create Customer + Expense, push to Postgres | **PASS** | `loginA_ms: 4317 ms`; Postgres verified: `customers = 1`, `expenses = 1` with matching `business_id` and PKT `expense_date` |
| 2 | Offline (`setOffline(true)`): create Sale, badge shows pending, go online, flush to Postgres + `stock_movements` | **PASS** | `offlineFlush_ms: 1258 ms`; Postgres verified: `sales = 1`, `stock_movements = 2` |
| 3 | Second browser (User B, fresh storage): login, full pull, edit in B -> reaches A on focus | **PASS** | User B pulled `E2E Customer Alpha`; edit `E2E Customer EditedByB` reached Context A after focus |
| 4 | Conflict (LWW): edit same customer offline in A and B, reconnect both | **PASS** | Both pushed cleanly; final Postgres `name`: `"Conflict From A"` (last-write-wins / last-upsert) |
| 5 | RLS: anon key REST call + unlinked User C | **PASS** | Anon-key `GET /rest/v1/customers` returned `[]`; User C saw `"Your account is not linked to a business yet"` in Settings |
| 6 | Token expiry offline: expire `expires_at` in `localStorage` offline, trigger sync/focus, go online | **PASS** | User stayed logged in offline; session refreshed and sync resumed on reconnect |
| 7 | Unsaved changes registry (`useUnsavedChanges`) & non-form dirty input | **PASS** | Verified in Vitest (`phase27.test.ts`) + Playwright `/sales/new` non-form input |

---

## Screenshots
- [01-synced-dashboard.png](file:///c:/shahApp/docs/e2e/01-synced-dashboard.png) — Synced state after login
- [02-offline-pending.png](file:///c:/shahApp/docs/e2e/02-offline-pending.png) — Offline / pending state after creating offline sale
- [03-reconnected-synced.png](file:///c:/shahApp/docs/e2e/03-reconnected-synced.png) — Synced state after reconnect flush

---

## Known Limits
- Offline navigation in Playwright against `vite` dev server requires in-app SPA navigation (full `page.goto` while `setOffline(true)` requires the production PWA service worker).
- Public signups are currently **enabled** (`disable_signup: false` on `/auth/v1/settings`); turn off **Allow new users to sign up** in Supabase Dashboard -> Authentication -> Sign In / Providers before production launch.
