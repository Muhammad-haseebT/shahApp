// @vitest-environment jsdom
import 'fake-indexeddb/auto';
import { describe, it, expect, vi, afterEach, beforeEach } from 'vitest';
import { render, screen, fireEvent, waitFor, cleanup } from '@testing-library/react';
import { db } from '../../db/database';
import { inspectLegacyDatabase, MONEY_V2_DONE_KEY } from '../../db/preUpgradeGate';
import { UpgradeGate } from '../UpgradeGate';

describe('Step 2g (FIX 1) — Open app keeps needs_review when missing.sales/purchases > 0', () => {
  beforeEach(async () => {
    db.close();
    await db.delete();
  });

  afterEach(() => {
    cleanup();
    vi.restoreAllMocks();
  });

  it('FIX 1: 1 live bill still missing initial_paid -> tick, Open app -> marker stays needs_review -> inspectLegacyDatabase().needsUpgrade is true', async () => {
    await db.open();
    const now = '2026-12-01T10:00:00.000Z';
    await db.sales.add({
      id: 's-miss',
      business_id: 'biz-1',
      bill_no: 'INV-1',
      customer_id: 'c1',
      customer_name: 'Cust 1',
      bill_date: '2026-12-01',
      due_date: '2026-12-08',
      total_amount: 1000,
      discount_amount: 0,
      paid_amount: 0,
      balance_amount: 1000,
      status: 'unpaid',
      notes: '',
      created_by: 'u1',
      created_at: now,
      updated_at: now,
      deleted_at: null,
      sync_status: 'synced',
    });
    await db.sync_meta.put({ key: MONEY_V2_DONE_KEY, value: 'needs_review' });

    const inspectFn = vi.fn().mockResolvedValue({
      exists: true,
      rawVersion: 100,
      dexieVersion: 10,
      needsUpgrade: true,
      targetDexieVersion: 10,
    });
    const exportFn = vi.fn().mockResolvedValue('{"tables":{}}');
    const runUpgradeAndMigrateFn = vi.fn().mockResolvedValue({
      result: {
        parties: [],
        orphans: [],
        skipped: [],
        summary: {
          totalParties: 0,
          migrated: 0,
          already_migrated: 0,
          needs_review: 0,
          appliedUpdates: 0,
          orphans: 0,
          skipped: 0,
        },
        walkInUpdates: 0,
      },
      missingAfter: { sales: 1, purchases: 0 },
      partyNames: {},
      dedupeReport: [],
      healthCheck: {
        ok: true,
        checkedAt: now,
        issues: [],
      },
    });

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
    fireEvent.click(screen.getByLabelText(/I saved the report, continue anyway/i));
    fireEvent.click(screen.getByRole('button', { name: /Open app/i }));

    await screen.findByText('APP_READY');
    // Marker must remain needs_review (never 'done')
    await waitFor(async () => {
      expect((await db.sync_meta.get(MONEY_V2_DONE_KEY))?.value).toBe('needs_review');
    });

    db.close();
    const nextInspect = await inspectLegacyDatabase();
    expect(nextInspect.needsUpgrade).toBe(true);
  });
});
