/**
 * STEP 1a — party money cache (MONEY_FIX V2).
 *
 * Contract (agent-notes/MONEY_DESIGN.md §4 + ADDENDUM §4/§8):
 *
 *  - Party-level money comes ONLY from the frozen reference functions
 *    (src/lib/money/partyLedger.ts / partyLedgerPolicy.ts). Stored
 *    paid_amount / balance_amount / status are a derived DISPLAY cache.
 *  - `refreshPartyCache` runs INSIDE the caller's Dexie transaction, reads the
 *    party's non-deleted bills + payments + opening balance, allocates FIFO by
 *    (bill_date, created_at, id) under the `payment_allocation_opening` policy,
 *    and writes back ONLY the rows whose cached values actually changed.
 *  - Derived cache writes NEVER call enqueueSync (addendum §5/§8).
 *  - Void (soft-deleted) bills are excluded from the ledger inputs AND are
 *    never write targets → their stored paid/balance/status stay frozen
 *    (addendum §6).
 *  - THROW SAFETY (addendum §4): every ledger computation runs per party inside
 *    a guard. One invalid row must never blank the dashboard/lists: that party
 *    keeps its previous cache (no partial write), the failure is recorded in a
 *    moneyGuard diagnostic, and every other party still computes.
 *
 * This module must never import a repository (no cycles): it depends only on
 * db, the frozen references, and the in-memory invoice settings cache
 * (getInvoiceSettings reads appSettingsCache only — no db read — so it is safe
 * to call inside a Dexie transaction).
 */
import { db } from '../../db/database';
import { addDaysISODate } from '../../lib/formatters';
import { getInvoiceSettings } from '../../lib/invoiceSettings';
import { balanceBefore, type LedgerBill, type LedgerPayment, type PartyLedger } from '../../lib/money/partyLedger';
import { computePartyLedgerWithPolicy } from '../../lib/money/partyLedgerPolicy';
import type { PaymentRecord, PurchaseRecord, SaleRecord } from '../../types/models';

export type PartyKind = 'customer' | 'supplier';

// ---------------------------------------------------------------------------
// Money guard diagnostics (addendum §4 point 3)
// ---------------------------------------------------------------------------

export interface MoneyGuardEvent {
  kind: PartyKind;
  partyId: string;
  where: string;
  error: string;
  at: string;
}

const guardEvents: MoneyGuardEvent[] = [];

/** Every ledger failure swallowed by the guard since the last reset. */
export function moneyGuardEvents(): MoneyGuardEvent[] {
  return [...guardEvents];
}

/** Number of ledger failures swallowed by the guard (one bad row → one skip). */
export function moneyGuardSkipped(): number {
  return guardEvents.length;
}

export function resetMoneyGuard(): void {
  guardEvents.length = 0;
}

function noteGuard(kind: PartyKind, partyId: string, where: string, err: unknown): void {
  guardEvents.push({
    kind,
    partyId,
    where,
    error: err instanceof Error ? err.message : String(err),
    at: new Date().toISOString(),
  });
}

// ---------------------------------------------------------------------------
// Row → ledger mapping (sanitised: non-finite / non-number → NaN → reference
// throws → the guard skips the party instead of writing garbage)
// ---------------------------------------------------------------------------

function money(value: unknown): number {
  if (typeof value !== 'number' || !Number.isFinite(value)) return Number.NaN;
  return Math.round(value);
}

/** `initial_paid` (STEP 1a) with a legacy fallback to the derived cache. */
export function initialPaidOf(row: { initial_paid?: number; paid_amount: number }): number {
  return money(row.initial_paid ?? row.paid_amount);
}

export function toLedgerBill(
  row: SaleRecord | PurchaseRecord
): LedgerBill {
  return {
    id: row.id,
    date: row.bill_date,
    createdAt: row.created_at,
    total: money(row.total_amount),
    initialPaid: initialPaidOf(row),
  };
}

export function toLedgerPayment(row: PaymentRecord): LedgerPayment {
  return {
    id: row.id,
    date: row.payment_date,
    createdAt: row.created_at,
    amount: money(row.amount),
  };
}

// ---------------------------------------------------------------------------
// Guarded reference computation
// ---------------------------------------------------------------------------

export type SafeLedger =
  | { ok: true; ledger: PartyLedger }
  | { ok: false; error: string };

/**
 * computePartyLedgerWithPolicy(opening, bills, payments, policy) with the
 * policy from the `payment_allocation_opening` setting. Throws are captured —
 * the caller must keep the party's previous cache and continue.
 */
export function computeLedgerSafe(
  kind: PartyKind,
  partyId: string,
  where: string,
  opening: number,
  bills: LedgerBill[],
  payments: LedgerPayment[]
): SafeLedger {
  try {
    const policy = getInvoiceSettings().payment_allocation_opening;
    const ledger = computePartyLedgerWithPolicy(money(opening), bills, payments, policy);
    return { ok: true, ledger };
  } catch (err) {
    noteGuard(kind, partyId, where, err);
    return { ok: false, error: err instanceof Error ? err.message : String(err) };
  }
}

/**
 * Non-throwing arithmetic fallback used ONLY when the reference refuses a
 * party's rows (addendum §4): the same formula (opening + Σtotal − Σinitial −
 * Σpayments) with every invalid term dropped, so a read path can never
 * propagate a ledger throw to the UI.
 */
export function safeArithmeticBalance(
  opening: unknown,
  bills: Array<{ total_amount: unknown; initial_paid?: unknown; paid_amount: unknown }>,
  payments: Array<{ amount: unknown }>
): number {
  const term = (v: unknown): number => {
    const n = money(v);
    return Number.isFinite(n) ? n : 0;
  };
  let balance = term(opening);
  for (const b of bills) {
    balance += term(b.total_amount);
    balance -= term(b.initial_paid ?? b.paid_amount);
  }
  for (const p of payments) {
    balance -= term(p.amount);
  }
  return balance;
}

/**
 * Balance just BEFORE a given bill (invoice previous balance) — the frozen
 * `balanceBefore` reference. Guarded: on a bad row it falls back to the
 * non-throwing arithmetic above.
 */
export function balanceBeforeSafe(
  kind: PartyKind,
  partyId: string,
  opening: number,
  bills: Array<SaleRecord | PurchaseRecord>,
  payments: PaymentRecord[],
  cutoff: { date: string; createdAt: string }
): number {
  const before = (x: { date: string; createdAt: string }) =>
    x.date < cutoff.date || (x.date === cutoff.date && x.createdAt < cutoff.createdAt);
  const priorBills = bills.filter((b) => before({ date: b.bill_date, createdAt: b.created_at }));
  const priorPayments = payments.filter((p) => before({ date: p.payment_date, createdAt: p.created_at }));
  const safe = computeLedgerSafe(
    kind,
    partyId,
    'balanceBefore',
    opening,
    priorBills.map(toLedgerBill),
    priorPayments.map(toLedgerPayment)
  );
  if (!safe.ok) {
    // Bad row: non-throwing arithmetic over the same prior rows (guard keeps reads alive).
    return safeArithmeticBalance(opening, priorBills, priorPayments);
  }
  return balanceBefore(
    money(opening),
    priorBills.map(toLedgerBill),
    priorPayments.map(toLedgerPayment),
    cutoff
  );
}

// ---------------------------------------------------------------------------
// refreshPartyCache — must be called inside the mutation's Dexie transaction
// ---------------------------------------------------------------------------

async function refreshRows(
  rows: Array<SaleRecord | PurchaseRecord>,
  ledger: PartyLedger,
  write: (id: string, patch: Record<string, unknown>) => Promise<number>
): Promise<void> {
  const allocById = new Map(ledger.bills.map((b) => [b.id, b]));
  const now = new Date().toISOString();
  for (const row of rows) {
    // Void/soft-deleted rows never reach here (filtered by the caller) — their
    // cache stays frozen at the last pre-void values (addendum §6).
    const alloc = allocById.get(row.id);
    if (!alloc) continue;
    if (
      row.paid_amount === alloc.paid &&
      row.balance_amount === alloc.balance &&
      row.status === alloc.status
    ) {
      continue; // §8: only changed rows are written — zero puts when current
    }
    await write(row.id, {
      paid_amount: alloc.paid,
      balance_amount: alloc.balance,
      status: alloc.status,
      updated_at: now,
      // NOTE: no sync_status flip and no enqueueSync — derived writes are
      // local display state only (MONEY_DESIGN.md §4).
    });
  }
}

/**
 * Recompute one customer's per-bill paid/balance/status cache from the frozen
 * reference. Reads only non-deleted bills + non-deleted customer payments.
 * Never enqueues sync. Never writes when nothing changed. Ledger failures are
 * swallowed by the guard (previous cache kept).
 */
export async function refreshCustomerPartyCache(customerId: string): Promise<void> {
  const customer = await db.customers.get(customerId);
  if (!customer || customer.deleted_at !== null) return;

  const sales = (
    await db.sales
      .where('customer_id')
      .equals(customerId)
      .toArray()
  ).filter((s) => s.deleted_at === null);
  const payments = (
    await db.payments
      .where('party_id')
      .equals(customerId)
      .toArray()
  ).filter((p) => p.deleted_at === null && p.party_type === 'customer');

  const safe = computeLedgerSafe(
    'customer',
    customerId,
    'refresh',
    customer.opening_balance,
    sales.map(toLedgerBill),
    payments.map(toLedgerPayment)
  );
  if (!safe.ok) return; // bad row: keep the previous cache, count the skip

  await refreshRows(sales, safe.ledger, async (id, patch) =>
    db.sales.update(id, patch)
  );
}

/** Supplier twin of refreshCustomerPartyCache (purchases + supplier payments). */
export async function refreshSupplierPartyCache(supplierId: string): Promise<void> {
  const supplier = await db.suppliers.get(supplierId);
  if (!supplier || supplier.deleted_at !== null) return;

  const purchases = (
    await db.purchases
      .where('supplier_id')
      .equals(supplierId)
      .toArray()
  ).filter((p) => p.deleted_at === null);
  const payments = (
    await db.payments
      .where('party_id')
      .equals(supplierId)
      .toArray()
  ).filter((p) => p.deleted_at === null && p.party_type === 'supplier');

  const safe = computeLedgerSafe(
    'supplier',
    supplierId,
    'refresh',
    supplier.opening_balance,
    purchases.map(toLedgerBill),
    payments.map(toLedgerPayment)
  );
  if (!safe.ok) return;

  await refreshRows(purchases, safe.ledger, async (id, patch) =>
    db.purchases.update(id, patch)
  );
}

/** Refresh whichever party kind a mutation touched. Call inside its transaction. */
export async function refreshPartyCache(kind: PartyKind, partyId: string): Promise<void> {
  if (kind === 'customer') await refreshCustomerPartyCache(partyId);
  else await refreshSupplierPartyCache(partyId);
}

/**
 * Compute every active party's balance as of end of day `endISO` (inclusive),
 * using the guarded `balanceBeforeSafe` reference with cutoff `{ date: addDaysISODate(endISO, 1), createdAt: '' }`.
 */
export async function balancesAsOf(endISO: string): Promise<{
  customers: Array<{ id: string; balance: number }>;
  suppliers: Array<{ id: string; balance: number }>;
}> {
  const cutoff = { date: addDaysISODate(endISO, 1), createdAt: '' };
  const [customers, suppliers, sales, purchases, payments] = await Promise.all([
    db.customers.filter((c) => c.deleted_at === null).toArray(),
    db.suppliers.filter((s) => s.deleted_at === null).toArray(),
    db.sales.filter((s) => s.deleted_at === null).toArray(),
    db.purchases.filter((p) => p.deleted_at === null).toArray(),
    db.payments.filter((pm) => pm.deleted_at === null).toArray(),
  ]);

  const salesByCust = new Map<string, SaleRecord[]>();
  for (const s of sales) {
    const list = salesByCust.get(s.customer_id);
    if (list) list.push(s);
    else salesByCust.set(s.customer_id, [s]);
  }

  const purBySup = new Map<string, PurchaseRecord[]>();
  for (const p of purchases) {
    const list = purBySup.get(p.supplier_id);
    if (list) list.push(p);
    else purBySup.set(p.supplier_id, [p]);
  }

  const custPaysByParty = new Map<string, PaymentRecord[]>();
  const supPaysByParty = new Map<string, PaymentRecord[]>();
  for (const pm of payments) {
    const target = pm.party_type === 'customer' ? custPaysByParty : supPaysByParty;
    const list = target.get(pm.party_id);
    if (list) list.push(pm);
    else target.set(pm.party_id, [pm]);
  }

  return {
    customers: customers.map((c) => ({
      id: c.id,
      balance: balanceBeforeSafe(
        'customer',
        c.id,
        c.opening_balance,
        salesByCust.get(c.id) ?? [],
        custPaysByParty.get(c.id) ?? [],
        cutoff,
      ),
    })),
    suppliers: suppliers.map((s) => ({
      id: s.id,
      balance: balanceBeforeSafe(
        'supplier',
        s.id,
        s.opening_balance,
        purBySup.get(s.id) ?? [],
        supPaysByParty.get(s.id) ?? [],
        cutoff,
      ),
    })),
  };
}
