import { describe, it, expect } from 'vitest';
import { planInitialPaidMigration } from '../initialPaidMigration';

describe('Step 1e Hardening — planInitialPaidMigration (H1-H8)', () => {
  it('H1: deleted bill gets initial_paid even when live bills are already migrated', () => {
    const base = {
      customers: [{ id: 'c1', opening_balance: 0 }],
      suppliers: [],
      sales: [
        { id: 'L1', customer_id: 'c1', bill_no: 'INV-1', bill_date: '2026-01-01', created_at: '2026-01-01T10:00:00.000Z', total_amount: 500, paid_amount: 500, initial_paid: 500, deleted_at: null },
        { id: 'D1', customer_id: 'c1', bill_no: 'INV-2', bill_date: '2026-01-02', created_at: '2026-01-02T10:00:00.000Z', total_amount: 300, paid_amount: 300, deleted_at: '2026-01-03T10:00:00.000Z' },
      ],
      purchases: [],
      payments: [],
    };
    const out = planInitialPaidMigration(base);
    expect(out.updates).toEqual([{ table: 'sales', id: 'D1', initial_paid: 300 }]);
    expect(out.parties[0].status).toBe('migrated');
    expect(out.parties[0].reasons).toEqual([]);

    const out2 = planInitialPaidMigration({
      ...base,
      sales: base.sales.map((s) => (s.id === 'D1' ? { ...s, initial_paid: 300 } : s)),
    });
    expect(out2.updates).toEqual([]);
  });

  it('H2: customer with ONLY a deleted bill gets initial_paid = paid_amount', () => {
    const out = planInitialPaidMigration({
      customers: [{ id: 'c1', opening_balance: 0 }],
      suppliers: [],
      sales: [
        { id: 'D1', customer_id: 'c1', bill_no: 'INV-1', bill_date: '2026-01-01', created_at: '2026-01-01T10:00:00.000Z', total_amount: 300, paid_amount: 300, deleted_at: '2026-01-02T10:00:00.000Z' },
      ],
      purchases: [],
      payments: [],
    });
    expect(out.updates).toEqual([{ table: 'sales', id: 'D1', initial_paid: 300 }]);
  });

  it('H3: explicit initial_paid: null is treated as missing with no NaN anywhere', () => {
    const out = planInitialPaidMigration({
      customers: [{ id: 'c1', opening_balance: 0 }],
      suppliers: [],
      sales: [
        { id: 'S1', customer_id: 'c1', bill_no: 'INV-1', bill_date: '2026-01-01', created_at: '2026-01-01T10:00:00.000Z', total_amount: 1000, paid_amount: 400, initial_paid: null as unknown as number, deleted_at: null },
      ],
      purchases: [],
      payments: [
        { id: 'p1', party_type: 'customer', party_id: 'c1', payment_date: '2026-01-02', created_at: '2026-01-02T10:00:00.000Z', amount: 100, deleted_at: null },
      ],
    });
    expect(out.updates).toEqual([{ table: 'sales', id: 'S1', initial_paid: 300 }]);
    expect(out.parties[0]).toMatchObject({ oldBalance: 600, newBalance: 600, difference: 0 });
    expect(Number.isFinite(out.parties[0].oldBalance)).toBe(true);
    expect(Number.isFinite(out.parties[0].newBalance)).toBe(true);
    expect(Number.isFinite(out.parties[0].initialPaidTotal)).toBe(true);
  });

  it('H4: plain < comparison orders B2 before a1 on identical bill_date + created_at', () => {
    const out = planInitialPaidMigration({
      customers: [{ id: 'c1', opening_balance: 0 }],
      suppliers: [],
      sales: [
        { id: 'a1', customer_id: 'c1', bill_no: 'INV-A1', bill_date: '2026-01-01', created_at: '2026-01-01T10:00:00.000Z', total_amount: 1000, paid_amount: 600, deleted_at: null },
        { id: 'B2', customer_id: 'c1', bill_no: 'INV-B2', bill_date: '2026-01-01', created_at: '2026-01-01T10:00:00.000Z', total_amount: 1000, paid_amount: 600, deleted_at: null },
      ],
      purchases: [],
      payments: [
        { id: 'p1', party_type: 'customer', party_id: 'c1', payment_date: '2026-01-02', created_at: '2026-01-02T10:00:00.000Z', amount: 700, deleted_at: null },
      ],
    });
    expect(out.updates).toEqual([
      { table: 'sales', id: 'B2', initial_paid: 0 },
      { table: 'sales', id: 'a1', initial_paid: 500 },
    ]);
    expect(out.parties[0]).toMatchObject({ oldBalance: 800, newBalance: 800 });
  });

  it('H5: orphan sale and orphan purchase go to orphans array and emit no updates', () => {
    const out = planInitialPaidMigration({
      customers: [],
      suppliers: [],
      sales: [
        { id: 'os1', customer_id: 'ghost', bill_no: 'INV-9001', bill_date: '2026-01-01', created_at: '2026-01-01T10:00:00.000Z', total_amount: 400, paid_amount: 400, deleted_at: null },
      ],
      purchases: [
        { id: 'op1', supplier_id: 'ghost', bill_no: 'PU-9001', bill_date: '2026-01-01', created_at: '2026-01-01T10:00:00.000Z', total_amount: 400, paid_amount: 400, deleted_at: null },
      ],
      payments: [],
    });
    expect(out.updates).toEqual([]);
    expect(out.orphans).toEqual([
      { table: 'sales', id: 'os1', bill_no: 'INV-9001', reason: 'party_not_found' },
      { table: 'purchases', id: 'op1', bill_no: 'PU-9001', reason: 'party_not_found' },
    ]);
    expect(out.summary.orphans).toBe(2);
  });

  it('H6: non-integer opening_balance gives invalid_opening_balance (not payment_invalid)', () => {
    const out = planInitialPaidMigration({
      customers: [{ id: 'c1', opening_balance: 100.5 }],
      suppliers: [],
      sales: [
        { id: 'S1', customer_id: 'c1', bill_no: 'INV-1', bill_date: '2026-01-01', created_at: '2026-01-01T10:00:00.000Z', total_amount: 500, paid_amount: 0, deleted_at: null },
      ],
      purchases: [],
      payments: [],
    });
    expect(out.parties[0].status).toBe('needs_review');
    expect(out.parties[0].reasons).toContain('invalid_opening_balance');
    expect(out.parties[0].reasons).not.toContain('payment_invalid');
    expect(out.updates).toEqual([]);
  });

  it('H7: live bill with paid_amount undefined -> needs_review invalid_amounts, balancesValid:false, finite 0s', () => {
    const out = planInitialPaidMigration({
      customers: [
        { id: 'c_bad', opening_balance: 0 },
        { id: 'c_ok', opening_balance: 0 },
      ],
      suppliers: [],
      sales: [
        { id: 'SB', customer_id: 'c_bad', bill_no: 'INV-B', bill_date: '2026-01-01', created_at: '2026-01-01T10:00:00.000Z', total_amount: 500, paid_amount: undefined as unknown as number, deleted_at: null },
        { id: 'SO', customer_id: 'c_ok', bill_no: 'INV-O', bill_date: '2026-01-01', created_at: '2026-01-01T10:00:00.000Z', total_amount: 1000, paid_amount: 0, deleted_at: null },
      ],
      purchases: [],
      payments: [],
    });
    const bad = out.parties.find((p) => p.id === 'c_bad')!;
    const ok = out.parties.find((p) => p.id === 'c_ok')!;
    expect(bad.status).toBe('needs_review');
    expect(bad.reasons).toContain('invalid_amounts');
    expect(bad.balancesValid).toBe(false);
    expect(bad.oldBalance).toBe(0);
    expect(bad.newBalance).toBe(0);
    expect(bad.difference).toBe(0);
    expect(ok.balancesValid).toBe(true);
  });

  it('H8: deleted bill and walk-in bill with invalid paid_amount go to skipped array', () => {
    const out = planInitialPaidMigration({
      customers: [{ id: 'c1', opening_balance: 0 }],
      suppliers: [],
      sales: [
        { id: 'D1', customer_id: 'c1', bill_no: 'INV-D1', bill_date: '2026-01-01', created_at: '2026-01-01T10:00:00.000Z', total_amount: 300, paid_amount: 100.5, deleted_at: '2026-01-02T10:00:00.000Z' },
        { id: 'W1', customer_id: null, bill_no: 'INV-W1', bill_date: '2026-01-01', created_at: '2026-01-01T10:00:00.000Z', total_amount: 300, paid_amount: 100.5, deleted_at: null },
      ],
      purchases: [],
      payments: [],
    });
    expect(out.updates).toEqual([]);
    expect(out.skipped).toEqual([
      { table: 'sales', id: 'D1', bill_no: 'INV-D1', reason: 'invalid_amounts' },
      { table: 'sales', id: 'W1', bill_no: 'INV-W1', reason: 'invalid_amounts' },
    ]);
  });
});
