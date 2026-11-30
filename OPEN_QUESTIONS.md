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
8. **S38 Month-End Summary — Breakdown number formatting:** Spec design shows `PKR 286400` without comma grouping; app uses standard `formatPKR` (comma-grouped, e.g., `PKR 286,400`) for consistency across screens.
9. **S49 Changes Saved — "Done" button target:** Spec marks destination as `[UNCLEAR]`.  
   - *Phase 3 behavior:* Returns to customer profile (`/customers/:id`) from S21, supplier profile (`/suppliers/:id`) from S26, and `/settings` from S42.
10. **S36 Reports — Header-right circular button:** Spec marks `[UNCLEAR]`. Left as non-functional.
11. **S39 Search — "Clear" link behavior:** Clears search query and restores default populated results.
12. **S42 Change Password — Current password check:** Spec notes `"current must match login"`; mock/local only in Phase 3 (no backend auth).
13. **List Screen Search Fields (Owner-Approved):** Added debounced `C04_SearchInput` to `S10`, `S13`, `S16`/`S17` (movements), `S19`, `S24`, `S29`, and `S32` Ledger panels (`Customers`, `Suppliers`, `Sales`), combined with existing chip filters.
14. **Empty States & S50–S52:** Built simple `C16_EmptyState` empty states on all list screens and movement history; S50–S52 spec is not ready.

---

## Missing Features (Out of Scope / Not Yet Implemented)

1. **PDF Generation (`S12`, `S15`, `S22`, `S27`, `S36`, `S37`):** "PDF" / "Download PDF" / "Share" buttons show `S37_ReportReadyScreen` ("No file is created in this prototype") or a toast placeholder. No PDF library is installed.
2. **OS Share Sheet (`S12`, `S15`, `S36`):** Share actions are stubbed / route to S37.
3. **Dashboard Date-Range Picker (`S09`):** Tapping the top-left date pill (`TUE - 24 NOV`) is read-only (`[NOT AVAILABLE]` in spec).
4. **Payment Overpayment / Credit Limit Enforcement (`S23`, `S28`):** Payments are not hard-blocked if they exceed current balance (or customer credit limit), pending business-rule confirmation.
5. **Backend Sync (`src/sync/`):** `sync_queue` outbox records all mutations locally; actual Supabase push/pull sync is deferred.
6. **S50–S52:** Spec not finished (`BATCH COVERAGE: S01..S49 = 49/52`). Deferred until spec is completed.
7. **Advance / Overpayment Handling (S11, S14, S23, S28):** Current rule — paid amount is capped at bill total, so overpayments and advance deposits are not supported. Business decision needed: should a customer be able to pay more than the bill total to build a credit balance? If yes, the validation rule in `saleRepo` / `purchaseRepo` and the UI inline error must be relaxed, and balance math must handle negative `balance_amount`. Deferred until business confirms.
