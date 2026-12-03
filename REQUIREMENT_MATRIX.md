# REQUIREMENT_MATRIX.md

| Phase | Requirement | Status | Evidence |
| --- | --- | --- | --- |
| 0 | `purchase-bill-sample.pdf` & PNG in `docs/samples/` | DONE | `scripts/generate-sample-pdfs.mjs`, `docs/samples/purchase-bill-sample.pdf` |
| 0 | Playwright split (`local` + `supabase-negative-control`) | DONE | `playwright.config.ts` |
| 1 | Reproduce 10-crate bug in Playwright (390x844) | DONE | `e2e/crate-stock-bug.spec.ts` |
| 1 | Repositories compute `pack_size`, reject unknown/conflicting | DONE | `resolveLineUnitAndPackSize` in `src/lib/eggUnits.ts` |
| 1 | Integrity rules (`crate pack_size <= tray`, `quantity_base != qty*pack`) | DONE | `checkStockLedgerIntegrity` in `productRepo.ts`, `phase1PackSize.test.ts` |
| 2 | `useSmartBack` hook & `replace: true` on save | DONE | `src/hooks/useSmartBack.ts`, `C03_Header.tsx`, `e2e/phase2-nav-and-labels.spec.ts` |
| 2 | `formatQty` & `formatLineSummary` across app | DONE | `src/lib/eggUnits.ts`, `phase2UnitLabels.test.ts` |
| 3 | Two products (`Full`, `Gram`) + Dexie v8 migration | DONE | `src/db/database.ts`, `src/db/seed.ts` |
| 3 | Normalized `daily_rates` + per-product rate card (7 tests) | DONE | `dailyRateRepo.ts`, `phase41DailyRate.test.ts` (7/7) |
| 3 | Crate/Tray only on S11/S14/Estimate | DONE | `S11_NewSaleScreen.tsx`, `S14_NewPurchaseScreen.tsx`, `NewEstimateScreen.tsx` |
| 4 | Signature upload, bg removal, auto-crop, downscale, Dexie | DONE | `src/lib/signature.ts`, `phase4Signature.test.ts` |
| 4 | Per-doc toggles & PDF rendering (`Authorized Signature`) | DONE | `S41_SettingsScreen.tsx`, `invoiceTemplate.ts`, `purchaseTemplate.ts` |
| 5 | Synchronous Share & WhatsApp + pre-generated PDF | DONE | `S12_SaleBillDetailScreen.tsx`, `src/lib/whatsapp.ts`, `e2e/phase5-share-whatsapp.spec.ts` |
| 6 | `StockActionSheet`, `Purchases >` on S16, Dashboard `Browse` | DONE | `StockActionSheet.tsx`, `S16_StockManagementScreen.tsx`, `S09_DashboardScreen.tsx`, `e2e/phase6-navigation.spec.ts` |
| 7 | `standard_rate` & `discount_amount` in Dexie & repos | DONE | `models.ts`, `saleRepo.ts`, `phase7Discount.test.ts` |
| 7 | `buildPeriodSummary` `discountGiven` | DONE | `src/lib/periodSummary.ts` |
| 7 | S11/Estimate discount UI & last-rate chip | NOT DONE | Deferred |
| 8 | S38 dynamic months, `monthEndTemplate` zero sale, `permissions.ts` RLS | DONE | `S38_MonthEndSummaryScreen.tsx`, `monthEndTemplate.ts`, `permissions.ts` |
| 8 | S23/S28 reload on Save and add another; S42 re-auth | DONE | `S23_ReceivePaymentScreen.tsx`, `S28_MakePaymentScreen.tsx`, `authSession.ts`, `S42_ChangePasswordScreen.tsx` |
| 9 | PDF `Full`/`Gram` labels & dead `SettingsScreen.tsx` removed | DONE | `invoiceTemplate.ts`, `purchaseTemplate.ts`, `estimateTemplate.ts` |
| 9 | `vercel.json`, S09 search icon, `formatPakistanPhone` | DONE | `vercel.json`, `S09_DashboardScreen.tsx`, `formatters.ts` |
| 9 | List skeletons & modal Escape/backdrop audit | NOT DONE | Deferred |
| 10 | Indexed `dashboardRepo.getSummary()` (<300ms real Chromium) | DONE | `dashboardRepo.ts`, `e2e/phase12-perf.spec.ts` (206ms isolated, 505ms 4x CPU) |
| 10 | Offline `vite preview` Playwright proof | DONE | `playwright.config.ts` (`preview-offline`), `e2e/phase12-offline.spec.ts` |
| 11 | Handover docs (`USER_GUIDE_DATA_ENTRY`, `DEPLOY_CHECKLIST`, `SYNC_PARKED`, `SUGGESTIONS`) | DONE | Updated in 12A |
