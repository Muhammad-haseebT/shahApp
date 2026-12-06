import { computePartyLedger, type LedgerBill, type LedgerPayment } from './partyLedger';

export interface SettlementPreview {
  lines: string[];
  summaryText: string;
  excessAdvance: number;
}

export function computeSettlementPreview(params: {
  opening: number;
  bills: LedgerBill[];
  payments: LedgerPayment[];
  billNoById: Map<string, string>;
  hypotheticalAmount: number;
  date: string;
}): SettlementPreview {
  const { opening, bills, payments, billNoById, hypotheticalAmount, date } = params;
  if (hypotheticalAmount <= 0) {
    return { lines: [], summaryText: '', excessAdvance: 0 };
  }

  const before = computePartyLedger(opening, bills, payments);
  const after = computePartyLedger(opening, bills, [
    ...payments,
    { id: '__preview__', date, createdAt: '9999-12-31T23:59:59.999Z', amount: hypotheticalAmount },
  ]);

  const beforeById = new Map(before.bills.map((b) => [b.id, b]));
  const lines: string[] = [];

  for (const ab of after.bills) {
    const prev = beforeById.get(ab.id);
    const prevAllocated = prev ? prev.allocated : 0;
    const delta = ab.allocated - prevAllocated;
    if (delta <= 0) continue;
    const billNo = billNoById.get(ab.id) ?? ab.id;
    const prevDue = prev ? prev.balance : ab.total - ab.initialPaid;
    if (ab.balance === 0) {
      lines.push(`${billNo} (full)`);
    } else {
      lines.push(`${billNo} (PKR ${delta.toLocaleString('en-PK')} of ${prevDue.toLocaleString('en-PK')})`);
    }
  }

  const excessAdvance = Math.max(0, after.advance - before.advance);
  const summaryText =
    lines.length > 0
      ? `This payment will settle: ${lines.join(', ')}`
      : excessAdvance > 0
        ? `This payment will be recorded as advance (PKR ${excessAdvance.toLocaleString('en-PK')}).`
        : '';

  return { lines, summaryText, excessAdvance };
}
