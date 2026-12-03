# MASTER_PROGRESS.md

## AMENDMENT
- Phase 4 = signature upload with background removal and per-document toggles (Invoice ON, Reports ON, Estimate OFF, Statements OFF, Purchase OFF).
- Phase 5 = Share and WhatsApp must work in production (bill actions Edit, PDF, Share, WhatsApp text; customer Remind via WhatsApp; WhatsApp is NOT removed).

## Current Phase: Phase 1 (Critical Bug: 10 crates deduct only 10 trays) — COMPLETE

### Phase 1 Status Table
| Item | Status | Evidence |
| --- | --- | --- |
| Reproduce 10-crates bug in Playwright + IndexedDB check | DONE (not reproducible; already fixed in repo) | `e2e/crate-stock.spec.ts` (`unit: 'crate'`, `pack_size: 360`, `quantity_base: 3600`, `stock_movements.quantity: -3600`, `/stock` shows `10 crates`); `e2e/crate-stock-bug.spec.ts` (sale, purchase, estimate->sale, edit) |
| Repository `pack_size` & `quantity_base` computation + rejection of unknown/conflicting `pack_size` | DONE | `resolveLineUnitAndPackSize` in `src/repositories/dexie/saleRepo.ts`, `purchaseRepo.ts`, `estimateRepo.ts` |
| Integrity rules (`crate` `pack_size <= tray`, `quantity_base !== quantity * pack_size`) | DONE | `productRepo.checkStockLedgerIntegrity()` (`src/repositories/dexie/productRepo.ts:221`), `src/repositories/__tests__/phase1PackSize.test.ts` (2 tests) |
| `npm run typecheck` | DONE | `tsc --noEmit` exited 0 |
| `npx vitest run src` | DONE | 23 files, 133 tests passed |
| `npm run build` | DONE | `tsc -b && vite build` exited 0 |
| `npm run test:e2e` | DONE | 28 passed (23.9s) |

### Next Step
- Proceed to Phase 2: Smart Back Navigation and Unit Labels.

### Open Questions
- None.
