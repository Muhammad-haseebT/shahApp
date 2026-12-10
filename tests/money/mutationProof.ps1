param([string[]]$Ids = @())

$ErrorActionPreference = 'Continue'

$MoneyTests = @(
  'tests/money/step2bGoldens.test.ts',
  'tests/money/step2bRandom.test.ts',
  'agent-notes/scripts/moneyScenarios.test.ts',
  'agent-notes/scripts/moneyJourney.test.ts'
)

$Mutations = @(
  @{
    Id = 'M1'; Desc = 'party balance reads paid_amount instead of initial_paid'
    File = 'src/repositories/dexie/partyCache.ts'
    Find = 'return money(row.initial_paid ?? row.paid_amount);'
    Replace = 'return money(row.paid_amount);'
    Tests = $MoneyTests
  },
  @{
    Id = 'M2'; Desc = 'supplier balance subtracts payments twice'
    File = 'src/repositories/dexie/supplierRepo.ts'
    Find = 'balance_payable: balancePayable,'
    Replace = 'balance_payable: balancePayable - payments.reduce((s, p) => s + p.amount, 0),'
    Tests = $MoneyTests
  },
  @{
    Id = 'M3'; Desc = 'statementBuilder credits bill paid_amount instead of initial_paid'
    File = 'src/lib/statementBuilder.ts'
    Find = 'credit: Math.round(b.initial_paid ?? b.paid_amount),'
    Replace = 'credit: Math.round(b.paid_amount),'
    Tests = $MoneyTests
  },
  @{
    Id = 'M4'; Desc = 'refreshPartyCache enqueues sync row for derived updates'
    File = 'src/repositories/dexie/partyCache.ts'
    Find = '    await write(row.id, {'
    Replace = '    await db.sync_queue.add({ id: "mut-" + row.id, table_name: "sales", record_id: row.id, operation: "update", payload: {}, timestamp: now, sync_status: "pending", business_id: "b", created_by: "u" }); await write(row.id, {'
    Tests = $MoneyTests
  },
  @{
    Id = 'M5'; Desc = 'FIFO order ignores bill_date (uses created_at date) — caught by G8 & random'
    File = 'src/repositories/dexie/partyCache.ts'
    Find = '    date: row.bill_date,'
    Replace = '    date: row.created_at.slice(0, 10),'
    Tests = @('tests/money/step2bGoldens.test.ts', 'tests/money/step2bRandom.test.ts', 'agent-notes/scripts/moneyScenarios.test.ts', 'agent-notes/scripts/moneyJourney.test.ts')
  },
  @{
    Id = 'M6'; Desc = 'deleted customer payments NOT excluded from balance'
    File = 'src/repositories/dexie/partyCache.ts'
    Find = "    .filter((p) => p.deleted_at === null && p.party_type === 'customer')"
    Replace = "    .filter((p) => p.party_type === 'customer')"
    Tests = $MoneyTests
  },
  @{
    Id = 'M7'; Desc = 'periodSummary uses current balance instead of balancesAsOf'
    File = 'src/lib/periodSummary.ts'
    Find = '    balancesAsOf(range.endDate),'
    Replace = '    Promise.resolve(undefined),'
    Tests = @('src/lib/__tests__/step2aPeriodEnd.test.ts')
  },
  @{
    Id = 'M8'; Desc = 'migration planner sets initial_paid = paid_amount (alloc = 0)'
    File = 'src/lib/money/initialPaidMigration.ts'
    Find = '            const alloc = Math.min(b.paid_amount, pool);'
    Replace = '            const alloc = 0;'
    Tests = @('src/lib/money/__tests__/initialPaidMigration.test.ts', 'src/repositories/__tests__/step1eMigration.test.ts')
  },
  @{
    Id = 'M9'; Desc = 'void sale is not excluded from customer ledger input'
    File = 'src/repositories/dexie/customerRepo.ts'
    Find = "        db.sales`n          .where('customer_id')`n          .equals(id)`n          .filter((s) => s.deleted_at === null)"
    Replace = "        db.sales`n          .where('customer_id')`n          .equals(id)`n          .filter(() => true)"
    Tests = $MoneyTests
  },
  @{
    Id = 'M9b'; Desc = 'void purchase is not excluded from supplier ledger input'
    File = 'src/repositories/dexie/supplierRepo.ts'
    Find = "        db.purchases`n          .where('supplier_id')`n          .equals(id)`n          .filter((p) => p.deleted_at === null)"
    Replace = "        db.purchases`n          .where('supplier_id')`n          .equals(id)`n          .filter(() => true)"
    Tests = $MoneyTests
  },
  @{
    Id = 'M11'; Desc = 'ignore payment_allocation_opening setting (force last)'
    File = 'src/repositories/dexie/partyCache.ts'
    Find = '    const policy = getInvoiceSettings().payment_allocation_opening;'
    Replace = "    const policy = 'last' as const;"
    Tests = $MoneyTests
  },
  @{
    Id = 'M10'; Desc = 'no-op bill edit forces update and enqueues'
    File = 'src/repositories/dexie/saleRepo.ts'
    Find = '    const changed = headerChanged || itemsChanged || initialChanged;'
    Replace = '    const changed = true;'
    Tests = $MoneyTests
  }
)

$IdFilter = @($Ids | ForEach-Object { $_ -split ',' } | Where-Object { $_ })

foreach ($m in $Mutations) {
  if ($IdFilter.Count -gt 0 -and $IdFilter -notcontains $m.Id) { continue }
  $file = $m.File
  git diff --quiet -- $file
  if ($LASTEXITCODE -ne 0) {
    throw "File $file has uncommitted changes before $($m.Id)"
  }

  $raw = [System.IO.File]::ReadAllText((Resolve-Path $file))
  $nl = if ($raw.Contains("`r`n")) { "`r`n" } else { "`n" }
  $findNorm = $m.Find.Replace("`r`n", "`n").Replace("`n", $nl)
  $repNorm = $m.Replace.Replace("`r`n", "`n").Replace("`n", $nl)

  $idx = $raw.IndexOf($findNorm)
  if ($idx -lt 0) {
    Write-Output "MUTATION $($m.Id): ABORT (0 matches in $file)"
    continue
  }
  $idx2 = $raw.IndexOf($findNorm, $idx + $findNorm.Length)
  if ($idx2 -ge 0) {
    Write-Output "MUTATION $($m.Id): ABORT (multiple matches in $file)"
    continue
  }

  Write-Output "=== $($m.Id): $($m.Desc) ==="
  Write-Output "  BEFORE: $($m.Find)"
  Write-Output "  AFTER : $($m.Replace)"

  try {
    $mutated = $raw.Substring(0, $idx) + $repNorm + $raw.Substring($idx + $findNorm.Length)
    [System.IO.File]::WriteAllText((Resolve-Path $file), $mutated, [System.Text.UTF8Encoding]::new($false))

    $out = (& cmd /c "npx vitest run $($m.Tests -join ' ') 2>&1") | Out-String
    $exit = $LASTEXITCODE
    $failLines = ($out -split "`r?`n") | Where-Object { $_ -match 'FAIL\s+|Tests\s+' }
    if ($exit -ne 0) {
      Write-Output "MUTATION $($m.Id): $($m.Desc) -> RED"
      $failLines | ForEach-Object { Write-Output "  $_" }
    } else {
      Write-Output "MUTATION $($m.Id): $($m.Desc) -> GREEN (UNGUARDED)"
    }
  } finally {
    git checkout -- $file
    $st = git status --short -- $file
    if ($st) { throw "Failed to revert $file after $($m.Id): $st" }
  }
}
