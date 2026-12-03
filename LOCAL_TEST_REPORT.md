# LOCAL_TEST_REPORT.md

## Test Suite Summary (Local Mode)
- `npm run typecheck`: PASS (`tsc --noEmit`)
- `npx vitest run src`: PASS (29 files, 143 tests)
- `npm run build`: PASS (`tsc -b && vite build` + PWA `dist/sw.js` 36 entries)
- `npm run test:e2e -- --workers=1`: PASS (33 tests: 31 `[local]` + 1 `[supabase-negative-control]` + 1 `[preview-offline]`)

## Performance Benchmarks (15,000-Bill Fixture)
| Benchmark | Before | After | Target |
| --- | --- | --- | --- |
| Vitest 15k `dashboardRepo.getSummary()` | 2,620.4 ms | **217.6 ms** | < 300 ms |
| Real Chromium 15k dashboard (isolated) | — | **206 ms** | < 300 ms |
| Real Chromium 15k dashboard (4x CPU throttling) | — | **505 ms** | < 1,000 ms |
| Vitest 5k `saleRepo.getAll()` / search | — | **334.0 ms / 0.9 ms** | < 1,000 ms |
