import { describe, it, expect } from 'vitest';
import { formatDataHealthSummary, runDataHealthCheck, type DataHealthBill, type DataHealthPayment } from '../dataHealth';

describe('Step 2a — Data health check (DH1-DH12)', () => {
  it('DH1: healthy fixture returns ok:true, empty issues, exact checked counts', () => {
    const res = runDataHealthCheck({
      customers: [{ id: 'c1', opening_balance: 0 }],
      suppliers: [],
      sales: [
        { id: 'S1', customer_id: 'c1', bill_no: 'INV-1', bill_date: '2026-01-01', created_at: '2026-01-01T10:00:00Z', total_amount: 1000, initial_paid: 0, paid_amount: 1000, balance_amount: 0, status: 'paid', deleted_at: null },
        { id: 'S2', customer_id: 'c1', bill_no: 'INV-2', bill_date: '2026-01-02', created_at: '2026-01-02T10:00:00Z', total_amount: 500, initial_paid: 0, paid_amount: 0, balance_amount: 500, status: 'unpaid', deleted_at: null },
      ],
      purchases: [],
      payments: [
        { id: 'p1', party_type: 'customer', party_id: 'c1', amount: 1000, deleted_at: null },
      ],
      appSettings: [],
    });
    expect(res.ok).toBe(true);
    expect(res.issues).toEqual([]);
    expect(res.checked).toEqual({ parties: 1, bills: 2, payments: 1 });
  });

  it('DH2: missing initial_paid -> error', () => {
    const res = runDataHealthCheck({
      customers: [{ id: 'c1', opening_balance: 0 }],
      suppliers: [],
      sales: [
        { id: 'S1', customer_id: 'c1', bill_no: 'INV-1', bill_date: '2026-01-01', created_at: '2026-01-01T10:00:00Z', total_amount: 1000, paid_amount: 0, balance_amount: 1000, status: 'unpaid', deleted_at: null },
      ],
      purchases: [],
      payments: [],
      appSettings: [],
    });
    expect(res.ok).toBe(false);
    expect(res.issues[0]).toMatchObject({ code: 'missing_initial_paid', severity: 'error' });
  });

  it('DH3: initial_paid out of range or non-integer total -> initial_paid_out_of_range', () => {
    const res = runDataHealthCheck({
      customers: [{ id: 'c1', opening_balance: 0 }],
      suppliers: [],
      sales: [
        { id: 'S1', customer_id: 'c1', bill_no: 'INV-1', bill_date: '2026-01-01', created_at: '2026-01-01T10:00:00Z', total_amount: 100, initial_paid: 150, paid_amount: 150, balance_amount: -50, status: 'paid', deleted_at: null },
        { id: 'S2', customer_id: 'c1', bill_no: 'INV-2', bill_date: '2026-01-02', created_at: '2026-01-02T10:00:00Z', total_amount: 100.5, initial_paid: 0, paid_amount: 0, balance_amount: 100.5, status: 'unpaid', deleted_at: null },
      ],
      purchases: [],
      payments: [],
      appSettings: [],
    });
    expect(res.ok).toBe(false);
    expect(res.issues.filter((i) => i.code === 'initial_paid_out_of_range')).toHaveLength(2);
  });

  it('DH4: stale bill cache is warning only (ok stays true unless error exists)', () => {
    const res = runDataHealthCheck({
      customers: [{ id: 'c1', opening_balance: 0 }],
      suppliers: [],
      sales: [
        { id: 'S1', customer_id: 'c1', bill_no: 'INV-1', bill_date: '2026-01-01', created_at: '2026-01-01T10:00:00Z', total_amount: 1000, initial_paid: 0, paid_amount: 1000, balance_amount: 0, status: 'paid', deleted_at: null },
        { id: 'S2', customer_id: 'c1', bill_no: 'INV-2', bill_date: '2026-01-02', created_at: '2026-01-02T10:00:00Z', total_amount: 500, initial_paid: 0, paid_amount: 500, balance_amount: 0, status: 'paid', deleted_at: null },
      ],
      purchases: [],
      payments: [{ id: 'p1', party_type: 'customer', party_id: 'c1', amount: 1000, deleted_at: null }],
      appSettings: [],
    });
    expect(res.ok).toBe(true);
    expect(res.issues).toHaveLength(1);
    expect(res.issues[0]).toMatchObject({ code: 'stale_bill_cache', severity: 'warning', ref: 'INV-2' });
  });

  it('DH5: duplicate_bill_no on live sales only (sale+purchase or deleted is ok)', () => {
    const res = runDataHealthCheck({
      customers: [{ id: 'c1', opening_balance: 0 }],
      suppliers: [{ id: 'sup1', opening_balance: 0 }],
      sales: [
        { id: 'S1', customer_id: 'c1', bill_no: 'INV-0001', bill_date: '2026-01-01', created_at: '2026-01-01T10:00:00Z', total_amount: 100, initial_paid: 0, paid_amount: 0, balance_amount: 100, status: 'unpaid', deleted_at: null },
        { id: 'S2', customer_id: 'c1', bill_no: 'INV-0001', bill_date: '2026-01-02', created_at: '2026-01-02T10:00:00Z', total_amount: 100, initial_paid: 0, paid_amount: 0, balance_amount: 100, status: 'unpaid', deleted_at: null },
        { id: 'S3', customer_id: 'c1', bill_no: 'INV-0002', bill_date: '2026-01-03', created_at: '2026-01-03T10:00:00Z', total_amount: 100, initial_paid: 0, paid_amount: 0, balance_amount: 100, status: 'unpaid', deleted_at: '2026-01-04T00:00:00Z' },
      ],
      purchases: [
        { id: 'P1', supplier_id: 'sup1', bill_no: 'INV-0001', bill_date: '2026-01-01', created_at: '2026-01-01T10:00:00Z', total_amount: 100, initial_paid: 0, paid_amount: 0, balance_amount: 100, status: 'unpaid', deleted_at: null },
      ],
      payments: [],
      appSettings: [],
    });
    expect(res.issues.filter((i) => i.code === 'duplicate_bill_no')).toHaveLength(1);
    expect(res.issues[0].ref).toBe('INV-0001');
  });

  it('DH6: duplicate active app_settings key -> warning; active + deleted -> ok', () => {
    const res = runDataHealthCheck({
      customers: [],
      suppliers: [],
      sales: [],
      purchases: [],
      payments: [],
      appSettings: [
        { id: '1', key: 'k1', value: 1, business_id: 'b1', deleted_at: null },
        { id: '2', key: 'k1', value: 2, business_id: 'b1', deleted_at: null },
        { id: '3', key: 'k2', value: 1, business_id: 'b1', deleted_at: null },
        { id: '4', key: 'k2', value: 2, business_id: 'b1', deleted_at: '2026-01-01T00:00:00Z' },
      ],
    });
    expect(res.ok).toBe(true);
    expect(res.issues).toHaveLength(1);
    expect(res.issues[0]).toMatchObject({ code: 'duplicate_setting_key', severity: 'warning', ref: 'k1' });
  });

  it('DH7: orphan_bill', () => {
    const res = runDataHealthCheck({
      customers: [],
      suppliers: [],
      sales: [
        { id: 'S1', customer_id: 'ghost', bill_no: 'INV-9', bill_date: '2026-01-01', created_at: '2026-01-01T10:00:00Z', total_amount: 100, initial_paid: 0, paid_amount: 0, balance_amount: 100, status: 'unpaid', deleted_at: null },
      ],
      purchases: [],
      payments: [],
      appSettings: [],
    });
    expect(res.ok).toBe(false);
    expect(res.issues.map((i) => i.code)).toContain('orphan_bill');
  });

  it('DH8: negative_payment', () => {
    const res = runDataHealthCheck({
      customers: [],
      suppliers: [],
      sales: [],
      purchases: [],
      payments: [
        { id: 'p1', party_type: 'customer', party_id: 'ghost', amount: -5, deleted_at: null },
      ],
      appSettings: [],
    });
    expect(res.ok).toBe(false);
    expect(res.issues.map((i) => i.code)).toContain('negative_payment');
  });

  it('DH9: payment_allocation_opening policy last vs first via invoice_settings', () => {
    const lastStyle = runDataHealthCheck({
      customers: [{ id: 'c1', opening_balance: 1000 }],
      suppliers: [],
      sales: [
        { id: 'B1', customer_id: 'c1', bill_no: 'INV-1', bill_date: '2026-02-01', created_at: '2026-02-01T10:00:00Z', total_amount: 2000, initial_paid: 0, paid_amount: 1500, balance_amount: 500, status: 'partial', deleted_at: null },
      ],
      purchases: [],
      payments: [{ id: 'p1', party_type: 'customer', party_id: 'c1', amount: 1500, deleted_at: null }],
      appSettings: [],
    });
    expect(lastStyle.ok).toBe(true);
    expect(lastStyle.issues).toEqual([]);

    const firstHealthy = runDataHealthCheck({
      customers: [{ id: 'c1', opening_balance: 1000 }],
      suppliers: [],
      sales: [
        { id: 'B1', customer_id: 'c1', bill_no: 'INV-1', bill_date: '2026-02-01', created_at: '2026-02-01T10:00:00Z', total_amount: 2000, initial_paid: 0, paid_amount: 500, balance_amount: 1500, status: 'partial', deleted_at: null },
      ],
      purchases: [],
      payments: [{ id: 'p1', party_type: 'customer', party_id: 'c1', amount: 1500, deleted_at: null }],
      appSettings: [{ id: 's1', key: 'invoice_settings', business_id: 'b1', value: { payment_allocation_opening: 'first' }, deleted_at: null }],
    });
    expect(firstHealthy.ok).toBe(true);
    expect(firstHealthy.issues).toEqual([]);

    const firstWithLastStored = runDataHealthCheck({
      customers: [{ id: 'c1', opening_balance: 1000 }],
      suppliers: [],
      sales: [
        { id: 'B1', customer_id: 'c1', bill_no: 'INV-1', bill_date: '2026-02-01', created_at: '2026-02-01T10:00:00Z', total_amount: 2000, initial_paid: 0, paid_amount: 1500, balance_amount: 500, status: 'partial', deleted_at: null },
      ],
      purchases: [],
      payments: [{ id: 'p1', party_type: 'customer', party_id: 'c1', amount: 1500, deleted_at: null }],
      appSettings: [{ id: 's1', key: 'invoice_settings', business_id: 'b1', value: { payment_allocation_opening: 'first' }, deleted_at: null }],
    });
    expect(firstWithLastStored.issues).toHaveLength(1);
    expect(firstWithLastStored.issues[0].code).toBe('stale_bill_cache');

    const lastWithFirstStored = runDataHealthCheck({
      customers: [{ id: 'c1', opening_balance: 1000 }],
      suppliers: [],
      sales: [
        { id: 'B1', customer_id: 'c1', bill_no: 'INV-1', bill_date: '2026-02-01', created_at: '2026-02-01T10:00:00Z', total_amount: 2000, initial_paid: 0, paid_amount: 500, balance_amount: 1500, status: 'partial', deleted_at: null },
      ],
      purchases: [],
      payments: [{ id: 'p1', party_type: 'customer', party_id: 'c1', amount: 1500, deleted_at: null }],
      appSettings: [{ id: 's1', key: 'invoice_settings', business_id: 'b1', value: { payment_allocation_opening: 'last' }, deleted_at: null }],
    });
    expect(lastWithFirstStored.issues).toHaveLength(1);
    expect(lastWithFirstStored.issues[0].code).toBe('stale_bill_cache');
  });

  it('DH10: party_total_identity holds under both policies', () => {
    const res = runDataHealthCheck({
      customers: [{ id: 'c1', opening_balance: 1000 }],
      suppliers: [],
      sales: [
        { id: 'B1', customer_id: 'c1', bill_no: 'INV-1', bill_date: '2026-02-01', created_at: '2026-02-01T10:00:00Z', total_amount: 2000, initial_paid: 0, paid_amount: 500, balance_amount: 1500, status: 'partial', deleted_at: null },
      ],
      purchases: [],
      payments: [{ id: 'p1', party_type: 'customer', party_id: 'c1', amount: 1500, deleted_at: null }],
      appSettings: [{ id: 's1', key: 'invoice_settings', business_id: 'b1', value: { payment_allocation_opening: 'first' }, deleted_at: null }],
    });
    expect(res.issues.filter((i) => i.code === 'party_total_identity')).toEqual([]);
  });

  it('DH13: invoice_settings row says first and stored values are first -> issues []', () => {
    const res = runDataHealthCheck({
      customers: [{ id: 'c1', opening_balance: 1000 }],
      suppliers: [],
      sales: [
        { id: 'B1', customer_id: 'c1', bill_no: 'INV-1', bill_date: '2026-02-01', created_at: '2026-02-01T10:00:00Z', total_amount: 2000, initial_paid: 0, paid_amount: 500, balance_amount: 1500, status: 'partial', deleted_at: null },
      ],
      purchases: [],
      payments: [{ id: 'p1', party_type: 'customer', party_id: 'c1', amount: 1500, deleted_at: null }],
      appSettings: [{ id: 's1', key: 'invoice_settings', business_id: 'b1', value: JSON.stringify({ payment_allocation_opening: 'first' }), deleted_at: null }],
    });
    expect(res.issues).toEqual([]);
  });

  it('DH14: invoice_settings with garbled/non-object value falls back to last without throwing', () => {
    const res = runDataHealthCheck({
      customers: [{ id: 'c1', opening_balance: 1000 }],
      suppliers: [],
      sales: [
        { id: 'B1', customer_id: 'c1', bill_no: 'INV-1', bill_date: '2026-02-01', created_at: '2026-02-01T10:00:00Z', total_amount: 2000, initial_paid: 0, paid_amount: 1500, balance_amount: 500, status: 'partial', deleted_at: null },
      ],
      purchases: [],
      payments: [{ id: 'p1', party_type: 'customer', party_id: 'c1', amount: 1500, deleted_at: null }],
      appSettings: [{ id: 's1', key: 'invoice_settings', business_id: 'b1', value: 12345, deleted_at: null }],
    });
    expect(res.issues).toEqual([]);
  });

  it('DH15: invoice_settings (last) wins over bare payment_allocation_opening (first)', () => {
    const res = runDataHealthCheck({
      customers: [{ id: 'c1', opening_balance: 1000 }],
      suppliers: [],
      sales: [
        { id: 'B1', customer_id: 'c1', bill_no: 'INV-1', bill_date: '2026-02-01', created_at: '2026-02-01T10:00:00Z', total_amount: 2000, initial_paid: 0, paid_amount: 1500, balance_amount: 500, status: 'partial', deleted_at: null },
      ],
      purchases: [],
      payments: [{ id: 'p1', party_type: 'customer', party_id: 'c1', amount: 1500, deleted_at: null }],
      appSettings: [
        { id: 's1', key: 'invoice_settings', business_id: 'b1', value: { payment_allocation_opening: 'last' }, deleted_at: null },
        { id: 's2', key: 'payment_allocation_opening', business_id: 'b1', value: 'first', deleted_at: null },
      ],
    });
    expect(res.issues).toEqual([]);
  });

  it('DH16: two active invoice_settings rows -> newest updated_at wins', () => {
    const res = runDataHealthCheck({
      customers: [{ id: 'c1', opening_balance: 1000 }],
      suppliers: [],
      sales: [
        { id: 'B1', customer_id: 'c1', bill_no: 'INV-1', bill_date: '2026-02-01', created_at: '2026-02-01T10:00:00Z', total_amount: 2000, initial_paid: 0, paid_amount: 500, balance_amount: 1500, status: 'partial', deleted_at: null },
      ],
      purchases: [],
      payments: [{ id: 'p1', party_type: 'customer', party_id: 'c1', amount: 1500, deleted_at: null }],
      appSettings: [
        { id: 's1', key: 'invoice_settings', business_id: 'b1', value: { payment_allocation_opening: 'last' }, updated_at: '2026-12-01T10:00:00Z', deleted_at: null },
        { id: 's2', key: 'invoice_settings', business_id: 'b1', value: { payment_allocation_opening: 'first' }, updated_at: '2026-12-02T10:00:00Z', deleted_at: null },
      ],
    });
    expect(res.issues.filter((i) => i.code !== 'duplicate_setting_key')).toEqual([]);
  });

  it('DH11: 15,000 bills across 50 parties + 40,000 payments under 1500 ms', () => {
    const customers = Array.from({ length: 50 }, (_, i) => ({ id: `c${i}`, opening_balance: 0 }));
    const sales: DataHealthBill[] = [];
    for (let i = 0; i < 15000; i++) {
      const cIdx = i % 50;
      sales.push({
        id: `s${i}`,
        customer_id: `c${cIdx}`,
        bill_no: `INV-${i}`,
        bill_date: '2026-11-01',
        created_at: `2026-11-01T10:00:${String(i % 60).padStart(2, '0')}Z`,
        total_amount: 100,
        initial_paid: 0,
        paid_amount: 100,
        balance_amount: 0,
        status: 'paid',
        deleted_at: null,
      });
    }
    const payments: DataHealthPayment[] = [];
    for (let i = 0; i < 40000; i++) {
      payments.push({
        id: `p${i}`,
        party_type: 'customer',
        party_id: `c${i % 50}`,
        amount: 37,
        deleted_at: null,
      });
    }
    const t0 = performance.now();
    const res = runDataHealthCheck({
      customers,
      suppliers: [],
      sales,
      purchases: [],
      payments,
      appSettings: [],
    });
    const elapsed = performance.now() - t0;
    console.log(`DH11 elapsed: ${elapsed.toFixed(1)} ms`);
    expect(elapsed).toBeLessThan(1500);
    expect(res.checked.bills).toBe(15000);
    expect(res.checked.payments).toBe(40000);
  });

  it('DH12: formatDataHealthSummary view-model returns green on ok and issue count on failure', () => {
    const okSummary = formatDataHealthSummary({
      ok: true,
      issues: [],
      checked: { parties: 2, bills: 3, payments: 1 },
    });
    expect(okSummary).toEqual({
      tone: 'green',
      headline: 'All checks passed (2 parties, 3 bills, 1 payments)',
    });

    const failSummary = formatDataHealthSummary({
      ok: false,
      issues: [{ code: 'missing_initial_paid', severity: 'error', ref: 'INV-1', detail: 'missing' }],
      checked: { parties: 1, bills: 1, payments: 0 },
    });
    expect(failSummary).toEqual({
      tone: 'red',
      headline: 'Health check: 1 issue',
    });
  });
});
