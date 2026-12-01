# SUGGESTIONS — Egg Khata App

> These are features NOT in the current spec (S04–S40). They are logged here for future discussion only. Nothing below is implemented in Phase 1.

---

## UX / Workflow

1. **PDF Bill Generation** — Generate a printable PDF bill for sales and purchases using a library like `jsPDF` or `react-pdf`. Add a "Download PDF" and "Share via WhatsApp" button on S12/S15.

2. **OS Share Sheet** — On mobile, use the Web Share API (`navigator.share`) to send a bill summary as text message or image.

3. **Multi-line Bill Printing** — Support a thermal printer (58mm / 80mm) bill layout via CSS `@media print` or Bluetooth printing for field use.

4. **Quick Add from Dashboard** — A "Quick Sale" shortcut directly on the dashboard that pre-fills today's date and jumps to item entry.

5. **Barcode / QR Scan** — Scan product barcodes to add items to a sale or purchase. Use the browser's `BarcodeDetector` API or a library like `zxing`.

---

## Business Logic

6. **Customer / Supplier Credit Limits** — Add a `credit_limit` field to customers. When a new sale would exceed the limit, show a warning (not a hard block).

7. **Overdue Alerts / Notifications** — On dashboard load, show a banner if any receivable is overdue by more than N days. Later, use the Push API for scheduled reminders.

8. **Stock Alerts on Sale** — Warn before confirming a sale if product stock will drop below `low_stock_threshold`.

9. **Batch / Expiry Tracking** — Add `batch_no` and `expiry_date` to stock_movements for traceability.

10. **Multiple Payment Methods per Bill** — Allow splitting a payment across Cash + Bank in a single transaction.
11. **Apply Advance to Bill** — When creating a sale for a customer with an advance balance, automatically or optionally apply the advance against the bill's paid amount.

---

## Payments & Finance

11. **JazzCash / Easypaisa Integration** — Add payment method options for mobile wallets. Record the transaction reference number.

12. **Bank Account Management** — Track multiple bank accounts; payments debit/credit the correct account.

13. **Profit & Loss Summary** — Dedicated P&L screen: revenue − COGS − expenses = net profit. Break down by time period.

14. **Opening Balance Import** — Bulk CSV import for initial customer/supplier balances when migrating from paper khata.

---

## Technical / Developer

15. **Supabase Sync** — Implement the `src/sync/` placeholder: push `sync_queue` entries to Supabase on reconnect, resolve conflicts by `updated_at`.

16. **Multi-user / Role-based Access** — Activate the `roles` table and `can()` helper. Add a Staff role that cannot see profit figures or change settings.

17. **Delivery Module** — Track delivery status per sale (Pending / Dispatched / Delivered). Add a Delivery tab to the bottom nav.

18. **WhatsApp Statement** — Generate a plain-text account statement for a customer and open it in `wa.me` with pre-filled text.

19. **Data Backup to Google Drive** — Use the Google Drive API to periodically back up the exported JSON to the user's Drive.

20. **Dark Mode** — Add a dark theme toggle using Tailwind's `dark:` variant and a preference stored in IndexedDB.

---

## Code Review Minor Findings & Polish

21. **Modal Focus Trapping (`S43`–`S45`, `SuccessModal`, `C13_PickerModal`)** — Trap `Tab` focus inside open modals and restore focus to the trigger button on close.
22. **List Search Debounce (`S10`, `S13`, `S19`, `S24`, `S29`)** — `S39` debounces search at 300ms; apply the same shared `useDebounce` hook to `C04_SearchInput` if customer/sales lists grow beyond ~500 records.
23. **Skeleton Reuse** — `C17_SkeletonList` is wired on `S10_SalesListScreen`; reuse it across `S13`, `S16`, `S19`, `S24`, `S29`, and `S32` to replace plain `Loading...` text.
24. **Legacy `SettingsScreen.tsx` Removal** — `src/screens/SettingsScreen.tsx` is superseded by `S41_SettingsScreen.tsx` and can be removed once verified no external links reference it.
25. **Consistent Sticky Action Bar** — Extract a shared sticky bottom CTA wrapper for form screens (`S11`, `S14`, `S20`, `S21`, `S23`, `S25`, `S26`, `S28`, `S30`, `S31`) with `pb-[env(safe-area-inset-bottom)]`.
26. **Stock Value Adjustment for True Profit (`S36`, `S38`)** — Currently `Net profit = Sale - Purchase - Expense` is cash/bill-flow based: if you buy 100 trays near month-end and only sell 20, the unsold 80 trays' purchase cost depresses that month's profit. Adding `(Closing Stock Value - Opening Stock Value)` via FIFO or weighted-average cost gives true accrual/COGS profit.

---

*Add new suggestions here with a one-line description. Never implement without spec approval.*
