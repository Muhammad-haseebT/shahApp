import { test, expect } from 'vitest';
import { computePartyLedger } from './partyLedger';
import { computePartyLedgerWithPolicy } from './partyLedgerPolicy';
import type { LedgerBill, LedgerPayment } from './partyLedger';

const bill = (id: string, date: string, total: number, initialPaid = 0, extra: Partial<LedgerBill> = {}): LedgerBill => ({
  id, date, createdAt: `${date}T10:00:00.000Z`, total, initialPaid, ...extra,
});
const pay = (id: string, date: string, amount: number): LedgerPayment => ({ id, date, createdAt: `${date}T12:00:00.000Z`, amount });

// Anonymised aggregates of one real customer: opening 1,790,825, eleven bills, payments 11,431,820, balance 4,196,910
const REAL_TOTALS = [1760200, 1690550, 1899205, 805500, 1456850, 1937750, 588300, 719250, 308000, 845250, 1827050];
const realBills = () => REAL_TOTALS.map((t, i) => bill(`INV-${String(i + 1).padStart(4, '0')}`, `2025-07-${String(i + 1).padStart(2, '0')}`, t));
const realPayments = () => [pay('P1', '2025-07-20', 11431820)];

test('Q1 real aggregates, policy last (payments settle bills first): same party balance, opening stays unpaid', () => {
  const r = computePartyLedgerWithPolicy(1790825, realBills(), realPayments(), 'last');
  expect(r.balance).toBe(4196910);
  expect(r.openingRemaining).toBe(1790825);
  expect(r.advance).toBe(0);
  const row = (id: string) => r.bills.find((b) => b.id === id)!;
  expect([row('INV-0009').paid, row('INV-0009').balance, row('INV-0009').status]).toEqual([308000, 0, 'paid']);
  expect([row('INV-0010').paid, row('INV-0010').balance, row('INV-0010').status]).toEqual([266215, 579035, 'partial']);
  expect([row('INV-0011').balance, row('INV-0011').status]).toEqual([1827050, 'unpaid']);
});

test('Q2 real aggregates, policy first (opening settled before bills): same party balance, different bill statuses', () => {
  const r = computePartyLedgerWithPolicy(1790825, realBills(), realPayments(), 'first');
  expect(r.balance).toBe(4196910);
  expect(r.openingRemaining).toBe(0);
  const row = (id: string) => r.bills.find((b) => b.id === id)!;
  expect([row('INV-0007').paid, row('INV-0007').balance, row('INV-0007').status]).toEqual([90940, 497360, 'partial']);
  expect(row('INV-0008').status).toBe('unpaid');
});

test('Q3 policy last: opening 5000, bill 2000, payment 6000 -> bill paid, 1000 of the opening still owed', () => {
  const r = computePartyLedgerWithPolicy(5000, [bill('B1', '2026-02-01', 2000)], [pay('X1', '2026-02-02', 6000)], 'last');
  expect(r.balance).toBe(1000);
  expect(r.openingRemaining).toBe(1000);
  expect([r.bills[0].paid, r.bills[0].balance, r.bills[0].status]).toEqual([2000, 0, 'paid']);
});

test('Q4 advance at opening behaves the same under both policies (opening <= 0)', () => {
  const bills = [bill('B1', '2026-12-01', 4250, 2250)];
  expect(computePartyLedgerWithPolicy(-2000, bills, [], 'last')).toEqual(computePartyLedgerWithPolicy(-2000, bills, [], 'first'));
  expect(computePartyLedgerWithPolicy(-2000, bills, [], 'last').balance).toBe(0);
});

test('Q5 payment larger than everything owed becomes advance under policy last', () => {
  const r = computePartyLedgerWithPolicy(1000, [bill('B1', '2026-01-01', 2000)], [pay('X1', '2026-01-02', 3500)], 'last');
  expect(r.balance).toBe(-500);
  expect(r.advance).toBe(500);
  expect(r.openingRemaining).toBe(0);
});

function rng(seed: number) {
  return () => {
    seed |= 0; seed = (seed + 0x6d2b79f5) | 0;
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

test('Q6 400 random cases: balance identical under both policies and the allocation identity holds for policy last', () => {
  for (let seed = 1; seed <= 400; seed++) {
    const r = rng(seed * 7);
    const int = (a: number, b: number) => a + Math.floor(r() * (b - a + 1));
    const opening = int(-30, 60) * 100;
    const bills: LedgerBill[] = Array.from({ length: int(0, 7) }, (_, i) => {
      const total = int(0, 50) * 100;
      return bill(`B${i}`, `2026-01-${String(int(1, 28)).padStart(2, '0')}`, total, int(0, total / 100) * 100, { void: r() < 0.15, deleted: r() < 0.1 });
    });
    const payments = Array.from({ length: int(0, 6) }, (_, i) => pay(`X${i}`, `2026-02-${String(int(1, 28)).padStart(2, '0')}`, int(0, 40) * 100));
    const first = computePartyLedgerWithPolicy(opening, bills, payments, 'first');
    const last = computePartyLedgerWithPolicy(opening, bills, payments, 'last');
    expect(last.balance, `seed ${seed}: balance`).toBe(first.balance);
    expect(last.balance, `seed ${seed}: reference`).toBe(computePartyLedger(opening, bills, payments).balance);
    const sumBills = last.bills.reduce((s, b) => s + b.balance, 0);
    expect(sumBills + last.openingRemaining - last.advance, `seed ${seed}: identity`).toBe(last.balance);
    if (last.advance > 0) expect(last.openingRemaining === 0 && last.bills.every((b) => b.balance === 0), `seed ${seed}: advance only when nothing owed`).toBeTruthy();
    // 'last' never settles the opening while a bill is still unpaid
    if (last.openingRemaining < Math.max(opening, 0)) expect(last.bills.every((b) => b.balance === 0), `seed ${seed}: opening touched early`).toBeTruthy();
  }
});
