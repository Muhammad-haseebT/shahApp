# MASTER_PROGRESS.md

## Current Phase: Phase 7 Complete -> Ready for Phase 8

### Phase 7 Status Table
| Item | Status | Evidence |
| --- | --- | --- |
| `standard_rate` on `SaleItemRecord`/`EstimateItemRecord` & `discount_amount` on `SaleRecord`/`EstimateRecord` | DONE | `src/types/models.ts`, `src/repositories/interfaces.ts` |
| `saleRepo` discount validation (`<= subtotal`), net total (`subtotal - discount`), `paid <= netTotal`, integrity check | DONE | `src/repositories/dexie/saleRepo.ts`, `src/repositories/dexie/productRepo.ts` |
| `SUGGESTIONS.md` updated with "Customer standing special rate" | DONE | `SUGGESTIONS.md` |
| Phase 7 discount & integrity tests | DONE | `src/repositories/__tests__/phase7Discount.test.ts` (2/2 passed) |
| `npm run typecheck` | DONE | `tsc --noEmit` exited with code 0 |
| `npx vitest run src` | DONE | `26 passed (26)`, `134 passed (134)` |
| `npm run build` | DONE | `tsc -b && vite build` exited with code 0 |
| `npm run test:e2e -- --workers=1` | DONE | `31 passed (47.9s)` |

### Next Step
- Phase 8: Audit bugs (S38 dynamic months, `monthEndTemplate` zero totalSale, S23/S28 reload profile on Save and add another, S42 password re-auth, `permissions.ts` RLS comment).

### Open Questions
- None.
