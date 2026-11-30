# TESTING CHECKLIST — Egg Khata App (S04–S33)

> Run `npm run dev` and open http://localhost:5173.  
> Every item must be manually verified before marking the app complete for Phase 1.

---

## 1. App Bootstrap

- [ ] Splash screen (S04) appears on first load
- [ ] `navigator.storage.persist()` is requested (check DevTools → Application → Storage)
- [ ] Seed data is inserted automatically on first run (no manual step)
- [ ] Splash auto-advances to `/login` after ~1.5 s
- [ ] After logging in and coming back, splash auto-advances to `/dashboard` (session flag)

---

## 2. Auth Screens (S05–S08)

- [ ] **S05 Login** — any username + any password → navigates to `/dashboard`
- [ ] **S05** — empty fields → submit disabled or inline validation shown
- [ ] **S06 Login Error** — renders S05 with red error banner ("Invalid credentials" message visible)
- [ ] **S07 Password Recovery** — any email → navigates to S08
- [ ] **S08 Recovery Sent** — displays email from previous screen, "Back to Login" works

---

## 3. Dashboard (S09)

- [ ] KPI cards show today's sales revenue, purchases total, receivables, payables
- [ ] "Receivables" card value matches computed customer balances
- [ ] "Payables" card value matches computed supplier balances
- [ ] Quick action buttons navigate: Sales → `/sales`, Purchases → `/purchases`, Stock → `/stock`, Expenses → `/expenses`
- [ ] "Recent Transactions" list shows seeded sales and purchases
- [ ] Bottom nav is visible and correct tab is highlighted ("Home")
- [ ] Greeting text changes with time of day (Good Morning / Afternoon / Evening)

---

## 4. Sales (S10–S12)

### S10 — Sales List
- [ ] All seeded sales appear (SL-1039 to SL-1042)
- [ ] Search by bill number filters results
- [ ] Search by customer name filters results
- [ ] Period filter chips (Today / Week / Month / All) work
- [ ] Status chips (Paid / Partial / Unpaid) render correct colours
- [ ] Overdue status computed and shown when `due_date < today && balance > 0`
- [ ] FAB (+) → `/sales/new`
- [ ] Tapping a row → `/sales/:id`

### S11 — New Sale / Edit Sale
- [ ] Customer picker shows all seeded customers
- [ ] Product picker shows all seeded products with current stock
- [ ] Adding a line item calculates row subtotal
- [ ] Bill total updates as items are added/removed
- [ ] `due_date` field is optional; if set, overdue is computed later
- [ ] Submit creates sale with bill number SL-#### (sequential counter)
- [ ] Stock decreases after sale is saved → verify in S16/S17
- [ ] Edit sale: existing items pre-filled
- [ ] **Edit save** → old `stock_movements` are soft-deleted, new ones created (same transaction)
- [ ] Cannot save with zero items
- [ ] Required field validation (customer required)

### S12 — Sale Bill Detail
- [ ] Correct bill number, date, customer, items table, totals
- [ ] Status chip matches computed status
- [ ] "Edit" button → `/sales/:id/edit`
- [ ] "Delete" soft-deletes sale, its items, and its stock_movements; navigates back to list

#### Stock cascade test (Sale)
- [ ] Record stock before creating a sale (note quantity in S16)
- [ ] Create sale with 5 trays of Product A → stock decreases by 5
- [ ] Edit the sale to 3 trays → stock_movements reversed, new movement of -3 created
- [ ] Delete the sale → stock_movements soft-deleted, stock returns to original

---

## 5. Purchases (S13–S15)

### S13 — Purchases List
- [ ] All seeded purchases appear (PU-316 to PU-318)
- [ ] Search and filter work same as sales
- [ ] FAB → `/purchases/new`

### S14 — New Purchase / Edit Purchase
- [ ] Supplier picker works
- [ ] Product picker works
- [ ] Bill number PU-### increments sequentially
- [ ] Stock **increases** after purchase is saved → verify in S16/S17
- [ ] Edit purchase: same cascade rule as sales (old movements reversed)
- [ ] Delete purchase: stock_movements soft-deleted

### S15 — Purchase Bill Detail
- [ ] Correct bill, supplier, items, totals
- [ ] Edit/Delete work same as S12

#### Stock cascade test (Purchase)
- [ ] Create purchase of 10 trays → stock increases by 10
- [ ] Edit to 7 trays → movement corrected atomically
- [ ] Delete purchase → movement soft-deleted, stock reverts

---

## 6. Stock Management (S16–S18)

### S16 — Stock List
- [ ] All products listed with current stock quantity and unit
- [ ] Stock quantity = `SUM(quantity)` of non-deleted stock_movements
- [ ] Progress bar shows `stock_qty / low_stock_threshold` ratio (capped at 100%)
- [ ] "Low Stock Only" filter chip hides items above threshold
- [ ] Low-stock items show warning tint; normal items show success tint
- [ ] Tapping a product row → `/stock/:id`
- [ ] FAB → `/stock/entry`

### S17 — Item Stock History
- [ ] All movements for the product shown (signed: + for in, − for out)
- [ ] Movement date, reason, reference bill shown per row
- [ ] Tapping a movement with a sale reference → `/sales/:id`
- [ ] Tapping a movement with a purchase reference → `/purchases/:id`
- [ ] Soft-deleted movements do NOT appear

### S18 — Add Item / Stock Entry
- [ ] "New Item" mode: creates product + initial stock_movement
- [ ] "Stock Adjustment" mode: creates stock_movement only (no product)
- [ ] Adjust type: in (+), out (−), adjust (± as entered)
- [ ] After saving, navigate back; S16 reflects updated stock

---

## 7. Customers (S19–S23)

### S19 — Customer List
- [ ] All seeded customers appear (Ahmed Traders, Bilal Store, Sana Mart)
- [ ] Search works
- [ ] Balance shown per customer (computed: `opening_balance + SUM(bills) - SUM(payments)`)
- [ ] FAB → `/customers/new`
- [ ] Tapping row → `/customers/:id`

### S20 — Add Customer
- [ ] Name required (validation)
- [ ] Phone optional
- [ ] Opening balance defaults to 0
- [ ] On save → navigate to customer profile

### S21 — Edit Customer
- [ ] All fields pre-filled
- [ ] Save updates record
- [ ] Delete soft-deletes customer; navigate back to list

### S22 — Customer Profile
- [ ] Identity card: name, phone, city
- [ ] KPI cards: total sales, payments received
- [ ] Outstanding receivable shown prominently
- [ ] "Receive Payment" button → `/customers/:id/receive-payment`
- [ ] Recent transactions (sales) listed
- [ ] Edit button → `/customers/:id/edit`

### S23 — Receive Payment
- [ ] Outstanding balance shown
- [ ] Amount field validates (cannot exceed balance — or warns)
- [ ] Payment method picker (Cash / Bank / Online)
- [ ] On save → payment recorded; customer balance recalculates
- [ ] Navigate back to customer profile after save

#### Balance test
- [ ] Customer opening_balance = 5000, 1 sale of 10,000 unpaid → balance = 15,000
- [ ] Record payment of 7,000 → balance = 8,000
- [ ] Record another payment of 8,000 → balance = 0

---

## 8. Suppliers (S24–S28)

### S24 — Supplier List
- [ ] Seeded suppliers (City Wholesale Poultry, Al-Madina Egg Farms) appear
- [ ] Balance = `opening_balance + SUM(purchases) - SUM(payments)`

### S25 — Add Supplier
- [ ] Same rules as Add Customer

### S26 — Edit Supplier
- [ ] Pre-filled, save/delete work

### S27 — Supplier Profile
- [ ] Outstanding payable shown
- [ ] "Make Payment" → `/suppliers/:id/make-payment`
- [ ] Recent purchases listed

### S28 — Make Payment
- [ ] Same rules as Receive Payment but for supplier (reduces payable)
- [ ] After save → supplier balance updates

---

## 9. Expenses (S29–S31)

### S29 — Expenses List
- [ ] All seeded expenses shown with date, category, amount
- [ ] Period filter works
- [ ] FAB → `/expenses/new`
- [ ] Tapping row → `/expenses/:id`

### S30 — Add Expense
- [ ] Category picker (from EXPENSE_CATEGORIES constant)
- [ ] Amount, date, description fields
- [ ] On save → navigate to list

### S31 — Expense Detail
- [ ] All fields shown
- [ ] Edit and Delete work (soft delete)

---

## 10. Ledger (S32–S33)

### S32 — Ledger Customers
- [ ] All customers listed with outstanding balance
- [ ] Positive balance = receivable (green)
- [ ] Zero balance = all clear
- [ ] Segment tabs: Customers / Suppliers navigate to S32 / S33

### S33 — Ledger Suppliers
- [ ] All suppliers with outstanding payable
- [ ] Segment tabs work (back to S32)

---

## 11. Settings

- [ ] "Export JSON" downloads a `.json` file with all table data
- [ ] "Import JSON" file picker restores data from the file
- [ ] "Reset Demo Data" wipes and re-seeds (same 5 products, 3 customers, etc.)
- [ ] "Log Out" clears session and navigates to `/login`

---

## 12. Navigation & Shell

- [ ] Bottom nav active tab highlights correctly on each major section
- [ ] Back arrow on all sub-screens works
- [ ] Desktop browser: app is centered in a ~430px column (not full-width)
- [ ] Toast messages appear and auto-dismiss (test by saving a form)

---

## 13. Bill Number Counters

- [ ] First sale after reset → SL-1043 (seeds end at SL-1042)
- [ ] Second sale → SL-1044 (sequential)
- [ ] First purchase after reset → PU-319 (seeds end at PU-318)
- [ ] Second purchase → PU-320
- [ ] Counter persists across page refreshes (stored in `counters` table)

---

## 14. Data Integrity Rules

- [ ] Soft delete only — no record physically removed (verify in DevTools → IndexedDB)
- [ ] Every record has `created_at`, `updated_at`, `deleted_at`, `sync_status`, `business_id`, `created_by`
- [ ] `sync_status` = `'pending'` on all client-created records
- [ ] `sync_queue` table accumulates entries for every create/update/delete

---

## 15. PWA & Offline

- [ ] "Install App" prompt appears (Chromium browsers)
- [ ] After install, app launches from home screen
- [ ] Turn off network → reload app → data still visible (cached service worker)
- [ ] Creating a sale offline → record saved to IndexedDB (`sync_status = 'pending'`)

---

## 16. Edge Cases

- [ ] Empty states: open app with no data for each list (customers, sales, stock, expenses)
- [ ] Very long customer name does not break layout
- [ ] Amount = 0 not allowed for payments
- [ ] Deleting a customer who has linked sales → soft delete only (sales remain, customer shown as "Deleted")
- [ ] Stock cannot be visually negative (shows 0 or warning) — no business rule blocks it, but log it
- [ ] Importing malformed JSON → graceful error toast, no data loss

---

*Last updated: Phase 1 complete — S04–S33 + Settings*
