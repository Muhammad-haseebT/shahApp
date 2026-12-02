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

---

## 17. Phase 3 Screens (S34–S49)

### S34 & S35 — Ledger Sales & Net Profit Panels (`/ledger`)
- [ ] Tapping `Sales` segment in `/ledger` swaps to Sales panel without changing URL path (`/ledger`)
- [ ] Sales panel shows summary card ("Total Sales", "Total Received", "Outstanding") and sale rows with status chips
- [ ] Tapping `Profit` segment swaps to Net Profit panel without changing URL path
- [ ] Net Profit panel shows `Sale - Purchase - Expense` breakdown matching raw records

### S36–S38 — Reports & Month-End Summary (`/reports`, `/reports/ready`, `/reports/month-end`)
- [ ] Bottom nav `Reports` tab opens `/reports` and stays highlighted
- [ ] Period pills (`Month`, `Week`, `Year`, `Customer`) switch report data and bar chart in place
- [ ] KPI cards match filtered sales and expense totals
- [ ] `Download PDF` and `Share` navigate to `/reports/ready` (S37)
- [ ] `View month-end summary` navigates to `/reports/month-end` (S38)
- [ ] S38 month chips (`Sep 2026`, `Oct 2026`, `Nov 2026`) switch 2×2 KPIs and breakdown bars in place

### S39–S40 — Global Search (`/search`)
- [ ] Typing filters Customers, Sales, and Egg stock item live (debounced)
- [ ] Soft-deleted customers/sales never appear in search results
- [ ] Tapping `Clear` clears the query and restores default results
- [ ] Unmatched query shows `S40` "No results found" empty state

### S41–S42 — Settings & Change Password (`/settings`, `/settings/change-password`)
- [ ] S41 displays profile card, Account (`Change password`, `Language`), Business (`Business details`), `Data and backup` (`Export JSON`, `Import JSON`, `Reset demo data`), and red `Log out` button
- [ ] `Export JSON` downloads backup; `Reset demo data` restores seed; `Import JSON` restores exported data
- [ ] S42 validates required fields, minimum password length (6), and `New password === Confirm password`
- [ ] S42 valid submit shows S49 "Changes saved" modal and `Done` returns to `/settings`

### S43–S49 — Confirmation & Success Modals
- [ ] **S43** Delete customer (S21) / supplier (S26) opens confirmation modal instead of browser `confirm()`; `Delete` soft-deletes record
- [ ] **S44** Delete expense (S31) opens confirmation modal; `Delete` soft-deletes expense
- [ ] **S45** `Log out` (S41) opens confirmation modal with green `Log out` button; confirms logout to `/login`
- [ ] **S46** Saving new sale (S11) shows "Sale saved" modal; `Back to sales` navigates to `/sales`
- [ ] **S47** Saving new purchase (S14) shows "Purchase saved" modal; `Back to purchases` navigates to `/purchases`
- [ ] **S48** Recording payment (S23 / S28) shows "Payment recorded" modal; `Back to profile` navigates to customer/supplier profile
- [ ] **S49** Updating customer (S21), supplier (S26), or password (S42) shows "Changes saved" modal and `Done` routes to the profile/settings screen

### Form Validation, Estimates & PDF Visuals (Steps 1–3)
- [ ] **S11 / S14 Paid Validation** — Entering Paid > Total shows `"Paid amount cannot exceed bill total (PKR X)"`, disables Save, and `saleRepo`/`purchaseRepo` reject bypass attempts
- [ ] **S11 Live Stock Banner** — Displays `Available: X trays + Y eggs` and live `After this sale: ...` summed across all lines; edit mode adds back this sale's own movements
- [ ] **S10 / S11 / S39 Estimates** — `Sales | Estimates` switches in place on S10; S11 `Estimate` mode hides Paid/Due Date and supports walk-in fields; `Convert to sale` marks estimate converted in the same transaction; S39 shows Estimates group
- [ ] **PDF Visuals** — Invoice Ref/Date rule sits cleanly below text baseline; footer swoosh has pure white background; Sales Report & Month-End PDFs match in-app `buildPeriodSummary` numbers and render full-width charts & tables

---

## 18. Phase 3 — Backdated Records (manual entry of ~1 year of history)

### Date fields & policy
- [ ] Every entry form has an editable **Date** defaulting to today: S11 sale (Bill date), S14 purchase, New Estimate, S23 customer payment, S28 supplier payment, S30/S31 expense, S18 stock entry
- [ ] Date inputs refuse future dates (native picker caps at today) and show an inline error if forced
- [ ] Dates older than **Max days back** (Settings > Backdated entries, default 1825) are rejected with a clear message
- [ ] `due_date` may be in the future but is never before the bill date; `valid_until` may be in the future but is never before the estimate date
- [ ] Changing **Max days back** in Settings takes effect immediately on all forms

### Backdated banner & Save and add another
- [ ] Any date before today shows an amber banner `Backdated entry: YYYY-MM-DD` on S11, S14, NewEstimate, S23, S28, S30, S18
- [ ] `Save and add another` on those forms saves, toasts, clears amounts/lines, and KEEPS the date (and customer/supplier) so consecutive old entries are fast
- [ ] Edit screens keep the original date until it is deliberately changed

### Stock as of date (S18)
- [ ] Picking a past date shows `Stock on <date>: X` AND `Current stock: Y`
- [ ] A quantity that would drive past-date stock negative shows a warning with the tip `Add an Opening stock entry dated at the start of your history first.` — saving is never blocked
- [ ] Opening stock helper text explains it is stock at the START of history, not today's stock

### Invoice numbers
- [ ] S11 / S14 / New Estimate expose `Invoice no. (leave empty for automatic)`
- [ ] Duplicate manual number is rejected with `Invoice number "X" is already in use` — including when the original bill was voided/deleted
- [ ] Automatic numbering skips a number already taken by a manual entry (manual `INV-0001` present -> next automatic is `INV-0002`)
- [ ] Editing a bill and keeping its own number does not raise a duplicate error

### Correct placement in reports
- [ ] A sale/purchase/expense dated last month appears in last month's report and NOT in this month's
- [ ] Dashboard "Today" cards only count today's dated records
- [ ] Month-end summary opening/closing stock is correct for an old month
- [ ] Customer/supplier statements order rows by (date, created_at) and `opening + debits - credits = closing`
- [ ] Invoice "Previous balance" is the balance as of that bill, not today's balance
- [ ] Global search finds a record by its backdated date and shows that date

### Opening balance helper
- [ ] S20/S21 (customer) and S25/S26 (supplier) show the opening-balance helper text explaining it is the balance BEFORE the earliest entry (often 0 when entering full history)

### Automated tests
- [ ] `npx vitest run src/repositories/__tests__/phase3Backdated.test.ts` passes (27 tests)

---

## 19. Phase 4.1 — Today's rate (daily_rates)

### Dashboard tile
- [ ] Dashboard shows a **Today's rate** tile: `Sale tray / piece` as the value, `Tray / piece • Buy tray / piece` as the subtitle
- [ ] First run shows `Set rate` until a rate is saved
- [ ] Tapping the tile opens the editor with 4 fields (sale tray, sale piece, purchase tray, purchase piece), prefilled with the current values
- [ ] Save writes today's rate, closes the modal, shows `Today's rate saved.` and the tile updates without a page reload
- [ ] Cancelling leaves the stored rate unchanged

### Prefill in entry forms
- [ ] New Sale (S11): line rate is prefilled from **today's sale rate** (tray or piece matching the line's unit)
- [ ] New Purchase (S14): line rate is prefilled from **today's purchase rate**
- [ ] Changing **Bill date** to an older date re-prefills the rates from the latest rate on or before that date (set an older rate first to see it)
- [ ] A date with no rate history before it falls back to the product's default rate
- [ ] Rates stay editable: typing over a prefilled rate is not overwritten by background refreshes or sync
- [ ] Edit mode never overwrites the stored rates of an existing bill
- [ ] Convert-to-sale keeps the estimate's original rates
- [ ] "Save and add another" starts the next line at the current date's rate

### Sync & migration
- [ ] Saving a rate enqueues `daily_rates` in `sync_queue` (`create` first time, `update` after)
- [ ] `daily_rates` appears in `SYNC_TABLE_ORDER` so it pushes and pulls like every other table
- [ ] Migration `003_daily_rates.sql` applied via `scripts/migrate.mjs` (table, 2 indexes, trigger, 3 RLS policies, `UNIQUE (business_id, rate_date)`)
- [ ] Settings > Sync problems stays empty after saving rates online

### Automated tests
- [ ] `npx vitest run src/repositories/__tests__/phase41DailyRate.test.ts` passes (7 tests)

---

## 20. Phase 4.2 — WhatsApp share & remind

### One-tap balance reminder
- [ ] Customer list (S19): cards with a positive balance show a phone button on the right; tapping it opens WhatsApp with the reminder pre-filled in the selected language
- [ ] Customers with a settled/advance balance or no valid phone show **no** remind button
- [ ] Ledger > Customers (S32): same remind button on cards with balance due
- [ ] Customer profile (S22): **Remind on WhatsApp** button appears only while balance is receivable
- [ ] A customer with an invalid/missing phone shows `Add a valid phone number first (0300-1234567).` instead of opening WhatsApp
- [ ] The reminder text contains the customer name, formatted balance and business name (placeholders `{name}` `{amount}` `{business}` substituted)

### Template editor (Settings)
- [ ] Settings > Business > **WhatsApp reminders** opens the editor
- [ ] Roman Urdu / English toggle switches which template is edited
- [ ] Save persists (localStorage `egg_khata_reminder_settings`) and the row subtitle reflects the active language
- [ ] Saving an empty template restores the default text
- [ ] Reminder sent after saving uses the edited text and language

### Document share on WhatsApp
- [ ] Sale detail (S12): **WhatsApp** button opens WhatsApp with an invoice summary (business, invoice no, date, total, paid, balance due) — direct chat with the customer when their phone is stored, otherwise WhatsApp's chat picker
- [ ] Estimate detail: **WhatsApp** button opens WhatsApp with the estimate summary (business, estimate no, date, total)
- [ ] Normal `Share`/`PDF` buttons still behave exactly as before

### Card regression check
- [ ] All record cards (sales, purchases, stock, expenses, estimates, supplier lists) still look and tap the same — the card was restructured to host an optional trailing button
- [ ] No nested buttons anywhere (inspect one customer card in dev tools)

### Automated tests
- [ ] `npx vitest run src/lib/__tests__/whatsapp.test.ts` passes (13 tests)

---

## 21. Phase 4.3 — Void instead of delete

### Voiding a record
- [ ] Edit sale (S11): **Void record** asks for confirmation explaining totals/stock/reports impact, then returns to the sales list with `Sale bill voided.`
- [ ] Edit purchase (S14): same with `Purchase bill voided.`
- [ ] Expense detail (S31): **Void record** opens the S44 modal titled `Void this record?` with a **Void** button; confirms to `Expense voided.`
- [ ] Estimate detail: **Void estimate** button (only while status is open) confirms and returns to the list with `Estimate voided.`
- [ ] Master data (customers, suppliers, products) still uses plain delete — unchanged

### Lists
- [ ] Sales (S10), Purchases (S13), Expenses (S29), Estimates: voided rows are hidden by default; no void rows appear when a status/category filter is active
- [ ] With the "all" filter active, voided rows appear with a grey **Void** chip and neutral tint
- [ ] Header count and money totals exclude voided rows but show a `(+N void)` suffix when any are visible
- [ ] Voided rows never change dashboard/reports/balance numbers (stock and balances are reversed at void time by the existing soft-delete logic)

### Detail screens (read-only when voided)
- [ ] Sale detail (S12): void banner shown, **Void** chip shown, Edit/PDF/Share/WhatsApp buttons hidden; items table still renders
- [ ] Purchase detail (S15): void banner + Void chip, Edit/PDF/Share hidden
- [ ] Estimate detail: void banner, `void` status pill, Convert/Edit/PDF/Share/WhatsApp/Void buttons hidden
- [ ] Expense detail (S31): read-only card (category, amount, date, note) instead of the edit form, no save/void buttons
- [ ] Known limitation (accepted): opening `/sales/:id/edit` for a voided sale shows a blank form; void cannot be undone (no restore)

### Automated tests
- [ ] `npx vitest run src/repositories/__tests__/phase43Void.test.ts` passes (5 tests)
- [ ] `npx vitest run` full suite passes (109 tests, 17 files)

---

*Last updated: Phase 4.3 — Void instead of delete*
