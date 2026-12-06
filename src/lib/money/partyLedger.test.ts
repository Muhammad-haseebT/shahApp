import { test, expect } from 'vitest';
import { computePartyLedger, balanceBefore, isOverdue } from './partyLedger';
import type { LedgerBill, LedgerPayment } from './partyLedger';

const bill = (id: string, date: string, total: number, initialPaid = 0, extra: Partial<LedgerBill> = {}): LedgerBill => ({
  id, date, createdAt: `${date}T10:00:00.000Z`, total, initialPaid, ...extra,
});
const pay = (id: string, date: string, amount: number, extra: Partial<LedgerPayment> = {}): LedgerPayment => ({
  id, date, createdAt: `${date}T12:00:00.000Z`, amount, ...extra,
});

test('G1 advance at opening settles the bill: opening -2000, bill 4250 paid 2250', () => {
  const r = computePartyLedger(-2000, [bill('B1', '2026-12-01', 4250, 2250)], []);
  expect(r.balance).toBe(0);
  expect(r.bills[0]).toEqual({ id: 'B1', total: 4250, initialPaid: 2250, allocated: 2000, paid: 4250, balance: 0, status: 'paid' });
  expect(r.advance).toBe(0);
});

test('G2 supplier double-subtraction regression: opening -1000, purchase 2500, payment 2000 -> -500', () => {
  const r = computePartyLedger(-1000, [bill('P1', '2026-12-01', 2500)], [pay('X1', '2026-12-02', 2000)]);
  expect(r.balance).toBe(-500);
  expect(r.advance).toBe(500);
  expect(r.bills[0].status).toBe('paid');
});

test('G3 FIFO: payment settles the oldest bills first', () => {
  const bills = [bill('B1', '2026-01-01', 1000), bill('B2', '2026-01-02', 2000, 500), bill('B3', '2026-01-03', 3000)];
  const r = computePartyLedger(0, bills, [pay('X1', '2026-01-04', 2000)]);
  expect(r.balance).toBe(3500);
  expect(r.bills.map((b) => [b.id, b.paid, b.balance, b.status])).toEqual([
    ['B1', 1000, 0, 'paid'],
    ['B2', 1500, 500, 'partial'],
    ['B3', 0, 3000, 'unpaid'],
  ]);
  expect(r.openingRemaining).toBe(0);
  expect(r.advance).toBe(0);
});

test('G4 second payment of 600 continues FIFO (total payments 2600)', () => {
  const bills = [bill('B1', '2026-01-01', 1000), bill('B2', '2026-01-02', 2000, 500), bill('B3', '2026-01-03', 3000)];
  const r = computePartyLedger(0, bills, [pay('X1', '2026-01-04', 2000), pay('X2', '2026-01-05', 600)]);
  expect(r.balance).toBe(2900);
  expect(r.bills.map((b) => [b.id, b.balance, b.status])).toEqual([['B1', 0, 'paid'], ['B2', 0, 'paid'], ['B3', 2900, 'partial']]);
});

test('G5 overpayment becomes advance (+3000 more => advance 100)', () => {
  const bills = [bill('B1', '2026-01-01', 1000), bill('B2', '2026-01-02', 2000, 500), bill('B3', '2026-01-03', 3000)];
  const r = computePartyLedger(0, bills, [pay('X1', '2026-01-04', 2000), pay('X2', '2026-01-05', 600), pay('X3', '2026-01-06', 3000)]);
  expect(r.balance).toBe(-100);
  expect(r.advance).toBe(100);
  expect(r.bills.every((b) => b.status === 'paid')).toBeTruthy();
});

test('G6 positive opening is the oldest debt: opening 5000, bill 2000, payment 6000', () => {
  const r = computePartyLedger(5000, [bill('B1', '2026-02-01', 2000)], [pay('X1', '2026-02-02', 6000)]);
  expect(r.balance).toBe(1000);
  expect(r.openingRemaining).toBe(0);
  expect([r.bills[0].paid, r.bills[0].balance, r.bills[0].status]).toEqual([1000, 1000, 'partial']);
});

test('G7 void and deleted bills and deleted payments are ignored', () => {
  const r = computePartyLedger(
    0,
    [bill('B1', '2026-03-01', 1000, 0, { void: true }), bill('B2', '2026-03-02', 500), bill('B3', '2026-03-03', 700, 0, { deleted: true })],
    [pay('X1', '2026-03-04', 300, { deleted: true })],
  );
  expect(r.balance).toBe(500);
  expect(r.bills.length).toBe(1);
});

test('G8 backdated bill is settled before a later bill (FIFO by date, then createdAt)', () => {
  const late = bill('LATE', '2026-02-01', 1000);
  const early = { ...bill('EARLY', '2026-01-01', 1000), createdAt: '2026-02-05T09:00:00.000Z' }; // entered later, dated earlier
  const r = computePartyLedger(0, [late, early], [pay('X1', '2026-02-06', 700)]);
  expect(r.bills.map((b) => [b.id, b.paid])).toEqual([['EARLY', 700], ['LATE', 0]]);
});

test('G9 previous balance is as of the bill, not today', () => {
  const bills = [bill('B1', '2026-01-01', 1000), bill('B2', '2026-01-10', 400)];
  const payments = [pay('X1', '2026-01-05', 300), pay('X2', '2026-01-20', 900)];
  expect(balanceBefore(0, bills, payments, { date: '2026-01-10', createdAt: '2026-01-10T10:00:00.000Z' })).toBe(700);
  expect(computePartyLedger(0, bills, payments).balance).toBe(200); // 1000 + 400 - 300 - 900
});

test('G10 overdue is derived from the bill balance and the due date', () => {
  expect(isOverdue(100, '2026-01-01', '2026-01-02')).toBe(true);
  expect(isOverdue(0, '2026-01-01', '2026-01-02')).toBe(false);
  expect(isOverdue(100, '2026-01-05', '2026-01-02')).toBe(false);
});

test('G11 invalid input is rejected (non-integer, initialPaid above total)', () => {
  expect(() => computePartyLedger(0, [bill('B', '2026-01-01', 100.5)], [])).toThrow();
  expect(() => computePartyLedger(0, [bill('B', '2026-01-01', 100, 150)], [])).toThrow();
});

// ---------- property tests (seeded, 600 random cases) ----------
function rng(seed: number) {
  return () => {
    seed |= 0; seed = (seed + 0x6d2b79f5) | 0;
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

test('P1 600 random cases keep every identity', () => {
  for (let seed = 1; seed <= 600; seed++) {
    const r = rng(seed);
    const int = (min: number, max: number) => min + Math.floor(r() * (max - min + 1));
    const opening = int(-50, 50) * 100;
    const bills: LedgerBill[] = Array.from({ length: int(0, 8) }, (_, i) => {
      const total = int(0, 60) * 100;
      return {
        id: `B${i}`, date: `2026-01-${String(int(1, 28)).padStart(2, '0')}`,
        createdAt: `2026-02-${String(int(1, 28)).padStart(2, '0')}T${String(int(0, 23)).padStart(2, '0')}:00:00.000Z`,
        total, initialPaid: int(0, total / 100) * 100, void: r() < 0.15, deleted: r() < 0.1,
      };
    });
    const payments: LedgerPayment[] = Array.from({ length: int(0, 6) }, (_, i) => ({
      id: `X${i}`, date: `2026-01-${String(int(1, 28)).padStart(2, '0')}`,
      createdAt: `2026-02-${String(int(1, 28)).padStart(2, '0')}T12:00:00.000Z`, amount: int(0, 40) * 100, deleted: r() < 0.15,
    }));

    const out = computePartyLedger(opening, bills, payments);
    const live = bills.filter((b) => !b.void && !b.deleted);
    const livePay = payments.filter((p) => !p.deleted);
    const expected = opening + live.reduce((s, b) => s + b.total - b.initialPaid, 0) - livePay.reduce((s, p) => s + p.amount, 0);

    expect(out.balance, `seed ${seed}: balance formula`).toBe(expected);
    const billBalances = out.bills.reduce((s, b) => s + b.balance, 0);
    expect(billBalances + out.openingRemaining - out.advance, `seed ${seed}: allocation identity`).toBe(out.balance);
    for (const b of out.bills) {
      expect(b.balance >= 0 && b.balance <= b.total, `seed ${seed}: bill balance range`).toBeTruthy();
      expect(b.paid + b.balance, `seed ${seed}: paid + balance = total`).toBe(b.total);
    }
    expect(out.advance >= 0 && out.openingRemaining >= 0, `seed ${seed}: non-negative parts`).toBeTruthy();
    if (out.advance > 0) expect(out.openingRemaining === 0 && out.bills.every((b) => b.balance === 0), `seed ${seed}: advance only when nothing is owed`).toBeTruthy();

    // order independence
    const shuffled = computePartyLedger(opening, [...bills].reverse(), [...payments].reverse());
    expect(shuffled, `seed ${seed}: input order must not matter`).toEqual(out);

    // one more payment moves the balance by exactly that amount
    const more = computePartyLedger(opening, bills, [...payments, { id: 'XN', date: '2026-03-01', createdAt: '2026-03-01T00:00:00.000Z', amount: 700 }]);
    expect(more.balance, `seed ${seed}: +700 payment`).toBe(out.balance - 700);
  }
});
