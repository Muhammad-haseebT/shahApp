// @vitest-environment jsdom
import 'fake-indexeddb/auto';
import { describe, it, expect, vi, afterEach, beforeEach } from 'vitest';
import { render, screen, fireEvent, waitFor, cleanup } from '@testing-library/react';
import { db } from '../../db/database';
import { MONEY_V2_DONE_KEY } from '../../db/preUpgradeGate';
import { UpgradeGate, defaultRunUpgradeAndMigrate } from '../UpgradeGate';

describe('Step 2f (A2) — UpgradeGate needs_review marker lifecycle', () => {
  beforeEach(async () => {
    db.close();
    await db.delete();
  });

  afterEach(() => {
    cleanup();
    vi.restoreAllMocks();
  });

  it('A2-ui: migration with healthCheck error stores needs_review; writes done only when user ticks and clicks Open app', async () => {
    await db.open();
    const now = '2026-12-01T10:00:00.000Z';
    // Create a bill with an error-severity health issue (negative total_amount or initial_paid > total)
    await db.customers.add({
      id: 'c1',
      business_id: 'biz-1',
      name: 'Cust 1',
      phone: '0300-0000001',
      address: 'Addr',
      opening_balance: 0,
      notes: '',
      status: 'active',
      created_by: 'u1',
      created_at: now,
      updated_at: now,
      deleted_at: null,
      sync_status: 'synced',
    });
    await db.sales.add({
      id: 's-bad',
      business_id: 'biz-1',
      bill_no: 'INV-1',
      customer_id: 'c1',
      customer_name: 'Cust 1',
      bill_date: '2026-12-01',
      due_date: '2026-12-08',
      total_amount: 500,
      discount_amount: 0,
      paid_amount: 900,
      initial_paid: 900, // out of range -> severity: 'error'
      balance_amount: -400,
      status: 'paid',
      notes: '',
      created_by: 'u1',
      created_at: now,
      updated_at: now,
      deleted_at: null,
      sync_status: 'synced',
    });

    const summary = await defaultRunUpgradeAndMigrate();
    expect(summary.healthCheck?.issues.some((i) => i.severity === 'error')).toBe(true);
    expect((await db.sync_meta.get(MONEY_V2_DONE_KEY))?.value).toBe('needs_review');

    const inspectFn = vi.fn().mockResolvedValue({
      exists: true,
      rawVersion: 100,
      dexieVersion: 10,
      needsUpgrade: true,
      targetDexieVersion: 10,
    });
    const exportFn = vi.fn().mockResolvedValue('{"tables":{}}');
    const runUpgradeAndMigrateFn = vi.fn().mockResolvedValue(summary);

    render(
      <UpgradeGate
        forceInspect
        inspectFn={inspectFn}
        exportFn={exportFn}
        runUpgradeAndMigrateFn={runUpgradeAndMigrateFn}
      >
        <div>APP_READY</div>
      </UpgradeGate>,
    );

    fireEvent.click(await screen.findByRole('button', { name: /Download backup/i }));
    const cb = screen.getByRole('checkbox') as HTMLInputElement;
    await waitFor(() => expect(cb.disabled).toBe(false));
    fireEvent.click(cb);
    fireEvent.click(screen.getByRole('button', { name: /Continue update/i }));

    await screen.findByText(/Check needed/i);
    expect((await db.sync_meta.get(MONEY_V2_DONE_KEY))?.value).toBe('needs_review');

    const tick = screen.getByLabelText(/I saved the report, continue anyway/i);
    fireEvent.click(tick);
    fireEvent.click(screen.getByRole('button', { name: /Open app/i }));

    await screen.findByText('APP_READY');
    await waitFor(async () => {
      expect((await db.sync_meta.get(MONEY_V2_DONE_KEY))?.value).toBe('done');
    });
  });
});
