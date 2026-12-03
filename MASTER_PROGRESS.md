# MASTER_PROGRESS.md

## Current Phase: Phase 0 Complete -> Ready for Phase 1

### Phase 0 Status Table
| Item | Status | Evidence |
| --- | --- | --- |
| Sample PDFs & PNG previews in `docs/samples/` | DONE | `docs/samples/purchase-bill-sample.pdf` (492899 B), `docs/samples/purchase-bill-sample.png` (36286 B), plus all 6 existing sample PDFs/PNGs |
| `playwright.config.ts` split (`local` + `supabase-negative-control`) | DONE | `playwright.config.ts` (`local` on `4180` with `VITE_BACKEND_MODE=local`; `supabase-negative-control` on `4181` with `VITE_BACKEND_MODE=supabase` and dummy keys) |
| `npm run typecheck` | DONE | `tsc --noEmit` exited with code 0 |
| `npx vitest run src` | DONE | `22 passed (22)`, `131 passed (131)` |
| `npm run build` | DONE | `tsc -b && vite build` exited with code 0 |
| `npm run test:e2e` | DONE | `26 passed (25.5s)` (`25` `[local]` + `1` `[supabase-negative-control]`) |

### Next Step
- Phase 1: Reproduce and fix the critical bug where 10 crates deduct only 10 trays of stock.

### Open Questions
- None.
