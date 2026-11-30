# PROGRESS — Egg Khata App

## Phase 0: ✅ COMPLETE (pre-phase-0 git commit)

## Phase 1: ✅ COMPLETE — Egg-Only Mode applied

**Key changes:**
- `src/lib/eggUnits.ts` — new: `formatStock`, `toBasePieces`, `getEggsPerTray`, `setEggsPerTray`, `EGG_PRODUCT_ID`
- `src/db/database.ts` — `version(2)` upgrade migration; seeds locked `prod_egg` row; backfills `pack_size` / `quantity_base` on existing items
- `src/db/seed.ts` — single locked "Egg" product (`prod_egg`)
- `src/types/models.ts` — added `'piece'` to `EggUnit`; added optional `pack_size`, `quantity_base` to sale/purchase item records
- `src/repositories/interfaces.ts` — `BillLineInput` gains optional `unit` and `pack_size`
- `src/repositories/dexie/saleRepo.ts` — stock movements use `quantity_base` (pieces) for the signed delta
- `src/repositories/dexie/purchaseRepo.ts` — same
- `src/screens/S11_NewSaleScreen.tsx` — unit toggle (Tray | Piece), `EGG_PRODUCT_ID` default, oversell warning in pieces
- `src/screens/S14_NewPurchaseScreen.tsx` — unit toggle (Tray | Piece), same pattern
- `src/screens/S16_StockManagementScreen.tsx` — stock shown as `formatStock(pieces)`
- `src/screens/S17_ItemStockHistoryScreen.tsx` — same
- `src/screens/S18_AddItemStockEntryScreen.tsx` — button label "Save stock"
- `src/lib/__tests__/eggUnits.test.ts` — new: formatStock edge cases, toBasePieces, tray sale = -30 pieces

**Tests:** 15/15 ✅  
**Build:** ✅ (tsc + vite)

---

**Build:** ✅ Passes `tsc -b && vite build` with 0 errors  
**PWA:** ✅ Service worker generated, offline-ready  
**Routes:** ✅ All screens wired in AppRouter  

---

## Screens

| ID | Screen | Route | Status |
|----|--------|-------|--------|
| S04 | Splash Screen | `/splash` | ✅ Done |
| S05 | Login Screen | `/login` | ✅ Done |
| S06 | Login Error Screen | `/login-error` | ✅ Done |
| S07 | Password Recovery | `/forgot-password` | ✅ Done |
| S08 | Recovery Sent | `/recovery-sent` | ✅ Done |
| S09 | Dashboard | `/dashboard` | ✅ Done |
| S10 | Sales List | `/sales` | ✅ Done |
| S11 | New / Edit Sale | `/sales/new`, `/sales/:id/edit` | ✅ Done |
| S12 | Sale Bill Detail | `/sales/:id` | ✅ Done |
| S13 | Purchases List | `/purchases` | ✅ Done |
| S14 | New / Edit Purchase | `/purchases/new`, `/purchases/:id/edit` | ✅ Done |
| S15 | Purchase Bill Detail | `/purchases/:id` | ✅ Done |
| S16 | Stock Management | `/stock` | ✅ Done |
| S17 | Item Stock History | `/stock/:id` | ✅ Done |
| S18 | Add Item / Stock Entry | `/stock/entry` | ✅ Done |
| S19 | Customer List | `/customers` | ✅ Done |
| S20 | Add Customer | `/customers/new` | ✅ Done |
| S21 | Edit Customer | `/customers/:id/edit` | ✅ Done |
| S22 | Customer Profile | `/customers/:id` | ✅ Done |
| S23 | Receive Payment | `/customers/:id/receive-payment` | ✅ Done |
| S24 | Supplier List | `/suppliers` | ✅ Done |
| S25 | Add Supplier | `/suppliers/new` | ✅ Done |
| S26 | Edit Supplier | `/suppliers/:id/edit` | ✅ Done |
| S27 | Supplier Profile | `/suppliers/:id` | ✅ Done |
| S28 | Make Payment | `/suppliers/:id/make-payment` | ✅ Done |
| S29 | Expenses List | `/expenses` | ✅ Done |
| S30 | Add Expense | `/expenses/new` | ✅ Done |
| S31 | Expense Detail | `/expenses/:id` | ✅ Done |
| S32 | Ledger – Customers (unified `[Customers \| Suppliers \| Sales \| Profit]` tabs) | `/ledger` | ✅ Done |
| S33 | Ledger – Suppliers (renders unified Ledger on `suppliers` tab) | `/ledger/suppliers` | ✅ Done |
| S34 | Ledger – Sales panel | `/ledger?tab=sales` | ✅ Done |
| S35 | Ledger – Net Profit panel | `/ledger?tab=profit` | ✅ Done |
| S36 | Reports | `/reports` | ✅ Done |
| S37 | Report Ready | `/reports/ready` | ✅ Done |
| S38 | Month-End Summary | `/reports/month-end` | ✅ Done |
| S39 | Global Search | `/search` | ✅ Done |
| S40 | Search No Results | `/search` (empty state) | ✅ Done |
| S41 | Settings (profile, account, business, data & backup, logout) | `/settings` | ✅ Done |
| S42 | Change Password | `/settings/change-password` | ✅ Done |
| S43 | Delete Customer/Supplier Modal | Modal in S21/S26 | ✅ Done |
| S44 | Delete Expense Modal | Modal in S31 | ✅ Done |
| S45 | Logout Confirmation Modal | Modal in S41 | ✅ Done |
| S46–S49 | Success Modals (Sale, Purchase, Payment, Changes Saved) | Modals in S11/S14/S23/S28/S21/S26/S42 | ✅ Done |
| S50–S52 | Spec not finished | — | ⏳ TODO |

---

## Infrastructure

| Item | Status |
|------|--------|
| Dexie schema (14 tables, versioned) | ✅ |
| Seed data (5 products, 3 customers, 2 suppliers, 4 sales, 3 purchases) | ✅ |
| Repository layer (interface + Dexie impl) | ✅ |
| `useCurrentUser()` hook | ✅ |
| `can()` permissions helper | ✅ |
| `sync_queue` outbox table | ✅ |
| `src/sync/` placeholder with TODO | ✅ |
| Zustand UI store (toast, login state) | ✅ |
| PWA (vite-plugin-pwa, offline cache) | ✅ |
| Tailwind design tokens | ✅ |
| C01–C16 shared components | ✅ |
| AppRouter (all routes wired) | ✅ |

---

## Deliverables

| File | Status |
|------|--------|
| `PLAN.md` | ✅ |
| `PROGRESS.md` | ✅ |
| `OPEN_QUESTIONS.md` | ✅ |
| `TESTING_CHECKLIST.md` | ✅ (S04–S49) |
| `SUGGESTIONS.md` | ✅ |
| `ANDROID_READINESS.md` | ✅ |

---

## Next Steps

1. Run `npm run dev` and manually execute `TESTING_CHECKLIST.md`
2. Provide updated spec for S34–S40 when ready
3. Phase 2: Supabase backend + real auth + multi-user sync
