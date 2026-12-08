import { describe, it, expect } from 'vitest';
import { buildPartyStatement } from '../statementBuilder';

describe('Step 1b — Statement Credits (V2)', () => {
  it('ST1 prior side has no Math.max', () => {
    const stmt = buildPartyStatement({
      party_type: 'customer',
      party_name: 'Cust ST1',
      party_phone: '0300-0000000',
      opening_balance: 1000,
      start_date: '2026-11-10',
      end_date: '2026-11-20',
      bills: [
        { id: 'b1', bill_no: 'INV-0001', bill_date: '2026-11-05', total_amount: 3000, paid_amount: 1000, initial_paid: 1000, created_at: '2026-11-05T10:00:00Z' },
        { id: 'b2', bill_no: 'INV-0002', bill_date: '2026-11-12', total_amount: 2000, paid_amount: 0, initial_paid: 0, created_at: '2026-11-12T10:00:00Z' },
      ],
      payments: [
        { id: 'p1', payment_date: '2026-11-06', amount: 1500, method: 'cash', created_at: '2026-11-06T10:00:00Z' },
        { id: 'p2', payment_date: '2026-11-15', amount: 500, method: 'cash', created_at: '2026-11-15T10:00:00Z' },
      ],
    });
    expect(stmt.period_opening_balance).toBe(1500);
    expect(stmt.closing_balance).toBe(3000);
    expect(stmt.rows[0].debit).toBe(2000);
    expect(stmt.rows[0].credit).toBe(0);
    expect(stmt.rows[1].credit).toBe(500);
  });

  it('ST2 bill credit and payment credit both appear once', () => {
    const stmt = buildPartyStatement({
      party_type: 'customer',
      party_name: 'Cust ST2',
      party_phone: '0300-0000000',
      opening_balance: 0,
      start_date: '2026-11-01',
      end_date: '2026-11-30',
      bills: [
        { id: 'b1', bill_no: 'INV-0001', bill_date: '2026-11-05', total_amount: 4000, paid_amount: 2500, initial_paid: 1000, created_at: '2026-11-05T10:00:00Z' },
      ],
      payments: [
        { id: 'p1', payment_date: '2026-11-10', amount: 1500, method: 'cash', created_at: '2026-11-10T10:00:00Z' },
      ],
    });
    expect(stmt.rows[0].debit).toBe(4000);
    expect(stmt.rows[0].credit).toBe(1000);
    expect(stmt.rows[1].credit).toBe(1500);
    expect(stmt.closing_balance).toBe(1500);
  });

  it('ST3 overpayment', () => {
    const stmt = buildPartyStatement({
      party_type: 'customer',
      party_name: 'Cust ST3',
      party_phone: '0300-0000000',
      opening_balance: 0,
      start_date: '2026-11-01',
      end_date: '2026-11-30',
      bills: [
        { id: 'b1', bill_no: 'INV-0001', bill_date: '2026-11-05', total_amount: 3000, paid_amount: 3000, initial_paid: 3000, created_at: '2026-11-05T10:00:00Z' },
      ],
      payments: [
        { id: 'p1', payment_date: '2026-11-10', amount: 12000, method: 'cash', created_at: '2026-11-10T10:00:00Z' },
      ],
    });
    expect(stmt.closing_balance).toBe(-12000);
  });

  it('ST4 supplier mirror of ST2', () => {
    const stmt = buildPartyStatement({
      party_type: 'supplier',
      party_name: 'Sup ST4',
      party_phone: '0300-0000000',
      opening_balance: 0,
      start_date: '2026-11-01',
      end_date: '2026-11-30',
      bills: [
        { id: 'b1', bill_no: 'PU-0001', bill_date: '2026-11-05', total_amount: 4000, paid_amount: 2500, initial_paid: 1000, created_at: '2026-11-05T10:00:00Z' },
      ],
      payments: [
        { id: 'p1', payment_date: '2026-11-10', amount: 1500, method: 'cash', created_at: '2026-11-10T10:00:00Z' },
      ],
    });
    expect(stmt.rows[0].debit).toBe(4000);
    expect(stmt.rows[0].credit).toBe(1000);
    expect(stmt.rows[1].credit).toBe(1500);
    expect(stmt.closing_balance).toBe(1500);
  });

  it('ST5 deleted payment and void bill are ignored', () => {
    const stmt = buildPartyStatement({
      party_type: 'customer',
      party_name: 'Cust ST5',
      party_phone: '0300-0000000',
      opening_balance: 0,
      start_date: '2026-11-01',
      end_date: '2026-11-30',
      bills: [
        { id: 'b1', bill_no: 'INV-0001', bill_date: '2026-11-05', total_amount: 1000, paid_amount: 0, initial_paid: 0, created_at: '2026-11-05T10:00:00Z' },
        { id: 'b2', bill_no: 'INV-0002', bill_date: '2026-11-06', total_amount: 700, paid_amount: 0, initial_paid: 0, is_void: true, created_at: '2026-11-06T10:00:00Z' },
      ],
      payments: [
        { id: 'p1', payment_date: '2026-11-07', amount: 300, method: 'cash', is_deleted: true, created_at: '2026-11-07T10:00:00Z' },
        { id: 'p2', payment_date: '2026-11-08', amount: 200, method: 'cash', created_at: '2026-11-08T10:00:00Z' },
      ],
    });
    expect(stmt.closing_balance).toBe(800);
    const debitRows = stmt.rows.filter((r) => r.debit > 0);
    expect(debitRows).toHaveLength(1);
    expect(debitRows[0].ref).toBe('INV-0001');
  });

  it('ST6 full-range statement last running balance equals opening + sum(non-void totals) - sum(initial_paid) - sum(live payments)', () => {
    const stmt = buildPartyStatement({
      party_type: 'customer',
      party_name: 'Cust ST6',
      party_phone: '0300-0000000',
      opening_balance: 2000,
      start_date: '2000-01-01',
      end_date: '2100-12-31',
      bills: [
        { id: 'b1', bill_no: 'INV-0001', bill_date: '2026-11-01', total_amount: 4000, paid_amount: 0, initial_paid: 0, created_at: '2026-11-01T10:00:00Z' },
        { id: 'b2', bill_no: 'INV-0002', bill_date: '2026-11-02', total_amount: 3000, paid_amount: 1000, initial_paid: 1000, created_at: '2026-11-02T10:00:00Z' },
        { id: 'b3', bill_no: 'INV-0003', bill_date: '2026-11-03', total_amount: 500, paid_amount: 500, initial_paid: 500, created_at: '2026-11-03T10:00:00Z' },
      ],
      payments: [
        { id: 'p1', payment_date: '2026-11-04', amount: 1500, method: 'cash', created_at: '2026-11-04T10:00:00Z' },
        { id: 'p2', payment_date: '2026-11-05', amount: 2500, method: 'cash', created_at: '2026-11-05T10:00:00Z' },
      ],
    });
    expect(stmt.closing_balance).toBe(4000);
    expect(stmt.rows[stmt.rows.length - 1].running_balance).toBe(4000);
  });
});
