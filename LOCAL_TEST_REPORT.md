# LOCAL_TEST_REPORT.md

## Test Suite Summary (Local Mode)
- `npm run typecheck`: PASS (`tsc --noEmit`)
- `npx vitest run src`: PASS (28 files, 136 tests)
- `npm run build`: PASS (`tsc -b && vite build` + PWA service worker)
- `npm run test:e2e -- --workers=1`: PASS (31 tests: 30 `[local]` + 1 `[supabase-negative-control]`)

## 5,000-Bill Performance Benchmark (`phase10Perf5000.test.ts`)
- `saleRepo.getAll()` (5,000 bills): **334.0 ms** (< 1,000 ms)
- Search filter (5,000 bills): **0.9 ms** (< 1,000 ms)
- `dashboardRepo.getSummary()` (5,000 bills): **939.5 ms** (< 1,000 ms)

## Feature Acceptance Matrix
| Feature | Status | Evidence |
| --- | --- | --- |
| Sales, Purchases, Estimates & Conversion | DONE | `saleRepo.test`, `estimatesAndTemplates.test.tsx`, `e2e/crate-stock-bug.spec.ts` |
| Two products (`Full` and `Gram`) + Crate/Tray units | DONE | `database.ts` (v8), `seed.ts`, `e2e/phase6-navigation.spec.ts` |
| Normalized per-product rate card | DONE | `phase41DailyRate.test.ts`, `step1UnitsAndRateCard.test.ts` |
| Flexible pricing & discounts (`standard_rate`, `discount_amount`) | DONE | `phase7Discount.test.ts` |
| Stock adjustment, payments, expenses, void bills | DONE | `step1cStockAdjustment.test.ts`, `phase43Void.test.ts`, `phase1Diagnose.test.ts` |
| Signature upload, background removal, auto-crop, PDF toggles | DONE | `phase4Signature.test.ts`, `S41_SettingsScreen.tsx` |
| Share & WhatsApp (synchronous, normalized 92 phone, pre-generated PDF) | DONE | `whatsapp.test.ts`, `e2e/phase5-share-whatsapp.spec.ts` |
| Smart back navigation & unit labels (`formatQty`, `formatLineSummary`) | DONE | `phase2UnitLabels.test.ts`, `e2e/phase2-nav-and-labels.spec.ts` |
| Sample PDFs & PNG previews | DONE | `docs/samples/*` (all 7 PDFs + PNGs) |
| Integrity check (`checkStockLedgerIntegrity`) | DONE | `phase1PackSize.test.ts`, `phase7Discount.test.ts` |

## Certification Notes (Honest Gaps)
- Offline service-worker reload was verified via `vite build` PWA precache generation (`dist/sw.js`, 36 entries); a dedicated offline Playwright `page.setOffline(true)` reload test was not added to `e2e/`.
- Remote Supabase sync is intentionally parked in local mode (`VITE_BACKEND_MODE=local`).
