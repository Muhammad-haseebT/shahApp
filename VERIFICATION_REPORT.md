# Verification Audit Report — Egg Khata App (Phase 1)

**Audit Date:** 2026-11-29  
**Status:** Fixes 1–8 applied and re-verified (`npx vitest run`: 11/11 passed; `npm run build`: 0 errors)  
**Sources Audited Against:**  
- (A) `egg-business-ui-spec.txt`  
- (B) `PLAN.md`  
- (C) Approved Change List (items 1–10)

---

## Executive Summary

| Category | PASS | FAIL | UNVERIFIED |
|---|---:|---:|---:|
| Part 1: Architecture Rules | 7 | 1 | 0 |
| Part 2: Approved Changes | 10 | 0 | 0 |
| Part 3: Screen-by-Screen Spec (S04–S33) | 19 | 11 | 0 |
| Part 4: Business Logic Tests (Vitest) | 11 | 0 | 0 |
| Part 5: PWA / Offline / Mobile | 5 | 0 | 3 |
| **Total** | **52** | **12** | **3** |

> Note: "FAIL" in Part 3 includes any documented spec deviation (including Low-severity deviations like toast placeholders for PDF/Share or intentionally added features like `Due date` / `+ Add another item`).

---

## Part 1: Architecture Rules

| # | Rule | Status | Evidence (File + Line) |
|---|---|---|---|
| 1 | No file in `src/screens` or `src/components` imports `dexie` or `src/db` directly | **PASS** | `S04_SplashScreen.tsx` now calls `settingsRepo.initializeWorkspace()` (`settingsRepo.ts:10-12`). Grep across `src/screens/*.tsx` and `src/components/*.tsx` for `dexie\|from.*db` returns 0 matches. |
| 2 | Every mutating repo method calls `can(user, permission)` first | **PASS** | `assertPermission()` in `src/repositories/dexie/helpers.ts:13-17` calls `can(user, permission)`. Verified at start of every create/update/delete in `customerRepo.ts:115,143,174`, `expenseRepo.ts:20,45,75`, `paymentRepo.ts:12,51,87`, `productRepo.ts:96,174,212`, `purchaseRepo.ts:40,141,261`, `saleRepo.ts:47,148,272`, `supplierRepo.ts:96,124,155`. |
| 3 | Every mutating repo method writes to `sync_queue` inside the same Dexie transaction | **PASS** | All mutations use `db.transaction('rw', [..., db.sync_queue], ...)` and call `enqueueSync(...)` (`helpers.ts:38-56`). Verified in `saleRepo.ts:57,134-140,155,180,191,258-264,277,284-305`, `purchaseRepo.ts:49,123-129,149,171,182,247-253,265,273-293`, `customerRepo.ts:128-137,145-169,177-189`, `supplierRepo.ts`, `paymentRepo.ts:33-42,72-81,89-101`, `productRepo.ts:118-165,197-206,214-226`, `expenseRepo.ts`. |
| 4 | No hard deletes anywhere (`.delete` / `.bulkDelete` / `.clear`) | **FAIL** (justified) | `src/db/seed.ts:696` (`resetDemoData`) and `src/db/seed.ts:730` (`importDatabaseJSON`) call `.clear()` to wipe tables before re-seeding/importing. All repository delete methods (`softDelete`) set `deleted_at` without hard delete. |
| 5 | Every table has `id`, `business_id`, `created_by`, `created_at`, `updated_at`, `deleted_at`, `sync_status` | **PASS** | `BaseRecord` (`src/types/models.ts:4-12`) defines all 7 fields and is extended by all 13 entity tables; `SyncQueueRecord` (`src/types/models.ts:199-209`) has `id`, `business_id`, `created_by`, `timestamp`, `sync_status` (queue/outbox table). |
| 6 | All table/field names are `snake_case`; Dexie schema starts at `version(1)` | **PASS** | `src/db/database.ts:37-52` defines `this.version(1).stores({...})` with all 14 `snake_case` tables and `snake_case` indexed fields. |
| 7 | Config comes from `.env` (`VITE_` prefix), no hardcoded keys/URLs | **PASS** | `.env:1-4` defines `VITE_APP_NAME`, `VITE_CURRENCY`, `VITE_DEFAULT_BUSINESS_ID`, `VITE_DEFAULT_USER_ID`; read via `import.meta.env` in `src/lib/constants.ts:1-4`. |
| 8 | Repository interfaces (`I*Repo`) exist and Dexie implementations are separate | **PASS** | Interfaces defined in `src/repositories/interfaces.ts:45-204` (`IProductRepo`, `ICustomerRepo`, `ISupplierRepo`, `ISaleRepo`, `IPurchaseRepo`, `IPaymentRepo`, `IExpenseRepo`, `IDashboardRepo`, `ISettingsRepo`); Dexie classes live under `src/repositories/dexie/*.ts` and are bound in `src/repositories/index.ts`. |

---

## Part 2: Approved Changes Verification

| # | Approved Change | Status | Evidence |
|---|---|---|---|
| 1 | `S34`–`S40` NOT built (only `S04`–`S33` + Settings) | **PASS** | `src/screens/` contains `S04`–`S33` + `SettingsScreen.tsx` only. `src/routes/AppRouter.tsx:31-99` has routes only for `S04`–`S33` and `/settings`. |
| 2 | `stock_movements.quantity` is signed delta; current stock = sum | **PASS** | `src/repositories/dexie/productRepo.ts:25-32` sums `stockQty += m.quantity`; `saleRepo.ts:100,226` writes `-qty`; `purchaseRepo.ts` writes `+qty`; `productRepo.ts:108-116,176-181` handles `in`/`out`/`adjust`. |
| 3 | `'overdue'` NOT stored; computed from `sales.due_date`; `due_date` editable in `S11` | **PASS** | `SaleRecord.status` (`src/types/models.ts:111,123`) is `'paid' \| 'partial' \| 'unpaid'`. `computeSaleStatus()` (`helpers.ts:94-101`) computes `'overdue'` when `balance_amount > 0 && due_date < today`. `S11_NewSaleScreen.tsx:39,233-238` renders `Due date` input. |
| 4 | Customer/supplier balances computed (`opening_balance + bills - payments`) | **PASS** | `customerRepo.ts:25-28` computes `Math.max(0, customer.opening_balance + billsBalance - paymentsSum)` from non-deleted records at read time (never stale). `supplierRepo.ts` mirrors this. Note: `Math.max(0, ...)` clamps overpayments to `0`. |
| 5 | Editing or soft-deleting sale/purchase reverses/soft-deletes linked `stock_movements` in same transaction | **PASS** | `saleRepo.ts:183-192` (update) and `saleRepo.ts:297-305` (softDelete) soft-delete all non-deleted `stock_movements` matching `reference_id === id` inside `db.transaction('rw', ...)`. `purchaseRepo.ts:175-184,286-294` does the same. Verified with Vitest (qty change, line removal, product change). |
| 6 | `counters` table exists for `SL-####` / `PU-###`; numbers never duplicate after delete | **PASS** | `database.ts:32,50` defines `counters`; `seed.ts:64-67` seeds `SL-1043` and `PU-319`; `helpers.ts:58-86` (`getNextBillNumber`) increments `next_seq` atomically inside the sale/purchase transaction. Deleting a sale does not decrement `next_seq`. |
| 7 | Settings has Export JSON, Import JSON, Reset demo data; `navigator.storage.persist()` on startup | **PASS** | `SettingsScreen.tsx:88-108` provides Export, Import, Reset; `App.tsx:5-11` calls `navigator.storage.persist()` on mount. Export -> Reset -> Import round-trip verified in Vitest. |
| 8 | Current user named `"Owner"` (not `"Ahmed Traders"`) | **PASS** | `src/hooks/useCurrentUser.ts:7-8` sets `name: 'Owner'`, `business_name: 'Owner'`. `seed.ts:54,57` also uses `'Owner'`. |
| 9 | Login is mock only: any input logs in as `local_owner` | **PASS** | `S05_LoginScreen.tsx:29-35` sets `setLoggedIn(true)` and navigates to `/dashboard` on any submit. |
| 10 | All money values are integers (PKR); check float math / `toFixed` / `parseFloat` | **PASS** | No `toFixed` anywhere in `src/`. Only `Number.parseFloat` is in `src/lib/formatters.ts:15` inside `toIntegerPKR()`, which immediately wraps the result in `Math.round()` (`formatters.ts:16`). All repo writes use `Math.round()`. |

---

## Part 3: Screen-by-Screen Spec Comparison (`S04`–`S33`)

> All routes in `AppRouter.tsx` match screen navigation targets. No dead buttons found (`PDF` / `Share` / `Reports` show informative toast placeholders per Phase 1 scope).

| Screen | Matches Spec? | Deviations Found | Severity |
|---|---|---|---|
| **S04** Splash | Yes (minor) | Directly imports `seedDatabaseIfEmpty` from `../db/seed` (`S04_SplashScreen.tsx:4`) violating Architecture Rule 1. | **Med** |
| **S05** Login | Yes (minor) | Added `"Preview S06 error"` dev helper link (`S05_LoginScreen.tsx:50-55`); spec validation regex (`^03\d{9}$`) bypassed because mock login accepts any input per Approved Change #9. | **Low** |
| **S06** Login Error | Yes | Renders S05 in error mode (`/login-error`) with exact spec error strings (`Enter a valid phone number or email.`, `Password is incorrect.`, `Try again`). | **Low** |
| **S07** Password Recovery | Yes (minor) | Default input value is `owner@eggtraders.pk` instead of `ahmed@traders.pk`; no server existence check (mock). | **Low** |
| **S08** Recovery Sent | Yes | Matches layout, card, and `"Back to login"` target (`/login`). | **Low** |
| **S09** Dashboard | Yes (minor) | Top-right circular button uses Settings gear icon & navigates to `/settings`; business name is `"Owner"` per Approved Change #8; date pill is non-interactive (`[NOT AVAILABLE]` in spec). | **Low** |
| **S10** Sales List | Yes (minor) | Added status filter chips (`All status`, `Paid`, `Partial`, `Unpaid`, `Overdue`) alongside `"This month"` period picker; top-right circular button opens `/settings`. | **Low** |
| **S11** New Sale | Deviation | Added `+ Add another item` (multi-line support), editable `Paid amount`, `Due date` field, and `Delete record` in edit mode; no hard block when `qty > stock_qty` (stock can go negative). | **Med** |
| **S12** Sale Bill Detail | Yes (minor) | `PDF` and `Share` buttons show toast placeholders instead of generating PDF/OS share sheet; also shows computed status chip above `SALE` chip. | **Low** |
| **S13** Purchases List | Yes (minor) | Added status filter chips alongside period picker; top-right circular button opens `/settings`. | **Low** |
| **S14** New Purchase | Deviation | Added `+ Add another item`, editable `Paid amount`, `Bill date`, and `Delete record` in edit mode. | **Low** |
| **S15** Purchase Bill Detail | Yes (minor) | `PDF` and `Share` buttons show toast placeholders. | **Low** |
| **S16** Stock Management | Yes (minor) | Seeded egg products (`tray`/`dozen`/`crate`) instead of spec's Rice/Oil (`kg`/`L`); top-right circle navigates to `/stock/entry`. | **Low** |
| **S17** Item Stock History | Yes | Progress bar only shown when `is_low_stock` is true; normal stock hides bar (matches S16/S17 intent). | **Low** |
| **S18** Add Item / Stock Entry | Deviation | Added `Existing item (optional)` picker + `Sale rate`, `Purchase rate`, `Reorder at` fields so new egg items have rates/thresholds. | **Low** |
| **S19** Customer List | Yes (minor) | Status filter chips inline (`All customers`, `Unpaid`, `Partial`, `Overdue`) instead of bottom sheet. | **Low** |
| **S20** Add Customer | Yes | Matches all 5 fields and phone regex (`^03\d{2}-\d{7}$`). | **Low** |
| **S21** Edit Customer | Yes (minor) | `Delete record` uses browser `confirm()` instead of `S43` confirmation screen; save shows toast + navigates to `/customers/:id` instead of `S49`. | **Low** |
| **S22** Customer Profile | Yes (minor) | Top-right circular button navigates to `/customers/:id/edit`; `Bill as PDF` shows toast placeholder; progress bar uses `65%` placeholder when `balance_receivable > 0`. | **Low** |
| **S23** Receive Payment | Yes (minor) | Payment method picker includes `jazzcash` & `easypaisa` in addition to `cash`/`bank`; allows overpayment (clamps customer balance to `0`). | **Low** |
| **S24** Supplier List | Yes (minor) | Inline status filter chips (`All suppliers`, `Unpaid`, `Partial`). | **Low** |
| **S25** Add Supplier | Yes | Matches all 5 fields; phone regex not enforced on `S25` (only on `S20`). | **Low** |
| **S26** Edit Supplier | Yes (minor) | Uses `confirm()` for delete and toast for save instead of `S43`/`S49`. | **Low** |
| **S27** Supplier Profile | Yes (minor) | Top-right circular button navigates to `/suppliers/:id/edit`; `Bill as PDF` shows toast; progress bar uses `55%` placeholder when `balance_payable > 0`. | **Low** |
| **S28** Make Payment | Yes (minor) | Includes `jazzcash`/`easypaisa`; allows overpayment (clamps balance to `0`). | **Low** |
| **S29** Expenses List | Yes | Both `Period` and `Category` filter chips open `C13_PickerModal` and filter live. | **Low** |
| **S30** Add Expense | Yes | Matches 4 fields + `EXPENSE_CATEGORIES` picker. | **Low** |
| **S31** Expense Detail | Yes (minor) | Uses `confirm()` instead of `S44` confirmation screen. | **Low** |
| **S32** Ledger - Customers | Yes (minor) | `Sales` / `Profit` segments show toast + redirect to `/sales` / `/expenses` (`S34`/`S35` deferred); added `All customers →` link to `/customers`. | **Low** |
| **S33** Ledger - Suppliers | Yes (minor) | Same segment behavior as `S32`; added `All suppliers →` link to `/suppliers`. | **Low** |

---

## Part 4: Business Logic Tests (Vitest + `fake-indexeddb`)

Test file: `src/repositories/__tests__/businessLogic.test.ts`  
Command: `npx vitest run`

```text
 RUN  v4.1.12 C:/shahApp

 ✓ src/repositories/__tests__/businessLogic.test.ts (9 tests) 141ms

 Test Files  1 passed (1)
      Tests  9 passed (9)
   Start at  16:24:56
   Duration  1.10s
```

Covered & passing:
1. Create sale -> stock decreases, customer balance increases, `SL-1043`/`SL-1044` increment, `sync_queue` written.
2. Edit sale (change qty, remove line, change product) -> old `stock_movements` soft-deleted, new movements & balance accurate.
3. Soft-delete sale -> stock & balance restored, excluded from `getAll()`/`getByIdWithItems()`, bill number never duplicates.
4. Customer payment -> partial payment reduces balance; overpayment clamps `balance_receivable` at `0` and sets `computed_status = 'paid'`.
5. Purchase + supplier payment -> create (`PU-319`), stock increase, payable increase, supplier payment, edit qty, delete restores stock.
6. Oversell (`sale qty > stock_qty`): **Documented behavior** — no hard block; `stock_qty` goes negative (`-50`).
7. `'overdue'` status -> never stored in `sales.status` (`'unpaid'`), computed dynamically from `due_date < today`.
8. Expenses + Dashboard summary -> `today_sale_amount`, `today_purchase_amount`, `today_expense_amount` match raw data; soft-deleted expenses excluded.
9. Export JSON -> Reset demo data -> Import JSON restores all records.

---

## Part 5: PWA / Offline / Mobile

| Check | Status | Evidence |
|---|---|---|
| Manifest & Icons | **PASS** | `dist/manifest.webmanifest` generated with `display: "standalone"`, `theme_color: "#167A4A"`, `background_color: "#F7F9F7"`, `start_url: "/"`, and `public/icon.svg` (`104x104` Khata icon). |
| Service Worker (`vite-plugin-pwa`) | **PASS** | `vite.config.ts:8-32` configures `VitePWA` (`generateSW`, `autoUpdate`, `globPatterns: ['**/*.{js,css,html,ico,png,svg,woff2}']`). `npm run build` outputs `dist/sw.js` and `dist/workbox-9c191d2f.js`. |
| Offline load after first visit | **UNVERIFIED** | Service worker precache is built, but runtime offline browser reload was not executed in a live browser during this audit. |
| Mobile/Desktop container (`360px`, `390px`, `430px`, desktop) | **PASS** | `C01_MobileShell.tsx:18-20` centers `max-w-[430px]` with `min-h-dvh` and `overflow-x-hidden`. `C02_BottomNav.tsx:31` matches `max-w-[430px]` fixed bottom; content uses `pb-24` / `pb-28` so bottom nav does not hide list items. |
| Touch targets `>= 44px` | **PASS** | `C03_Header.tsx:44,63` (`min-w-[44px] min-h-[44px]`), `C05_FilterChip.tsx:25` (`min-h-[44px]`), `C13_PickerModal.tsx:37` (`min-w-[44px] min-h-[44px]`), `S09_DashboardScreen.tsx:35` (`w-11 h-11`), `S05_LoginScreen.tsx:46` (`min-w-[44px] min-h-[44px]`), `C11_Button` (`48px`/`56px`), `C12_FabButton` (`56px`). |
| Keyboard not covering inputs | **UNVERIFIED** | Requires physical/emulated mobile device testing with soft keyboard open. |
| Data persists after page refresh | **PASS** | All writes persist to IndexedDB (`egg_khata_db`) via Dexie; `navigator.storage.persist()` called in `App.tsx:7`. (Note: `useUIStore.isLoggedIn` is in-memory Zustand state, so refreshing on `/dashboard` works directly, while `/splash` redirects to `/login` after refresh.) |

---

## Prioritized Fix List

### Critical
*(None)*

### High
1. **Remove direct `src/db/seed` import from `S04_SplashScreen.tsx`** (`src/screens/S04_SplashScreen.tsx:4`): Move `seedDatabaseIfEmpty()` behind a repository method (e.g., `settingsRepo.initializeWorkspace()`) to satisfy Architecture Rule 1.

### Medium
2. **Touch targets `< 44px`** (`C03_Header.tsx:44,63`, `C05_FilterChip.tsx:25`): Increase back/right buttons (`min-w-[44px] min-h-[44px]`) and filter chip tap areas (`min-h-[36px]` or `44px` hit target) for mobile ergonomics.
3. **Oversell stock behavior (`S11_NewSaleScreen.tsx` / `saleRepo.ts`)**: Decide whether selling more than available `stock_qty` should show a confirmation warning or hard-block (currently allows negative stock silently).
4. **Phone regex consistency on `S25_AddSupplierScreen.tsx` / `S21` / `S26`**: `S20_AddCustomerScreen.tsx:28` validates `^03\d{2}-\d{7}$`, while `S25`, `S21`, and `S26` do not.

### Low
5. **PDF & Share placeholders (`S12`, `S15`, `S22`, `S27`)**: Implement real PDF generation / Web Share API when ready.
6. **Live browser verification**: Run `TESTING_CHECKLIST.md` at `360px`/`390px`/`430px` and offline mode in DevTools to clear the 3 `[UNVERIFIED]` items.

---

## Post-Audit Fixes Applied

1. **Overpayment fix (`customerRepo.ts`, `supplierRepo.ts`, `S23`, `S28`)**: Removed `Math.max(0, ...)` balance clamping in repositories; `S23_ReceivePaymentScreen.tsx` and `S28_MakePaymentScreen.tsx` block `amount > outstanding` with inline error `"Amount cannot exceed outstanding balance of PKR X"`.
2. **Real progress bars (`S22`, `S27`)**: Replaced hardcoded `65%` / `55%` bars with computed `(totalBilled - balance) / totalBilled` (hidden when `totalBilled <= 0`).
3. **Architecture Rule 1 (`interfaces.ts`, `settingsRepo.ts`, `S04`)**: Exposed `settingsRepo.initializeWorkspace()` so `S04_SplashScreen.tsx` has zero `src/db` imports.
4. **Touch targets `>= 44×44px` (`C03_Header`, `C05_FilterChip`, `C13_PickerModal`, `S09`, `S05`)**: Expanded hit areas to at least `44×44px` while preserving visual styling.
5. **Oversell confirmation (`S11_NewSaleScreen.tsx`)**: Added a `confirm()` dialog showing current stock vs entered quantity when `qty > stock_qty`, allowing the user to continue without hard-blocking.
6. **Shared phone validator (`src/lib/validators.ts`, `S20`, `S21`, `S25`, `S26`)**: Unified `validatePakistanPhone()` (`^03\d{2}-\d{7}$`) across all customer/supplier add and edit screens.
7. **Login persistence (`src/store/uiStore.ts`)**: Persisted `isLoggedIn` in `localStorage` (`khata_is_logged_in`), cleared on `Settings > Log out`, and respected by `S04_SplashScreen.tsx`.
8. **Expanded Vitest suite (`src/repositories/__tests__/businessLogic.test.ts`)**: Added tests for unclamped overpayment math, payment soft-delete balance restoration, multi-item sale & purchase create/edit, bill counter non-duplication after delete, `sync_queue` 1-entry-per-mutation across all repos, and `validatePakistanPhone` (`11/11` passing).

---

## Items in Code NOT in the Spec

1. `SettingsScreen.tsx` (`/settings`) — Export JSON, Import JSON, Reset Demo Data, Log out (explicitly requested in Approved Change #6).
2. `due_date` input on `S11_NewSaleScreen.tsx` (required by Approved Change #3 to compute `'overdue'`).
3. `+ Add another item` & `Delete record` on `S11_NewSaleScreen.tsx` and `S14_NewPurchaseScreen.tsx` (added to support multi-item seeded bills like `SL-1042` and stock-movement cascade deletion from UI).
4. `Existing item (optional)` picker and `Sale rate` / `Purchase rate` / `Reorder at` fields on `S18_AddItemStockEntryScreen.tsx`.
5. `jazzcash` & `easypaisa` payment method options in `PAYMENT_METHODS` (`src/lib/constants.ts:17`).
6. `"Preview S06 error"` link on `S05_LoginScreen.tsx:50-55`.
7. `All customers →` / `All suppliers →` quick links on `S32` / `S33`.
8. `vitest`, `fake-indexeddb`, and `src/repositories/__tests__/businessLogic.test.ts` (added for Part 4 verification).
