import { describe, it, expect } from 'vitest';
import { planInitialPaidMigration } from '../initialPaidMigration';

describe('Step 1e — planInitialPaidMigration (M1-M14)', () => {
  it('M1: customer multi-sale FIFO reconstruction', () => {
    const out = planInitialPaidMigration({
      customers: [{ id: 'c1', opening_balance: 500 }],
      suppliers: [],
      sales: [
        { id: 'S1', customer_id: 'c1', bill_no: 'INV-1', bill_date: '2026-01-01', created_at: '2026-01-01T10:00:00Z', total_amount: 1000, paid_amount: 1000, deleted_at: null },
        { id: 'S2', customer_id: 'c1', bill_no: 'INV-2', bill_date: '2026-01-02', created_at: '2026-01-02T10:00:00Z', total_amount: 2000, paid_amount: 1500, deleted_at: null },
        { id: 'S3', customer_id: 'c1', bill_no: 'INV-3', bill_date: '2026-01-03', created_at: '2026-01-03T10:00:00Z', total_amount: 1500, paid_amount: 0, deleted_at: null },
      ],
      purchases: [],
      payments: [
        { id: 'p1', party_type: 'customer', party_id: 'c1', payment_date: '2026-01-04', created_at: '2026-01-04T10:00:00Z', amount: 2000, deleted_at: null },
        { id: 'p2', party_type: 'customer', party_id: 'c1', payment_date: '2026-01-05', created_at: '2026-01-05T10:00:00Z', amount: 500, deleted_at: null },
      ],
    });
    expect(out.updates).toEqual([
      { table: 'sales', id: 'S1', initial_paid: 0 },
      { table: 'sales', id: 'S2', initial_paid: 0 },
      { table: 'sales', id: 'S3', initial_paid: 0 },
    ]);
    expect(out.parties[0]).toMatchObject({
      oldBalance: 2500,
      newBalance: 2500,
      difference: 0,
      allocatedTotal: 2500,
      status: 'migrated',
    });
  });

  it('M2: customer cash-at-creation with no payments', () => {
    const out = planInitialPaidMigration({
      customers: [{ id: 'c1', opening_balance: 0 }],
      suppliers: [],
      sales: [
        { id: 'S1', customer_id: 'c1', bill_no: 'INV-1', bill_date: '2026-01-01', created_at: '2026-01-01T10:00:00Z', total_amount: 3000, paid_amount: 3000, deleted_at: null },
        { id: 'S2', customer_id: 'c1', bill_no: 'INV-2', bill_date: '2026-01-02', created_at: '2026-01-02T10:00:00Z', total_amount: 2000, paid_amount: 0, deleted_at: null },
      ],
      purchases: [],
      payments: [],
    });
    expect(out.updates).toEqual([
      { table: 'sales', id: 'S1', initial_paid: 3000 },
      { table: 'sales', id: 'S2', initial_paid: 0 },
    ]);
    expect(out.parties[0]).toMatchObject({ oldBalance: 2000, newBalance: 2000, status: 'migrated' });
  });

  it('M3: customer overpayment', () => {
    const out = planInitialPaidMigration({
      customers: [{ id: 'c1', opening_balance: 1000 }],
      suppliers: [],
      sales: [
        { id: 'S1', customer_id: 'c1', bill_no: 'INV-1', bill_date: '2026-01-01', created_at: '2026-01-01T10:00:00Z', total_amount: 4000, paid_amount: 3000, deleted_at: null },
        { id: 'S2', customer_id: 'c1', bill_no: 'INV-2', bill_date: '2026-01-02', created_at: '2026-01-02T10:00:00Z', total_amount: 3000, paid_amount: 0, deleted_at: null },
      ],
      purchases: [],
      payments: [
        { id: 'p1', party_type: 'customer', party_id: 'c1', payment_date: '2026-01-03', created_at: '2026-01-03T10:00:00Z', amount: 9000, deleted_at: null },
      ],
    });
    expect(out.updates.map((u) => u.initial_paid)).toEqual([0, 0]);
    expect(out.parties[0]).toMatchObject({ oldBalance: -1000, newBalance: -1000, status: 'migrated' });
  });

  it('M4: customer mixed cash + allocated payment on same bill', () => {
    const out = planInitialPaidMigration({
      customers: [{ id: 'c1', opening_balance: 0 }],
      suppliers: [],
      sales: [
        { id: 'S1', customer_id: 'c1', bill_no: 'INV-1', bill_date: '2026-01-01', created_at: '2026-01-01T10:00:00Z', total_amount: 5000, paid_amount: 3000, deleted_at: null },
      ],
      purchases: [],
      payments: [
        { id: 'p1', party_type: 'customer', party_id: 'c1', payment_date: '2026-01-02', created_at: '2026-01-02T10:00:00Z', amount: 2000, deleted_at: null },
      ],
    });
    expect(out.updates).toEqual([{ table: 'sales', id: 'S1', initial_paid: 1000 }]);
    expect(out.parties[0]).toMatchObject({ oldBalance: 2000, newBalance: 2000, allocatedTotal: 2000 });
  });

  it('M5: supplier FIFO reconstruction (new - old == allocatedTotal)', () => {
    const out = planInitialPaidMigration({
      customers: [],
      suppliers: [{ id: 'sup1', opening_balance: 0 }],
      sales: [],
      purchases: [
        { id: 'P1', supplier_id: 'sup1', bill_no: 'PU-1', bill_date: '2026-01-01', created_at: '2026-01-01T10:00:00Z', total_amount: 4000, paid_amount: 1500, deleted_at: null },
      ],
      payments: [
        { id: 'p1', party_type: 'supplier', party_id: 'sup1', payment_date: '2026-01-02', created_at: '2026-01-02T10:00:00Z', amount: 1500, deleted_at: null },
      ],
    });
    expect(out.updates).toEqual([{ table: 'purchases', id: 'P1', initial_paid: 0 }]);
    expect(out.parties[0]).toMatchObject({
      oldBalance: 1000,
      newBalance: 2500,
      difference: 1500,
      allocatedTotal: 1500,
      status: 'migrated',
    });
  });

  it('M6: supplier paid in full with no payments', () => {
    const out = planInitialPaidMigration({
      customers: [],
      suppliers: [{ id: 'sup1', opening_balance: 0 }],
      sales: [],
      purchases: [
        { id: 'P1', supplier_id: 'sup1', bill_no: 'PU-1', bill_date: '2026-01-01', created_at: '2026-01-01T10:00:00Z', total_amount: 2000, paid_amount: 2000, deleted_at: null },
      ],
      payments: [],
    });
    expect(out.updates).toEqual([{ table: 'purchases', id: 'P1', initial_paid: 2000 }]);
    expect(out.parties[0]).toMatchObject({ oldBalance: 0, newBalance: 0, difference: 0, status: 'migrated' });
  });

  it('M7: deleted payment triggers needs_review', () => {
    const out = planInitialPaidMigration({
      customers: [{ id: 'c1', opening_balance: 0 }],
      suppliers: [],
      sales: [
        { id: 'S1', customer_id: 'c1', bill_no: 'INV-1', bill_date: '2026-01-01', created_at: '2026-01-01T10:00:00Z', total_amount: 1000, paid_amount: 1000, deleted_at: null },
      ],
      purchases: [],
      payments: [
        { id: 'p1', party_type: 'customer', party_id: 'c1', payment_date: '2026-01-02', created_at: '2026-01-02T10:00:00Z', amount: 1000, deleted_at: '2026-01-03T10:00:00Z' },
      ],
    });
    expect(out.parties[0].status).toBe('needs_review');
    expect(out.parties[0].reasons).toContain('deleted_payments');
    expect(out.updates).toEqual([]);
  });

  it('M8: mixed_state triggers needs_review', () => {
    const out = planInitialPaidMigration({
      customers: [{ id: 'c1', opening_balance: 0 }],
      suppliers: [],
      sales: [
        { id: 'S1', customer_id: 'c1', bill_no: 'INV-1', bill_date: '2026-01-01', created_at: '2026-01-01T10:00:00Z', total_amount: 1000, paid_amount: 500, initial_paid: 500, deleted_at: null },
        { id: 'S2', customer_id: 'c1', bill_no: 'INV-2', bill_date: '2026-01-02', created_at: '2026-01-02T10:00:00Z', total_amount: 1000, paid_amount: 0, deleted_at: null },
      ],
      purchases: [],
      payments: [],
    });
    expect(out.parties[0].status).toBe('needs_review');
    expect(out.parties[0].reasons).toContain('mixed_state');
    expect(out.updates).toEqual([]);
  });

  it('M9: invalid_amounts triggers needs_review', () => {
    const out = planInitialPaidMigration({
      customers: [
        { id: 'c1', opening_balance: 0 },
        { id: 'c2', opening_balance: 0 },
      ],
      suppliers: [],
      sales: [
        { id: 'S1', customer_id: 'c1', bill_no: 'INV-1', bill_date: '2026-01-01', created_at: '2026-01-01T10:00:00Z', total_amount: 1000, paid_amount: 1200, deleted_at: null },
        { id: 'S2', customer_id: 'c2', bill_no: 'INV-2', bill_date: '2026-01-01', created_at: '2026-01-01T10:00:00Z', total_amount: 100.5, paid_amount: 0, deleted_at: null },
      ],
      purchases: [],
      payments: [],
    });
    expect(out.parties.every((p) => p.status === 'needs_review' && p.reasons.includes('invalid_amounts'))).toBe(true);
    expect(out.updates).toEqual([]);
  });

  it('M10: walk-in sale (customer_id null)', () => {
    const out = planInitialPaidMigration({
      customers: [],
      suppliers: [],
      sales: [
        { id: 'W1', customer_id: null, bill_no: 'INV-1', bill_date: '2026-01-01', created_at: '2026-01-01T10:00:00Z', total_amount: 800, paid_amount: 800, deleted_at: null },
      ],
      purchases: [],
      payments: [],
    });
    expect(out.updates).toEqual([{ table: 'sales', id: 'W1', initial_paid: 800 }]);
    expect(out.parties).toEqual([]);
  });

  it('M11: deleted/void sale gets initial_paid = paid_amount and is excluded from pool', () => {
    const out = planInitialPaidMigration({
      customers: [{ id: 'c1', opening_balance: 0 }],
      suppliers: [],
      sales: [
        { id: 'S1', customer_id: 'c1', bill_no: 'INV-1', bill_date: '2026-01-01', created_at: '2026-01-01T10:00:00Z', total_amount: 1000, paid_amount: 1000, deleted_at: null },
        { id: 'S2', customer_id: 'c1', bill_no: 'INV-2', bill_date: '2026-01-02', created_at: '2026-01-02T10:00:00Z', total_amount: 500, paid_amount: 500, deleted_at: '2026-01-02T12:00:00Z' },
      ],
      purchases: [],
      payments: [
        { id: 'p1', party_type: 'customer', party_id: 'c1', payment_date: '2026-01-03', created_at: '2026-01-03T10:00:00Z', amount: 1000, deleted_at: null },
      ],
    });
    expect(out.updates).toEqual([
      { table: 'sales', id: 'S1', initial_paid: 0 },
      { table: 'sales', id: 'S2', initial_paid: 500 },
    ]);
    expect(out.parties[0].newBalance).toBe(0);
  });

  it('M12: idempotence — planning after applying returns 0 updates and already_migrated', () => {
    const sales = [
      { id: 'S1', customer_id: 'c1', bill_no: 'INV-1', bill_date: '2026-01-01', created_at: '2026-01-01T10:00:00Z', total_amount: 1000, paid_amount: 1000, deleted_at: null },
      { id: 'S2', customer_id: 'c1', bill_no: 'INV-2', bill_date: '2026-01-02', created_at: '2026-01-02T10:00:00Z', total_amount: 2000, paid_amount: 1500, deleted_at: null },
      { id: 'S3', customer_id: 'c1', bill_no: 'INV-3', bill_date: '2026-01-03', created_at: '2026-01-03T10:00:00Z', total_amount: 1500, paid_amount: 0, deleted_at: null },
    ];
    const base = {
      customers: [{ id: 'c1', opening_balance: 500 }],
      suppliers: [],
      sales,
      purchases: [],
      payments: [
        { id: 'p1', party_type: 'customer' as const, party_id: 'c1', payment_date: '2026-01-04', created_at: '2026-01-04T10:00:00Z', amount: 2000, deleted_at: null },
        { id: 'p2', party_type: 'customer' as const, party_id: 'c1', payment_date: '2026-01-05', created_at: '2026-01-05T10:00:00Z', amount: 500, deleted_at: null },
      ],
    };
    const first = planInitialPaidMigration(base);
    const byId = new Map(first.updates.map((u) => [u.id, u.initial_paid]));
    const second = planInitialPaidMigration({
      ...base,
      sales: sales.map((s) => ({ ...s, initial_paid: byId.get(s.id) })),
    });
    expect(second.updates).toEqual([]);
    expect(second.parties[0].status).toBe('already_migrated');
  });

  it('M13: ordering uses bill_date first before created_at', () => {
    const out = planInitialPaidMigration({
      customers: [{ id: 'c1', opening_balance: 0 }],
      suppliers: [],
      sales: [
        { id: 'BX', customer_id: 'c1', bill_no: 'INV-X', bill_date: '2026-02-01', created_at: '2026-01-01T10:00:00Z', total_amount: 1000, paid_amount: 1000, deleted_at: null },
        { id: 'BY', customer_id: 'c1', bill_no: 'INV-Y', bill_date: '2026-01-01', created_at: '2026-02-05T10:00:00Z', total_amount: 1000, paid_amount: 1000, deleted_at: null },
      ],
      purchases: [],
      payments: [
        { id: 'p1', party_type: 'customer', party_id: 'c1', payment_date: '2026-02-10', created_at: '2026-02-10T10:00:00Z', amount: 1000, deleted_at: null },
      ],
    });
    expect(out.updates).toEqual([
      { table: 'sales', id: 'BY', initial_paid: 0 },
      { table: 'sales', id: 'BX', initial_paid: 1000 },
    ]);
    expect(out.parties[0]).toMatchObject({ newBalance: 0, oldBalance: 0 });
  });

  it('M14: labels C1 = larger billedTotal, C2 = smaller', () => {
    const out = planInitialPaidMigration({
      customers: [
        { id: 'c_small', opening_balance: 0 },
        { id: 'c_big', opening_balance: 0 },
      ],
      suppliers: [],
      sales: [
        { id: 'S1', customer_id: 'c_small', bill_no: 'INV-1', bill_date: '2026-01-01', created_at: '2026-01-01T10:00:00Z', total_amount: 500, paid_amount: 0, deleted_at: null },
        { id: 'S2', customer_id: 'c_big', bill_no: 'INV-2', bill_date: '2026-01-01', created_at: '2026-01-01T10:00:00Z', total_amount: 5000, paid_amount: 0, deleted_at: null },
      ],
      purchases: [],
      payments: [],
    });
    expect(out.parties[0]).toMatchObject({ id: 'c_big', label: 'C1' });
    expect(out.parties[1]).toMatchObject({ id: 'c_small', label: 'C2' });
  });
});
