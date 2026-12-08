/**
 * Optional layer on top of the frozen reference (partyLedger.ts). Does NOT change it.
 * policy 'first': a positive opening balance is the oldest debt, payments settle it before any bill (reference behaviour).
 * policy 'last' : payments settle the BILLS first (oldest bill first); the opening balance is settled only after every bill.
 *                 This is how the app behaved before the refactor.
 * The party balance is identical under both policies; only the per-bill paid/balance/status differ.
 */
import { computePartyLedger } from './partyLedger';
import type { LedgerBill, LedgerPayment, Money, PartyLedger } from './partyLedger';

export type OpeningPolicy = 'first' | 'last';
const OPENING_ID = '__opening_balance__';

export function computePartyLedgerWithPolicy(
  opening: Money,
  bills: LedgerBill[],
  payments: LedgerPayment[],
  policy: OpeningPolicy,
): PartyLedger {
  if (policy === 'first' || opening <= 0) return computePartyLedger(opening, bills, payments);
  // Treat the opening debt as a synthetic bill dated after every real bill, so FIFO reaches it last.
  const synthetic: LedgerBill = { id: OPENING_ID, date: '9999-12-31', createdAt: '9999-12-31T23:59:59.999Z', total: opening, initialPaid: 0 };
  const r = computePartyLedger(0, [...bills, synthetic], payments);
  const open = r.bills.find((b) => b.id === OPENING_ID);
  if (!open) throw new Error('internal: opening balance placeholder missing');
  return { balance: r.balance, openingRemaining: open.balance, advance: r.advance, bills: r.bills.filter((b) => b.id !== OPENING_ID) };
}
