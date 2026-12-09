# Tracked Money V2 Tests (`tests/money/`)

- `step2bGoldens.test.ts`: Repository-level hand-literal goldens (G1–G7) covering advances, FIFO allocation, opening-balance policy `'last'` vs `'first'`, void bills, and deleted payments.
- `step2bRandom.test.ts`: Seeded random operation sequences (`mulberry32`) checked after every step against a self-contained arithmetic oracle (`RANDOM_SEQ` env var, default 40 per combo, proof run 300).
- `moneyScenarios.test.ts`: Scenario matrix S1–S10 + S9b + USER acceptance tests (set `MONEY_REPORT_DIR` to write `MONEY_SCENARIOS.md`).
- `moneyJourney.test.ts`: Full multi-step journeys J1–J4 + J3a–J3f (customer, supplier, month-end, idempotence).
- `verifyFrozen.cjs`: SHA-256 integrity verifier for frozen reference files (`src/lib/money/partyLedger*.ts`).
- `mutationProof.ps1`: Automated mutation testing script (M1–M10) verifying that tests catch injected money bugs.

Run all: `npm run verify` | Random 300: `$env:RANDOM_SEQ='300'; npx vitest run tests/money/step2bRandom.test.ts` | Mutations: `powershell -ExecutionPolicy Bypass -File tests/money/mutationProof.ps1`
