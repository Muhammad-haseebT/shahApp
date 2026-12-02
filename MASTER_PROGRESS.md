# MASTER_PROGRESS.md

## Current Phase: Phase 0 (Fix the Old Gate) — COMPLETE

### Phase 0 Status Table
| Item | Status | Evidence |
| --- | --- | --- |
| `purchase-bill-sample.pdf` & PNG in `docs/samples/` | DONE | `node scripts/generate-sample-pdfs.mjs` (`firstPurchase count: 1`, `pdfBtn count: 1`, generated `docs/samples/purchase-bill-sample.pdf` and `docs/samples/purchase-bill-sample.png`) |
| `npm run test:e2e` with `local` and `supabase-negative-control` projects | DONE | `playwright.config.ts` (ports 4180 `local`, 4181 `supabase-negative-control`); `npm run test:e2e` passed 26/26 |
| `npm run typecheck` | DONE | `tsc --noEmit` exited 0 |
| `npx vitest run src` | DONE | 22 files, 131 tests passed |
| `npm run build` | DONE | `tsc -b && vite build` exited 0 |

### Next Step
- Proceed to Phase 1: Critical Bug — 10 crates deduct only 10 trays of stock.

### Open Questions
- None.
