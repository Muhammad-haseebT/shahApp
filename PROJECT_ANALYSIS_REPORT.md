# Egg Khata App — Project Analysis Report

> Local-first egg business billing / khata (ledger) PWA.  
> Status: **Phase 1 complete — local-first PWA (screens S04–S49).**  
> Currency: **PKR (integers)**.  
> Build: `tsc --noEmit` ✅ | `npm run build` ✅

---

## 1. Executive Summary

**Egg Khata App** is a mobile-first Progressive Web App (React 18 + TypeScript + Vite + Tailwind CSS) designed for egg distributors / small businesses to manage:

- **Sales & Purchases** (bills with items, payments, balances)
- **Stock** (egg units: tray/piece, movements, low-stock alerts)
- **Customers & Suppliers** (profiles, balances, payments)
- **Expenses** (categorized expense tracking)
- **Ledger & Reports** (customer/supplier ledgers, sales & expense reports, month-end summary)
- **Estimates** (quotes convertible to sales)
- **PDF generation** for sale invoices and purchase bills (incl. share/download)
- **Local-first offline database** (Dexie / IndexedDB) with a `sync_queue` outbox table prepared for future cloud sync

The app is a **single-tenant local app** (one business, mock owner login) with PWA offline capability and a service worker.

---

## 2. Tech Stack

| Layer | Technology | Notes |
|---|---|---|
| Framework | React 18 + TypeScript | Vite dev server / build |
| Styling | Tailwind CSS v3 | Custom design tokens (`primary`, `deep`, `soft`, `ink`, `muted`, `border-subtle`, etc.) |
| Routing | react-router-dom v6 | `BrowserRouter`, all screens in `src/routes/AppRouter.tsx` |
| Database | Dexie (IndexedDB) | 16 tables, versioned migrations v1–v4 |
| UI State | Zustand | `src/store/uiStore.ts` (toast, session, filters) |
| PWA | `vite-plugin-pwa` | Web App Manifest, offline service worker, installable |
| Icons | `lucide-react` | `Icon.tsx` wrapper |
| PDF | `jspdf` + `html2canvas` | Letterhead-layout PDF rendering |
| Forms | Uncontrolled inputs + React state | No form library |
| Auth | Mock | `useCurrentUser()` returns hardcoded `local_owner` |

---

## 3. Database Architecture (Dexie / IndexedDB)

**Database name:** `egg_khaata_db`

All tables share audit & sync fields: `id` (UUID), `business_id`, `created_by`, `created_at`, `updated_at`, `deleted_at` (soft delete), `sync_status` (`pending` | `synced` | `failed`).

### Core tables

| Table | Purpose | Key fields |
|---|---|---|
| `roles` | RBAC role definitions | `name` (owner/staff/delivery), `permissions` |
| `users` | App users | `name`, `phone_or_email`, `role_id`, `business_name` |
| `products` | Items (egg products) | `name`, `sku`, `unit`, `default_sale_rate`, `default_purchase_rate`, `reorder_level` |
| `stock_movements` | Append-only stock ledger | `product_id`, `type` (in/out/adjust), `quantity` (signed delta), `reason` (purchase/sale/correction/damage/reversal), `reference_id`, `movement_date` |
| `customers` | Customer master | `name`, `phone`, `address`, `opening_balance`, `status` |
| `suppliers` | Supplier master | `name`, `phone`, `address`, `opening_balance`, `status` |
| `sales` | Sale bills | `bill_no` (SL-####), `customer_id`, `bill_date`, `due_date`, `total/paid/balance_amount`, `status` |
| `sale_items` | Sale line items | `sale_id`, `product_id`, `quantity`, `rate`, `line_total` |
| `purchases` | Purchase bills | `bill_no` (PU-###), `supplier_id`, `bill_date`, `total/paid/balance_amount`, `status` |
| `purchase_items` | Purchase line items | `purchase_id`, `product_id`, `quantity`, `rate`, `line_total` |
| `payments` | Customer receipts / supplier payouts | `party_type`, `party_id`, `direction` (in/out), `amount`, `method` (cash/bank/jazzcash/easypaisa/other) |
| `expenses` | Expenses | `category` (Rent/Food/Labour/Transport/Utilities/Packaging/Other), `amount`, `expense_date` |
| `counters` | Bill number sequences | `key` (sale/purchase/estimate), `prefix`, `next_seq` |
| `sync_queue` | Outbox for cloud sync | `table_name`, `record_id`, `operation`, `payload`, `sync_status` |
| `sync_meta` | Sync metadata | `key`, `value` |

### Stock logic (important)
- Current stock is **never stored** on `products`. It is computed as `SUM(quantity)` over non-deleted `stock_movements`.
- A purchase creates `type: 'in'` movements; a sale creates `type: 'out'` movements.
- Editing or soft-deleting a bill reverses/soft-deletes its linked stock movements in the **same transaction** (atomic).
- Unit support: `tray` (default 30 pieces), `piece`, `dozen`, `crate`, `box`, `kg`, `L`. `quantity_base` stores pieces for consistent math.

---

## 4. Feature Inventory (Implemented)

### 4.1 Authentication (Mock)
- `/splash`, `/login`, `/login-error`, `/forgot-password`, `/recovery-sent`
- Mock login: any credentials log in as `local_owner` (owner role, all permissions).
- No Supabase Auth yet.

### 4.2 Dashboard (`/dashboard`)
- KPI cards: today's sales, purchases, expenses, receivables, payables.
- Recent transactions list.

### 4.3 Sales (`/sales`, `/sales/new`, `/sales/:id`, `/sales/:id/edit`)
- Sales list with status chips (Paid / Partial / Unpaid / Overdue).
- Create/Edit sale bill: customer picker, item lines (product, unit tray/piece, qty, rate), bill date, paid amount, manual bill number.
- **Paid > total** validation (inline error + repo rejection).
- Oversell warning in pieces.
- PDF invoice generation + share/download.
- Soft delete (reverses stock).

### 4.4 Purchases (`/purchases`, `/purchases/new`, `/purchases/:id`, `/purchases/:id/edit`)
- Purchases list.
- Create/Edit purchase bill: supplier picker, item lines, bill date, paid amount, manual number.
- PDF purchase bill generation + share/download (**newly implemented**).
- Soft delete (reverses stock).
- Fixed "Transaction committed too early" Dexie bug (see section 7).

### 4.5 Estimates (`/estimates`, `/estimates/new`, `/estimates/:id`, `/estimates/:id/edit`)
- Estimates list (standalone module).
- Create estimate: walk-in customer fields, validity days, item lines.
- Convert estimate → sale (atomic, `from_estimate_id`).
- PDF estimate generation + share.

### 4.6 Stock (`/stock`, `/stock/entry`, `/stock/:id`)
- Stock management: product list with computed stock qty, in/out, low-stock flags.
- Item stock history (movement timeline).
- Add stock entry (opening / correction / stock in / stock out).

### 4.7 Customers (`/customers`, `/customers/new`, `/customers/:id`, `/customers/:id/edit`, `/customers/:id/receive-payment`)
- Customer list with balances.
- Add/Edit customer.
- Customer profile: recent bills, payments, balance receivable.
- Receive payment (records `direction: 'in'` payment).

### 4.8 Suppliers (`/suppliers`, `/suppliers/new`, `/suppliers/:id`, `/suppliers/:id/edit`, `/suppliers/:id/make-payment`)
- Supplier list with balances (payable).
- Add/Edit supplier.
- Supplier profile: recent purchases, payments, balance payable.
- Make payment (records `direction: 'out'` payment to supplier).

### 4.9 Expenses (`/expenses`, `/expenses/new`, `/expenses/:id`)
- Expense list categorized (Rent, Food, Labour, Transport, Utilities, Packaging, Other).
- Add/Edit expense.
- Expense detail.

### 4.10 Ledger (`/ledger`, `/ledger/suppliers`)
- Unified ledger with tabs: Customers \| Suppliers \| Sales \| Profit.
- Customer ledger and Supplier ledger panels.

### 4.11 Reports (`/reports`, `/reports/ready`, `/reports/month-end`)
- Reports screen: date-range picker, bar chart (sales vs purchases vs expenses).
- Report ready: downloadable PDF (Sales & Expense Report).
- Month-End Summary: PDF with opening/closing balances, net profit.

### 4.12 Global Search (`/search`)
- Search across sales, purchases, customers, suppliers, products.

### 4.13 Settings (`/settings`, `/settings/change-password`)
- Business profile, account, data & backup (Export JSON / Import JSON / Reset demo data).
- Change password.
- Invoice settings: prefixes, padding, estimate validity days, show previous balance.

### 4.14 PDF Generation
- Sale invoice PDF (`generateSaleInvoicePdf`)
- Purchase bill PDF (`generatePurchaseInvoicePdf`) — **new**
- Estimate PDF (`generateEstimatePdf`)
- Sales & Expense Report PDF (`generateSalesReportPdf`)
- Month-End Summary PDF (`generateMonthEndPdf`)
- Statement PDF (`generateStatementPdf`)
- Shared letterhead layout (logo/header/footer, fallback header from business profile), `shareOrDownloadPdf()` (Web Share API or file download).

### 4.15 Infrastructure
- Repository pattern (interface + Dexie impl), UI never imports Dexie directly.
- Permission helper `can(user, permission)` called at start of every mutating repo method.
- `sync_queue` outbox + `startSyncLifecycle()` (placeholder sync engine).
- PWA offline cache + install prompt.

---

## 5. Screen Directory

| ID | Screen | Route | Status |
|---|---|---|---|
| S04 | Splash | `/splash` | ✅ |
| S05 | Login | `/login` | ✅ (mock) |
| S06 | Login Error | `/login-error` | ✅ |
| S07 | Password Recovery | `/forgot-password` | ✅ |
| S08 | Recovery Sent | `/recovery-sent` | ✅ |
| S09 | Dashboard | `/dashboard` | ✅ |
| S10 | Sales List | `/sales` | ✅ |
| S11 | New / Edit Sale | `/sales/new`, `/sales/:id/edit` | ✅ |
| S12 | Sale Bill Detail | `/sales/:id` | ✅ |
| S13 | Purchases List | `/purchases` | ✅ |
| S14 | New / Edit Purchase | `/purchases/new`, `/purchases/:id/edit` | ✅ |
| S15 | Purchase Bill Detail | `/purchases/:id` | ✅ |
| S16 | Stock Management | `/stock` | ✅ |
| S17 | Item Stock History | `/stock/:id` | ✅ |
| S18 | Add Item / Stock Entry | `/stock/entry` | ✅ |
| S19 | Customer List | `/customers` | ✅ |
| S20 | Add Customer | `/customers/new` | ✅ |
| S21 | Edit Customer | `/customers/:id/edit` | ✅ |
| S22 | Customer Profile | `/customers/:id` | ✅ |
| S23 | Receive Payment | `/customers/:id/receive-payment` | ✅ |
| S24 | Supplier List | `/suppliers` | ✅ |
| S25 | Add Supplier | `/suppliers/new` | ✅ |
| S26 | Edit Supplier | `/suppliers/:id/edit` | ✅ |
| S27 | Supplier Profile | `/suppliers/:id` | ✅ |
| S28 | Make Payment | `/suppliers/:id/make-payment` | ✅ |
| S29 | Expenses List | `/expenses` | ✅ |
| S30 | Add Expense | `/expenses/new` | ✅ |
| S31 | Expense Detail | `/expenses/:id` | ✅ |
| S32 | Ledger – Customers | `/ledger` | ✅ |
| S33 | Ledger – Suppliers | `/ledger/suppliers` | ✅ |
| S36 | Reports | `/reports` | ✅ |
| S37 | Report Ready | `/reports/ready` | ✅ |
| S38 | Month-End Summary | `/reports/month-end` | ✅ |
| S39 | Global Search | `/search` | ✅ |
| S41 | Settings | `/settings` | ✅ |
| S42 | Change Password | `/settings/change-password` | ✅ |
| S43–S45 | Delete/Logout modals | modals | ✅ |
| S46–S49 | Success modals | modals | ✅ |

---

## 6. User Manual

### 6.1 Getting Started
1. Open the app (PWA installable on mobile; runs in browser on desktop).
2. You are logged in automatically as the business owner (mock login).
3. The bottom navigation takes you to: **Home (Dashboard)**, **Sale**, **Stock**, **Ledger**, **Reports**.

### 6.2 Recording a Sale
1. Go to **Sale** → tap **+** (or `/sales/new`).
2. Select a **Customer** (or leave walk-in).
3. Add item lines: choose product (default "Egg"), unit (Tray / Piece), quantity, rate.
4. Set **Bill Date** and **Paid Amount** (cannot exceed total).
5. Optionally enter an **Invoice No.** (auto-generated if empty).
6. Tap **Save Sale**. Stock is reduced automatically; a PDF invoice can be downloaded/shared from the bill detail screen.

### 6.3 Recording a Purchase
1. Go to **Purchases** → tap **+** (or `/purchases/new`).
2. Select a **Supplier**.
3. Add item lines: product, unit, quantity, rate.
4. Set **Bill Date** and **Paid Amount**.
5. Tap **Save Purchase**. Stock is increased automatically; a PDF purchase bill can be downloaded/shared from the bill detail screen.

### 6.4 Managing Stock
- **Stock** screen shows every product with current computed quantity and low-stock warnings.
- **Stock Entry** (`/stock/entry`) lets you record opening stock, corrections, stock-ins, and stock-outs manually.
- **Item Stock History** (`/stock/:id`) shows the movement timeline for a single product.

### 6.5 Customers & Suppliers
- Add parties under **Customers** / **Suppliers**.
- Open a profile to see recent bills and the running balance (receivable / payable).
- Use **Receive Payment** (customer) or **Make Payment** (supplier) to record money movement against a party.

### 6.6 Expenses
- Go to **Expenses** → **Add Expense**. Pick a category, amount, date, and optional note.

### 6.7 Ledger & Reports
- **Ledger** (`/ledger`) shows unified tabs for customer/supplier/sales/profit views.
- **Reports** (`/reports`) lets you pick a date range and view a bar chart; generate a PDF report.
- **Month-End Summary** (`/reports/month-end`) generates a closing summary PDF.

### 6.8 PDF & Sharing
- Open any Sale Bill (`/sales/:id`) or Purchase Bill (`/purchases/:id`) detail screen.
- Tap **PDF** to generate/download the bill PDF.
- Tap **Share** to use the device share sheet (WhatsApp, etc.) when supported; otherwise the PDF downloads.

### 6.9 Settings
- **Business Profile** — name, owner, phones, address, Urdu name.
- **Data & Backup** — Export all data to JSON, import from JSON, or reset demo data.
- **Invoice Settings** — bill prefixes, padding, estimate validity, show previous balance.

---

## 7. Bug Fix Applied (this session)

### Issue
Opening **New Purchase** produced repeated console errors:
```
DexieError2 ... Transaction committed too early.
```
Stack traced through `supplierRepo.ts:56` → `S14_NewPurchaseScreen.tsx:36` (`getAllWithBalances`) and `productRepo.ts` (`getAllWithStock`).

### Root Cause
Both read methods ran multiple table reads via `Promise.all` **without** an explicit Dexie transaction. Dexie assigns each operation an implicit auto-committing transaction; when the microtask queue drained between concurrent reads, an already-committed transaction was reused by the next read → "Transaction committed too early."

### Fix
Wrapped each concurrent read set in a single explicit read transaction (`db.transaction('r', [...])`) so all reads share one open transaction:

- `supplierRepo.getAllWithBalances()` — suppliers + purchases + payments
- `supplierRepo.getByIdWithProfile()` — purchases + payments
- `productRepo.getAllWithStock()` — products + stock_movements

`tsc --noEmit` and `npm run build` both pass with 0 errors.

---

## 8. New Feature Implemented (this session): Purchase Bill PDF

### Files changed
| File | Change |
|---|---|
| `src/pdf/templates/purchaseTemplate.ts` | **New** — `generatePurchaseInvoicePdf()` modeled on the sale invoice template (letterhead, itemized table, totals, paid/balance, supplier "Bill From", signature footer) |
| `src/pdf/templates/index.ts` | Registered `purchase` key in `PDF_TEMPLATES` + export |
| `src/lib/pdfGenerator.ts` | Re-exported `generatePurchaseInvoicePdf` |
| `src/screens/S15_PurchaseBillDetailScreen.tsx` | Replaced "PDF generation coming soon" toast with real PDF/Share buttons using `generatePurchaseInvoicePdf` + `shareOrDownloadPdf` |

### How it works
From the Purchase Bill Detail screen, tapping **PDF** generates a letterhead-styled PDF named `{bill_no}.pdf` containing:
- Bill number, date, supplier (Bill From) with phone/address
- Status badge (Paid / Partial / Unpaid)
- Itemized table (#, Description, Unit, Qty, Rate, Amount) with pagination across pages
- Totals box: Total / Paid / Bill Balance
- Notes, Received-by / Signature lines, "Thank you" footer

Tapping **Share** uses the Web Share API if available, otherwise downloads the file.

---

## 9. UX/UI Review & Improvement Suggestions

### 9.1 What's working well (UX strengths)
- **Mobile-first shell** (`C01_MobileShell`) with 430px phone frame on desktop — feels like a native app.
- **Bottom navigation** with 5 core tabs gives quick context switching.
- **Consistent component library** (C01–C17) — buttons, form fields, status chips, summary cards, empty states all share the same design tokens.
- **Form-field pattern** — labels, green accent bar, inline error text, 52px touch targets.
- **Status chips** (Paid green / Partial amber / Unpaid red / Overdue red) make bill status scannable.
- **Skeleton loading** (`C17_SkeletonList`) on at least one list.
- **Unsaved-changes guard** (`useUnsavedChanges`) on forms.
- **PDF letterhead** with business profile fallback looks professional.

### 9.2 UX issues observed / risks

| Area | Issue | Recommendation |
|---|---|---|
| **Auth** | Mock login only — no real authentication or multi-user isolation. | Implement Supabase Auth; gate routes by session. |
| **PDF on purchase detail** | Was missing entirely; now implemented. | Verify on real mobile devices; test share sheet. |
| **Loading states** | Most lists show plain "Loading..." text instead of skeletons. | Reuse `C17_SkeletonList` on S13, S16, S19, S24, S29, S32. |
| **Debounce** | S39 search debounces at 300ms; other lists (S10, S13, S19, S24, S29) do not. | Apply shared `useDebounce` to `C04_SearchInput` everywhere. |
| **Focus trapping** | Modals (S43–S45, SuccessModal, C13_PickerModal) do not trap Tab focus. | Add focus trap + restore focus to trigger on close. |
| **Safe area** | Form screens use sticky bottom CTAs but no `pb-[env(safe-area-inset-bottom)]`. | Add safe-area padding for notch/home-indicator devices. |
| **Dark mode** | None. | Add Tailwind `dark:` toggle persisted in IndexedDB/localStorage. |
| **Profit accuracy** | Net profit = Sale − Purchase − Expense is cash-flow based; unsold stock depresses month profit. | Add closing-stock-value adjustment (FIFO / weighted-average COGS) for accrual profit. |

### 9.3 UI / Visual suggestions

1. **Extract a shared sticky bottom CTA wrapper** for form screens (S11, S14, S20, S21, S23, S25, S26, S28, S30, S31) so Save/Update buttons are consistently placed and thumb-friendly.
2. **Consistent sticky action bar** on detail screens (S12, S15) — currently S15 had placeholder toasts; now has real PDF/Share. Keep primary action prominent.
3. **Empty states** — `C16_EmptyState` is available; use it on all lists when no records exist instead of blank space.
4. **Skeleton lists** — roll out `C17_SkeletonList` to all list screens to reduce perceived load time.
5. **Toast consistency** — all mutating actions already use `showToast` from `uiStore`; keep messages concise and consistent ("Saved", "Updated", "Deleted").

### 9.4 Functional backlog (from SUGGESTIONS.md — not implemented)

| # | Feature | Priority |
|---|---|---|
| 1 | OS Share Sheet for bill summaries (Web Share API) | Medium |
| 2 | Thermal printer (58mm/80mm) bill layout via `@media print` | Low |
| 3 | Quick Sale shortcut on Dashboard | Medium |
| 4 | Barcode / QR scan to add items | Low |
| 5 | Customer / Supplier credit limits with warnings | Medium |
| 6 | Overdue alerts / Push notifications | Medium |
| 7 | Stock-below-low-stock warning on sale | Medium |
| 8 | Batch / expiry tracking | Low |
| 9 | Multiple payment methods per bill | Low |
| 10 | Apply customer advance to bill | Medium |
| 11 | JazzCash / Easypaisa reference numbers | Low |
| 12 | Multi-bank account management | Low |
| 13 | Dedicated P&L screen | High |
| 14 | CSV opening-balance import | Low |
| 15 | **Supabase Sync** (push sync_queue, conflict resolution by updated_at) | **Critical** |
| 16 | Multi-user / Role-based access (activate `roles` table) | High |
| 17 | Delivery module (Pending / Dispatched / Delivered) | Low |
| 18 | WhatsApp statement (`wa.me` pre-filled) | Low |
| 19 | Google Drive backup | Low |
| 20 | Dark mode | Medium |

---

## 10. Known Limitations & Technical Debt

1. **No real backend / auth** — single local business, mock owner. Data lives only in IndexedDB on one device.
2. **Sync engine is a placeholder** — `src/sync/` exports functions but `syncEngine.ts` is not a full implementation (see `PLAN.md` next steps).
3. **No multi-user / RBAC enforcement** — `roles` and `users` tables exist; `can()` always returns `true` in Phase 1.
4. **Profit is cash-flow based** — not true accrual (see 9.2).
5. **Legacy `SettingsScreen.tsx`** exists alongside `S41_SettingsScreen.tsx`; can be removed after verifying no references.
6. **No tests for screens** — tests exist for `eggUnits`, `phaseBTests`, `estimatesAndTemplates` only.

---

## 11. Recommended Next Steps (Order)

1. **Verify the purchase PDF fix** — run `npm run dev`, open `/purchases/:id`, tap PDF/Share on a real device.
2. **Run `TESTING_CHECKLIST.md`** (S04–S49) manually.
3. **Implement Supabase sync + real auth** (the highest-impact technical item).
4. **Apply UX polish** — skeletons, debounce, focus traps, safe-area padding, shared CTA wrapper.
5. **Add credit-limit warnings and overdue alerts** (quick business-value wins).
6. **Consider dark mode and P&L screen** based on user feedback.

---

*Generated from repository analysis at `C:\shahApp`. Build and typecheck verified passing.*