# Egg Business PWA (Khata App) — Implementation Plan

> **Scope:** Phase 1 local-first PWA covering screens **S04–S33** (plus minimal Settings) from `egg-business-ui-spec.txt`. `S34–S40` are deferred until the updated spec is provided.  
> **Money:** All monetary values are stored as **integers (PKR)** (`Math.round`).

---

## 1. Tech Stack & Project Setup

- **Framework:** React 18 + TypeScript + Vite
- **Styling:** Tailwind CSS v3 with custom design tokens mapped from `S02 - Design System`
- **Routing:** `react-router-dom` (v6)
- **Database:** `dexie` (IndexedDB) — sole data store in Phase 1, versioned from `version(1)`
- **UI State:** `zustand` (filters, active modals/sheets, toast notifications, mock session state)
- **PWA:** `vite-plugin-pwa` (Web App Manifest, offline service worker, installable on mobile)
- **Icons:** `lucide-react` (clean geometric icons where needed alongside spec's dot/pill indicators)
- **Environment Config:** `.env` with `VITE_` prefix:
  - `VITE_APP_NAME=Khata App`
  - `VITE_CURRENCY=PKR`
  - `VITE_DEFAULT_BUSINESS_ID=local_business`
  - `VITE_DEFAULT_USER_ID=local_owner`
- **Viewport & Layout:** Mobile-first (`360px–430px`). On desktop, the app renders centered in a `max-w-[430px]` phone-width container with subtle shadow on a neutral backdrop.

---

## 2. Design System Tokens (Tailwind Mapping)

Mapped from `S02 - Design System` and `S03 - Components`:

| Token | Hex / Value | Tailwind Key |
|---|---|---|
| Primary green | `#167A4A` | `primary` |
| Deep green | `#105C39` | `deep` |
| Soft green | `#E8F4EC` | `soft` |
| Accent mint | `#BFE5CC` | `mint` |
| App background | `#F7F9F7` | `app-bg` |
| Surface | `#FFFFFF` | `surface` |
| Primary text | `#17231C` | `ink` |
| Secondary text | `#68756D` | `muted` |
| Border | `#E3EAE5` | `border-subtle` |
| Success | `#218653` / bg `#E4F5EA` | `success` / `success-bg` |
| Warning | `#D99120` / bg `#FFF4DF` | `warning` / `warning-bg` |
| Error | `#C94343` / bg `#FDECEC` | `danger` / `danger-bg` |
| Info | `#3478B8` | `info` |
| Font family | `Inter, system-ui, sans-serif` | `font-sans` |
| Radii | `8px`, `12px`, `16px`, `20px`, `24px`, `9999px` | `rounded-sm`..`rounded-full` |

---

## 3. Folder Structure

```text
src/
├── components/          # Reusable UI components (C01..C16) + AppShell + BottomNav
├── db/                  # Dexie database class, version(1) schema, and seed data
├── hooks/               # useCurrentUser(), useAsyncData(), etc.
├── lib/                 # permissions.ts, formatters.ts, uuid.ts, constants.ts
├── repositories/        # Repository interfaces (I*Repo) + Dexie implementations
│   └── dexie/           # Dexie-specific repo implementations (UI never imports Dexie)
├── routes/              # React Router routes for S04..S40
├── screens/             # Screen components S04_SplashScreen .. S40_SearchNoResultsScreen
├── store/               # Zustand UI state store (session, toasts, active filters)
├── sync/                # Placeholder for future Supabase sync engine (TODOs only)
└── types/               # TypeScript interfaces in snake_case matching DB schema
```

---

## 4. Dexie Schema (`version(1)`)

**Common Audit & Sync Fields on EVERY Table:**
- `id: string` (client-generated UUID v4)
- `business_id: string` (default `'local_business'`)
- `created_by: string` (default `'local_owner'`)
- `created_at: string` (ISO-8601 timestamp)
- `updated_at: string` (ISO-8601 timestamp)
- `deleted_at: string | null` (nullable; soft delete only)
- `sync_status: 'pending' | 'synced'` (default `'pending'`)

### Tables

1. **`roles`**
   - Common fields + `name` (`'owner' | 'staff' | 'delivery'`), `permissions` (`string[]`)
   - Indexes: `id, name, business_id, deleted_at`

2. **`users`**
   - Common fields + `name`, `phone_or_email`, `role_id`, `business_name`, `business_type`
   - Indexes: `id, phone_or_email, role_id, business_id, deleted_at`

3. **`products`** (egg products & items)
   - Common fields + `name`, `sku`, `unit` (`'tray' | 'dozen' | 'crate' | 'box' | 'pcs' | 'kg' | 'L'`), `default_sale_rate`, `default_purchase_rate`, `reorder_level`, `note`
   - *Note:* Current stock is **never** stored on `products`; it is computed from `stock_movements`.
   - Indexes: `id, name, unit, business_id, deleted_at`

4. **`stock_movements`** (append-only stock ledger)
   - Common fields + `product_id`, `type` (`'in' | 'out' | 'adjust'`), `quantity` (**signed delta**: `in` = `+`, `out` = `-`, `adjust` = `+/-`), `reason` (`'opening' | 'purchase' | 'sale' | 'correction' | 'damage' | 'reversal'`), `reference_id` (nullable sale/purchase ID), `reference_type` (`'sale' | 'purchase' | 'manual' | null`), `party_name` (denormalized display label), `movement_date`, `note`
   - Current stock = `SUM(quantity)` over non-deleted movements. Editing or soft-deleting a sale/purchase reverses or soft-deletes its linked `stock_movements` in the same transaction.
   - Indexes: `id, product_id, type, reference_id, movement_date, business_id, deleted_at`

5. **`customers`**
   - Common fields + `name`, `phone`, `address`, `opening_balance`, `notes`, `status` (`'active' | 'inactive'`)
   - Indexes: `id, name, phone, business_id, deleted_at`

6. **`suppliers`**
   - Common fields + `name`, `phone`, `address`, `opening_balance`, `notes`, `status` (`'active' | 'inactive'`)
   - Indexes: `id, name, phone, business_id, deleted_at`

7. **`sales`**
   - Common fields + `bill_no` (`SL-####`), `customer_id`, `customer_name`, `bill_date`, `due_date`, `total_amount` (int), `paid_amount` (int), `balance_amount` (int), `status` (`'paid' | 'partial' | 'unpaid'` — `'overdue'` is NEVER stored; computed at read time when `balance_amount > 0 && due_date < today`), `notes`
   - Indexes: `id, bill_no, customer_id, bill_date, due_date, status, business_id, deleted_at`

8. **`sale_items`**
   - Common fields + `sale_id`, `product_id`, `product_name`, `unit`, `quantity`, `rate`, `line_total`
   - Indexes: `id, sale_id, product_id, business_id, deleted_at`

9. **`purchases`**
   - Common fields + `bill_no` (`PU-###`), `supplier_id`, `supplier_name`, `bill_date`, `total_amount`, `paid_amount`, `balance_amount`, `status` (`'paid' | 'partial' | 'unpaid'`), `notes`
   - Indexes: `id, bill_no, supplier_id, bill_date, status, business_id, deleted_at`

10. **`purchase_items`**
    - Common fields + `purchase_id`, `product_id`, `product_name`, `unit`, `quantity`, `rate`, `line_total`
    - Indexes: `id, purchase_id, product_id, business_id, deleted_at`

11. **`payments`** (customer receipts & supplier payouts)
    - Common fields + `party_type` (`'customer' | 'supplier'`), `party_id`, `party_name`, `direction` (`'in' | 'out'`), `amount`, `payment_date`, `method` (`'cash' | 'bank' | 'jazzcash' | 'easypaisa' | 'other'`), `reference_bill_id` (nullable), `note`
    - Indexes: `id, party_type, party_id, payment_date, direction, business_id, deleted_at`

12. **`expenses`**
    - Common fields + `category` (`'Rent' | 'Food' | 'Labour' | 'Transport' | 'Utilities' | 'Packaging' | 'Other'`), `amount`, `expense_date`, `note`
    - Indexes: `id, category, expense_date, business_id, deleted_at`

13. **`counters`** (sequential bill numbers)
    - Common fields + `key` (`'sale' | 'purchase'`), `prefix` (`'SL-' | 'PU-'`), `next_seq` (integer)
    - Indexes: `id, key, business_id, deleted_at`

14. **`sync_queue`** (outbox)
    - `id`, `table_name`, `record_id`, `operation` (`'create' | 'update' | 'delete'`), `payload` (JSON snapshot), `timestamp`, `sync_status` (`'pending' | 'synced'`), `business_id`, `created_by`
    - Indexes: `id, table_name, record_id, sync_status, timestamp`

---

## 5. Repository & Permission Architecture

- `src/lib/permissions.ts`:
  - `can(user, permission): boolean` — returns `true` in Phase 1; called at the start of every `create`, `update`, and `delete` method in every repository.
- `src/hooks/useCurrentUser.ts`:
  - Returns hardcoded local owner (`id: 'local_owner'`, `business_id: 'local_business'`, `role: 'owner'`, `name: 'Owner'`, `business_name: 'Owner'`).
- **Repository Interfaces (`src/repositories/interfaces.ts`):**
  - `IProductRepo` (getAllWithStock, getByIdWithStock, createItemAndOpeningStock, addStockMovement, getMovementsByProduct, softDelete)
  - `ICustomerRepo` (getAllWithBalances, getByIdWithProfile, create, update, softDelete)
  - `ISupplierRepo` (getAllWithBalances, getByIdWithProfile, create, update, softDelete)
  - `ISaleRepo` (getAll, getByIdWithItems, createSaleWithStockOut, updateSale, softDelete)
  - `IPurchaseRepo` (getAll, getByIdWithItems, createPurchaseWithStockIn, updatePurchase, softDelete)
  - `IPaymentRepo` (getByParty, recordCustomerPayment, recordSupplierPayment, softDelete)
  - `IExpenseRepo` (getAll, getById, create, update, softDelete)
  - `IDashboardRepo` (getSummary, getRecentTransactions, getLedgerSummary, getReportsData, globalSearch)
- Every mutating repository method:
  1. Checks `can(user, permission)`
  2. Sets `id`, `created_at`, `updated_at`, `deleted_at: null`, `sync_status: 'pending'`, `business_id`, `created_by`
  3. Performs Dexie transaction
  4. Writes an entry to `sync_queue`

---

## 6. Seed Data (Egg Business Realistic Dataset)

Seeded automatically on first run if `products` is empty:
- **Products (Egg Business):**
  1. `Farm White Eggs (Tray - 30 pcs)` — unit: `tray`, sale: PKR 850, purchase: PKR 780, reorder: 50, stock: 38 trays *(Low Stock)*
  2. `Desi Eggs (Dozen - 12 pcs)` — unit: `dozen`, sale: PKR 480, purchase: PKR 420, reorder: 40, stock: 124 dozen
  3. `Jumbo White Eggs (Crate - 360 pcs)` — unit: `crate`, sale: PKR 9,800, purchase: PKR 9,100, reorder: 15, stock: 9 crates *(Low Stock)*
  4. `Brown Organic Eggs (Tray - 30 pcs)` — unit: `tray`, sale: PKR 1,050, purchase: PKR 950, reorder: 25, stock: 48 trays
  5. `B-Grade / Cracked Eggs (Tray - 30 pcs)` — unit: `tray`, sale: PKR 550, purchase: PKR 480, reorder: 20, stock: 30 trays
- **Customers (3):** `Ahmed Traders`, `Bilal Store`, `Sana Mart` (with realistic balances & statuses: Unpaid, Partial, Overdue)
- **Suppliers (2):** `City Wholesale Poultry`, `Al-Madina Egg Farms`
- **Sales (4+)**, **Purchases (4+)**, **Stock Movements**, **Payments**, and **Expenses (5)** matching the numbers and feel of the spec.

---

## 7. Reusable Components (`src/components/`)

- `C01_MobileShell` — Centered `430px` phone frame on desktop, full-bleed on mobile, top 3px green accent bar (`#167A4A`)
- `C02_BottomNav` — Fixed bottom bar (`Home`, `Sale`, `Stock`, `Ledger`, `Reports`) with mint active pill (`#E8F4EC`)
- `C03_Header` — Back dot/arrow button + `#105C39` title + optional right 40px circular action button
- `C04_SearchInput` — Mint `#E8F4EC` fill, 4px left `#167A4A` accent bar, `Search records...` placeholder
- `C05_FilterChip` — White pill, `#E3EAE5` border, 8px status dot, `12px SemiBold`
- `C06_SectionHeader` — `4x18px` `#167A4A` vertical bar + `16px SemiBold` title
- `C07_StatusChip` — `Paid` (green), `Partial` (amber), `Unpaid` (red), `Overdue` (red), `Low Stock` (amber)
- `C08_KpiCard` — White `radius-16` card, 4px left accent bar, label, bold value, top-right 32px mint icon circle, optional progress bar
- `C09_RecordCard` — White `radius-16` card, 40px tinted left circle + dot, title + subtitle, right bold amount + status chip
- `C10_FormField` — Label (`12px #68756D`), white `h-[52px]` `radius-12` input with optional 4px left green bar and inline `#C94343` error text
- `C11_Button` — Primary (`#167A4A`), Soft (`#E8F4EC`), Danger (`#C94343`), `h-[52px]`/`h-[56px]`, `radius-12`
- `C12_FabButton` — `56x56` `#167A4A` circular `+` button with green shadow above bottom nav
- `C13_PickerModal` — Bottom-sheet / modal picker for selecting Customer, Supplier, Product, or Payment Method / Category
- `C14_SummaryCard` — White `radius-16` bill/ledger summary card with accent bar and key-value rows
- `C15_InfoBanner` — `#E8F4EC` `radius-12` banner with green dot icon and `#167A4A` helper text
- `C16_EmptyState` — Reusable empty state card for lists & search

---

## 8. Routes & Screen List (S01–S40)

- `S01–S03`: Meta/Design System reference (mapped into Tailwind tokens & `src/components/`, not user-facing app routes)
- `S04`: `/splash` (`S04_SplashScreen`) — also default `/` redirect
- `S05`: `/login` (`S05_LoginScreen`)
- `S06`: `/login` error state (`S06_LoginErrorScreen` / integrated state + `/login-error` preview route)
- `S07`: `/forgot-password` (`S07_PasswordRecoveryScreen`)
- `S08`: `/recovery-sent` (`S08_RecoverySentScreen`)
- `S09`: `/dashboard` (`S09_DashboardScreen`) — Tab: **Home**
- `S10`: `/sales` (`S10_SalesListScreen`) — Tab: **Sale**
- `S11`: `/sales/new` & `/sales/:id/edit` (`S11_NewSaleScreen`)
- `S12`: `/sales/:id` (`S12_SaleBillDetailScreen`)
- `S13`: `/purchases` (`S13_PurchasesListScreen`)
- `S14`: `/purchases/new` & `/purchases/:id/edit` (`S14_NewPurchaseScreen`)
- `S15`: `/purchases/:id` (`S15_PurchaseBillDetailScreen`)
- `S16`: `/stock` (`S16_StockManagementScreen`) — Tab: **Stock**
- `S17`: `/stock/:id` (`S17_ItemStockHistoryScreen`)
- `S18`: `/stock/entry` (`S18_AddItemStockEntryScreen`)
- `S19`: `/customers` (`S19_CustomerListScreen`)
- `S20`: `/customers/new` (`S20_AddCustomerScreen`)
- `S21`: `/customers/:id/edit` (`S21_EditCustomerScreen`)
- `S22`: `/customers/:id` (`S22_CustomerProfileScreen`)
- `S23`: `/customers/:id/receive-payment` (`S23_ReceivePaymentScreen`)
- `S24`: `/suppliers` (`S24_SupplierListScreen`)
- `S25`: `/suppliers/new` (`S25_AddSupplierScreen`)
- `S26`: `/suppliers/:id/edit` (`S26_EditSupplierScreen`)
- `S27`: `/suppliers/:id` (`S27_SupplierProfileScreen`)
- `S28`: `/suppliers/:id/make-payment` (`S28_MakePaymentScreen`)
- `S29`: `/expenses` (`S29_ExpensesListScreen`)
- `S30`: `/expenses/new` (`S30_AddExpenseScreen`)
- `S31`: `/expenses/:id` (`S31_ExpenseDetailScreen`)
- `S32`: `/ledger` (`S32_LedgerCustomersScreen`) — Tab: **Ledger**
- `S33`: `/ledger/suppliers` (`S33_LedgerSuppliersScreen`)
- `Settings` (minimal): `/settings` (`SettingsScreen`) — Export JSON, Import JSON, Reset demo data

---

## 9. Build Order in Batches (S04–S33)

1. **Foundation + Batch 1 (S04–S11 + minimal Settings, 8 spec screens):**
   - Initialize Vite + React + TypeScript + Tailwind CSS + `vite-plugin-pwa` + React Router + Dexie + Zustand.
   - Set up `src/types/`, `src/db/`, `src/repositories/`, `src/lib/`, `src/hooks/`, `src/sync/`, `src/components/` (design system & shell). Call `navigator.storage.persist()` on startup.
   - Seed egg-business data.
   - Build screens: `S04` Splash, `S05` Login (mock: any input logs in as `local_owner`), `S06` Login Error, `S07` Password Recovery, `S08` Recovery Sent, `S09` Dashboard, `S10` Sales List, `S11` New Sale, plus minimal `Settings` (Export JSON, Import JSON, Reset demo data).
2. **Batch 2 (S12–S19, 8 screens):**
   - `S12` Sale Bill Detail, `S13` Purchases List, `S14` New Purchase, `S15` Purchase Bill Detail, `S16` Stock Management, `S17` Item Stock History, `S18` Add Item / Stock Entry, `S19` Customer List.
3. **Batch 3 (S20–S27, 8 screens):**
   - `S20` Add Customer, `S21` Edit Customer, `S22` Customer Profile, `S23` Receive Payment, `S24` Supplier List, `S25` Add Supplier, `S26` Edit Supplier, `S27` Supplier Profile.
4. **Batch 4 (S28–S33, 6 screens + Final Verification):**
   - `S28` Make Payment, `S29` Expenses List, `S30` Add Expense, `S31` Expense Detail, `S32` Ledger Customers, `S33` Ledger Suppliers.
   - Complete `OPEN_QUESTIONS.md`, `PROGRESS.md`, `TESTING_CHECKLIST.md` (including stock movement reversal/soft-delete tests), and run production build + typecheck verification.
