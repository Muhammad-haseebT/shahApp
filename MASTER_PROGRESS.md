# MASTER_PROGRESS.md

## Current Phase: Phase 2 Complete -> Ready for Phase 3

### Phase 2 Status Table
| Item | Status | Evidence |
| --- | --- | --- |
| `useSmartBack` hook & `C03_Header` integration | DONE | `src/hooks/useSmartBack.ts`, `src/components/C03_Header.tsx` |
| `replace: true` on new sale -> bill detail, search `?q=` persistence | DONE | `src/screens/S11_NewSaleScreen.tsx`, `src/screens/S39_SearchScreen.tsx` |
| `formatQty(qty, unit)` & `formatLineSummary(lines)` helpers + bill detail screens | DONE | `src/lib/eggUnits.ts`, `S12_SaleBillDetailScreen.tsx`, `S15_PurchaseBillDetailScreen.tsx`, `EstimateDetailScreen.tsx`, `src/lib/__tests__/phase2UnitLabels.test.ts` |
| Playwright navigation & unit-label journey (390x844) | DONE | `e2e/phase2-nav-and-labels.spec.ts` (4/4 journeys passed) |
| `npm run typecheck` | DONE | `tsc --noEmit` exited with code 0 |
| `npx vitest run src` | DONE | `24 passed (24)`, `135 passed (135)` |
| `npm run build` | DONE | `tsc -b && vite build` exited with code 0 |
| `npm run test:e2e -- --workers=1` | DONE | `29 passed (40.5s)` |

### Next Step
- Phase 3: Two products (Full and Grams), no `pc` on sale/purchase/estimate, per-product rate card.

### Open Questions
- None.
