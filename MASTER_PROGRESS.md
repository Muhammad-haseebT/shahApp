# MASTER_PROGRESS.md

## Current Phase: Phase 1 Complete -> Ready for Phase 2

### Phase 1 Status Table
| Item | Status | Evidence |
| --- | --- | --- |
| Reproduce 10-crate bug in Playwright (390x844) | DONE | `e2e/crate-stock-bug.spec.ts` failed before fix (`Expected: 360, Received: 1` on `sale_items.pack_size`) |
| Root cause identified with evidence | DONE | `src/screens/S11_NewSaleScreen.tsx:376` passed `pack_size: l.unit === 'tray' ? eggsPerTray : 1`, and `saleRepo.ts` trusted `line.pack_size ?? getUnitPackSize(unit)` |
| Fix at source (repositories compute `pack_size`, UI omits it, reject unknown/conflicting) | DONE | `resolveLineUnitAndPackSize` in `src/lib/eggUnits.ts`; used in `saleRepo.ts`, `purchaseRepo.ts`, `estimateRepo.ts`; `pack_size` removed from `S11_NewSaleScreen.tsx` & `S14_NewPurchaseScreen.tsx` |
| Integrity rules (`crate pack_size <= tray`, `quantity_base != quantity * pack_size`) | DONE | `checkStockLedgerIntegrity` in `src/repositories/dexie/productRepo.ts`; tested in `src/repositories/__tests__/phase1PackSize.test.ts` |
| `npm run typecheck` | DONE | `tsc --noEmit` exited with code 0 |
| `npx vitest run src` | DONE | `23 passed (23)`, `133 passed (133)` |
| `npm run build` | DONE | `tsc -b && vite build` exited with code 0 |
| `npm run test:e2e -- --workers=1` | DONE | `28 passed (43.0s)` |

### Next Step
- Phase 2: Smart back navigation (`useSmartBack`) and unit labels (`formatQty`, `formatLineSummary`) across the app.

### Open Questions
- None.
