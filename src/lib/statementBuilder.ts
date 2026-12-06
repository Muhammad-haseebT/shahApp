export interface StatementRow {
  date: string; // YYYY-MM-DD
  ref: string;
  description: string;
  debit: number; // billed amount (increases balance)
  credit: number; // paid amount (decreases balance)
  running_balance: number;
}

export interface PartyStatementData {
  party_name: string;
  party_phone: string;
  party_type: 'customer' | 'supplier';
  start_date: string;
  end_date: string;
  period_opening_balance: number;
  rows: StatementRow[];
  total_debit: number;
  total_credit: number;
  closing_balance: number;
}

import { computePartyLedger } from './money/partyLedger';

export interface StatementBillInput {
  bill_no: string;
  bill_date: string; // YYYY-MM-DD
  total_amount: number;
  paid_amount: number;
  notes?: string;
  created_at?: string; // ISO timestamp — tiebreak for same-date ordering
}

export interface StatementPaymentInput {
  payment_date: string; // YYYY-MM-DD
  amount: number;
  method: string;
  note?: string;
  created_at?: string; // ISO timestamp — tiebreak for same-date ordering
}

/**
 * Pure timezone-safe statement builder using YYYY-MM-DD lexical comparisons.
 * Guarantees: period_opening_balance + total_debit - total_credit === closing_balance.
 */
export function buildPartyStatement(params: {
  party_name: string;
  party_phone: string;
  party_type: 'customer' | 'supplier';
  opening_balance: number;
  bills: StatementBillInput[];
  payments: StatementPaymentInput[];
  start_date: string;
  end_date: string;
}): PartyStatementData {
  const {
    party_name,
    party_phone,
    party_type,
    opening_balance,
    bills,
    payments,
    start_date,
    end_date,
  } = params;

  const priorBills = bills
    .filter((b) => b.bill_date < start_date)
    .map((b, idx) => ({
      id: `prior-b-${idx}`,
      date: b.bill_date,
      createdAt: b.created_at ?? '',
      total: Math.round(b.total_amount),
      initialPaid: Math.round(b.paid_amount),
    }));
  const priorPayments = payments
    .filter((p) => p.payment_date < start_date)
    .map((p, idx) => ({
      id: `prior-p-${idx}`,
      date: p.payment_date,
      createdAt: p.created_at ?? '',
      amount: Math.round(p.amount),
    }));
  const priorDelta = computePartyLedger(0, priorBills, priorPayments).balance;

  const inPeriodEntries: Array<{
    date: string;
    order: number;
    created_at: string;
    ref: string;
    description: string;
    debit: number;
    credit: number;
  }> = [];

  for (const b of bills) {
    if (b.bill_date >= start_date && b.bill_date <= end_date) {
      inPeriodEntries.push({
        date: b.bill_date,
        order: 0,
        created_at: b.created_at ?? '',
        ref: b.bill_no,
        description:
          party_type === 'customer'
            ? `Sale bill${b.notes ? ` — ${b.notes}` : ''}`
            : `Purchase bill${b.notes ? ` — ${b.notes}` : ''}`,
        debit: Math.round(b.total_amount),
        credit: Math.round(b.paid_amount),
      });
    }
  }

  for (const p of payments) {
    const amt = Math.round(p.amount);
    if (p.payment_date >= start_date && p.payment_date <= end_date) {
      inPeriodEntries.push({
        date: p.payment_date,
        order: 1,
        created_at: p.created_at ?? '',
        ref: p.method.toUpperCase(),
        description: `Payment (${p.method})${p.note ? ` — ${p.note}` : ''}`,
        debit: 0,
        credit: amt,
      });
    }
  }

  // Spec: ordering everywhere is (date, created_at). `order` (bill before payment)
  // is the deterministic fallback when created_at is unavailable.
  inPeriodEntries.sort(
    (a, b) =>
      a.date.localeCompare(b.date) ||
      (a.created_at && b.created_at ? a.created_at.localeCompare(b.created_at) : a.order - b.order)
  );

  const periodOpening = Math.round(opening_balance) + priorDelta;
  let running = periodOpening;
  let totalDebit = 0;
  let totalCredit = 0;

  const rows: StatementRow[] = inPeriodEntries.map((e) => {
    running += e.debit - e.credit;
    totalDebit += e.debit;
    totalCredit += e.credit;
    return {
      date: e.date,
      ref: e.ref,
      description: e.description,
      debit: e.debit,
      credit: e.credit,
      running_balance: running,
    };
  });

  return {
    party_name,
    party_phone,
    party_type,
    start_date,
    end_date,
    period_opening_balance: periodOpening,
    rows,
    total_debit: totalDebit,
    total_credit: totalCredit,
    closing_balance: running,
  };
}
