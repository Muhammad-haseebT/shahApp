/**
 * Single source of truth for customer AND supplier balances.
 * Pure functions: no database, no clock, no side effects. Money = integer PKR.
 *
 * balance = opening + sum(bill totals) - sum(initialPaid) - sum(payments)
 *   > 0  the party owes us (customer) / we owe the party (supplier)
 *   < 0  advance
 * initialPaid = the "Paid amount" typed when the bill was saved. It is never changed by later payments.
 * Later payments settle the OLDEST debt first (FIFO): opening debt, then bills by (date, createdAt, id).
 * Per-bill paid/balance/status are DISPLAY values derived from this allocation. They never feed the balance.
 */
export type Money = number;

export interface LedgerBill {
  id: string;
  date: string; // YYYY-MM-DD (Asia/Karachi)
  createdAt: string; // ISO timestamp, tie-break inside the same date
  total: Money; // net of discounts
  initialPaid: Money; // paid at billing time
  void?: boolean;
  deleted?: boolean;
}

export interface LedgerPayment {
  id: string;
  date: string;
  createdAt: string;
  amount: Money;
  deleted?: boolean;
}

export interface AllocatedBill {
  id: string;
  total: Money;
  initialPaid: Money;
  allocated: Money; // settled by later payments / opening advance (FIFO)
  paid: Money; // initialPaid + allocated
  balance: Money; // total - paid, never below 0
  status: 'paid' | 'partial' | 'unpaid';
}

export interface PartyLedger {
  balance: Money;
  openingRemaining: Money; // part of a positive opening balance still unpaid
  advance: Money; // credit left after every debt is settled, always >= 0
  bills: AllocatedBill[]; // oldest first, void and deleted bills excluded
}

function assertMoney(value: number, label: string): void {
  if (!Number.isInteger(value)) throw new Error(`${label} must be an integer PKR amount, got ${value}`);
}

function sum(values: number[]): number {
  let total = 0;
  for (const v of values) total += v;
  return total;
}

function byAge(a: LedgerBill, b: LedgerBill): number {
  if (a.date !== b.date) return a.date < b.date ? -1 : 1;
  if (a.createdAt !== b.createdAt) return a.createdAt < b.createdAt ? -1 : 1;
  return a.id < b.id ? -1 : a.id > b.id ? 1 : 0;
}

export function computePartyLedger(opening: Money, bills: LedgerBill[], payments: LedgerPayment[]): PartyLedger {
  assertMoney(opening, 'opening balance');
  const activeBills = bills.filter((b) => !b.void && !b.deleted).sort(byAge);
  const activePayments = payments.filter((p) => !p.deleted);

  for (const b of activeBills) {
    assertMoney(b.total, `bill ${b.id} total`);
    assertMoney(b.initialPaid, `bill ${b.id} initialPaid`);
    if (b.total < 0 || b.initialPaid < 0 || b.initialPaid > b.total) {
      throw new Error(`bill ${b.id}: need 0 <= initialPaid <= total`);
    }
  }
  for (const p of activePayments) {
    assertMoney(p.amount, `payment ${p.id} amount`);
    if (p.amount < 0) throw new Error(`payment ${p.id}: amount must be >= 0`);
  }

  const balance =
    opening + sum(activeBills.map((b) => b.total)) - sum(activeBills.map((b) => b.initialPaid)) - sum(activePayments.map((p) => p.amount));

  // FIFO settlement. Credits = later payments + an advance already present in the opening balance.
  let pool = sum(activePayments.map((p) => p.amount)) + Math.max(-opening, 0);
  const openingDebt = Math.max(opening, 0);
  const openingUsed = Math.min(pool, openingDebt);
  pool -= openingUsed;
  const openingRemaining = openingDebt - openingUsed;

  const result: AllocatedBill[] = activeBills.map((b) => {
    const outstanding = b.total - b.initialPaid;
    const allocated = Math.min(outstanding, pool);
    pool -= allocated;
    const paid = b.initialPaid + allocated;
    const remaining = b.total - paid;
    const status: AllocatedBill['status'] = remaining === 0 ? 'paid' : paid > 0 ? 'partial' : 'unpaid';
    return { id: b.id, total: b.total, initialPaid: b.initialPaid, allocated, paid, balance: remaining, status };
  });

  return { balance, openingRemaining, advance: pool, bills: result };
}

/** Balance just BEFORE a given point in time (used for the invoice "previous balance" and as-of statements). */
export function balanceBefore(
  opening: Money,
  bills: LedgerBill[],
  payments: LedgerPayment[],
  cutoff: { date: string; createdAt: string },
): Money {
  const before = (x: { date: string; createdAt: string }) =>
    x.date < cutoff.date || (x.date === cutoff.date && x.createdAt < cutoff.createdAt);
  return computePartyLedger(opening, bills.filter(before), payments.filter(before)).balance;
}

/** Overdue is derived, never stored. */
export function isOverdue(billBalance: Money, dueDate: string | null | undefined, today: string): boolean {
  return billBalance > 0 && !!dueDate && dueDate < today;
}
