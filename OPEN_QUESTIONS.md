# Open Questions, Spec Clarifications & Missing Features

Items marked `[UNCLEAR]` or `[NOT AVAILABLE]` in `egg-business-ui-spec.txt`, along with Phase 1 placeholder decisions and missing spec features (excluding S34–S40 which are currently in progress).

---

## Clarifications & Phase 1 Decisions (S04–S33)

1. **S04 Splash — Session persistence:** Spec marks destination (`S05` vs `S09`) as `[UNCLEAR]`.  
   - *Phase 1 behavior:* Checks Zustand `isLoggedIn`; defaults to `S05` on cold start, `S09` if logged in.
2. **S05/S06 Login — Password min length & lockout:** Spec marks min password length and lockout as `[NOT AVAILABLE]`.  
   - *Phase 1 behavior:* Mock login accepts any input and logs in as `local_owner` (`Owner`). `S06` error view is accessible via `/login-error` for visual testing.
3. **S09 Dashboard — Top-right circular button destination:** Spec marks `[UNCLEAR: likely S41 Settings or S39 Search]`.  
   - *Phase 1 behavior:* Navigates to minimal `/settings` screen (Export/Import JSON, Reset demo data).
4. **S09 Dashboard — Total Payable progress bar ratio:** Spec marks ratio meaning `[UNCLEAR]`.  
   - *Phase 1 behavior:* Computed as `total_payable / (total_receivable + total_payable)`.
5. **S10/S13 Sales & Purchases List — Period chip & top-right button:** Spec marks `[UNCLEAR]` / `[NOT AVAILABLE]`.  
   - *Phase 1 behavior:* Period chip opens a picker (`This week`, `This month`, `All time`), plus status filter chips (`Paid`, `Partial`, `Unpaid`, `Overdue` on Sales). Top-right button opens `/settings`.
6. **S11/S14 New Sale & New Purchase — Multi-line items & editable Paid amount:** Spec shows single item row and `[UNCLEAR]` for editable `Paid amount`.  
   - *Phase 1 behavior:* Starts with 1 item row matching S11/S14 layout, with `+ Add another item` to support multi-item bills (like seeded `SL-1042`) and `Delete record` in edit mode. `Paid amount` and `Due date` (on Sales) are editable.
7. **Egg Business Units vs Spec Demo Data:** Spec demo data shows Rice/Cooking Oil (`kg`/`L`), whereas business context is egg trading.  
   - *Phase 1 behavior:* Seeded realistic egg products (`tray`, `dozen`, `crate`) while keeping `kg`/`L`/`pcs` in the unit enum.
   - *Phase 1 (Egg-Only Mode):* Replaced with single locked "Egg" product. Stock stored in pieces. Display via `formatStock`. Units on bill form are Tray (pack_size eggs) | Piece. `eggs_per_tray` stored in localStorage (default 30) — changing it only affects new bills, not old ones.
8. **PROVISIONAL — Ledger `Sales` and `Profit` Panels (`S32` segments, `S34`/`S35` spec pending):**  
   - *Phase 1 behavior:* `S32_LedgerCustomersScreen` switches `[Customers | Suppliers | Sales | Profit]` in place on `/ledger` (`?tab=...`). The `Sales` panel (Total Sales, Total Received, Outstanding, sales list) and `Profit` panel (Total Sales − Purchases − Expenses breakdown) are **PROVISIONAL** implementations using existing `C08`/`C09`/`C14` components until the `S34`/`S35` spec is provided. No separate routes were created.

---

## Missing Features (Out of Scope / Not Yet Implemented, excluding S34–S40)

1. **PDF Generation (`S12`, `S15`, `S22`, `S27`):** "PDF" / "Bill as PDF" buttons currently show a toast placeholder (`PDF generation will be available in a future update`). No PDF library is installed in Phase 1.
2. **OS Share Sheet (`S12`, `S15`):** "Share" buttons currently show a toast placeholder (`Share will be available in a future update`).
3. **Dedicated Confirmation / Success Screens (`S43`–`S49`):** Spec references `S43` (Delete Customer Confirmation), `S44` (Delete Expense Confirmation), `S46`–`S49` (Success screens). Phase 1 uses browser `confirm()` dialogs for deletes and toast notifications + direct navigation after saves.
4. **Search Screen (`S39`–`S40`) & Full Settings/Change Password (`S41`–`S42`):** Only minimal `/settings` (Export/Import JSON, Reset demo data, Log out) is implemented in Phase 1.
5. **Dashboard Date-Range Picker (`S09`):** Tapping the top-left date pill (`TUE - 24 NOV`) is read-only (`[NOT AVAILABLE]` in spec).
6. **Payment Overpayment / Credit Limit Enforcement (`S23`, `S28`):** Payments are not hard-blocked if they exceed current balance (or customer credit limit), pending business-rule confirmation.
7. **Backend Sync (`src/sync/`):** `sync_queue` outbox records all mutations locally; actual Supabase push/pull sync is deferred to Phase 2.
