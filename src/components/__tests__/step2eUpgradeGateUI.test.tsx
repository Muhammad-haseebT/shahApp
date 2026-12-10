// @vitest-environment jsdom
import { describe, it, expect, vi, afterEach } from 'vitest';
import { render, screen, fireEvent, waitFor, cleanup } from '@testing-library/react';
import { UpgradeGate } from '../UpgradeGate';

const legacyInspection = {
  exists: true,
  rawVersion: 80,
  dexieVersion: 8,
  needsUpgrade: true,
  targetDexieVersion: 10,
};

function makeVerification(healthErrors = 0) {
  return {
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
    missingAfter: { sales: 0, purchases: 0 },
    partyNames: {},
    dedupeReport: [],
    healthCheck: {
      ok: healthErrors === 0,
      checkedAt: '2026-12-10T10:00:00.000Z',
      issues:
        healthErrors > 0
          ? [
              {
                code: 'party_total_identity' as const,
                severity: 'error' as const,
                partyType: 'customer' as const,
                partyId: 'c1',
                message: 'Mismatch on c1',
              },
            ]
          : [],
    },
  };
}

describe('Step 2e (F6, F7) — UpgradeGate verification errors & retry flows', () => {
  afterEach(() => {
    cleanup();
    vi.restoreAllMocks();
  });

  it('F6: healthCheck severity=error counts as issue, hides green banner, requires report tick & offers Download report', async () => {
    const inspectFn = vi.fn().mockResolvedValue(legacyInspection);
    const exportFn = vi.fn().mockResolvedValue('{"tables":{}}');
    const runUpgradeAndMigrateFn = vi.fn().mockResolvedValue(makeVerification(1));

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
    const checkbox = screen.getByRole('checkbox') as HTMLInputElement;
    await waitFor(() => expect(checkbox.disabled).toBe(false));
    fireEvent.click(checkbox);
    fireEvent.click(screen.getByRole('button', { name: /Continue update/i }));

    await screen.findByText(/Check needed/i);
    expect(screen.queryByText(/All balances match/i)).toBeNull();

    const openBtn = screen.getByRole('button', { name: /Open app/i }) as HTMLButtonElement;
    expect(openBtn.disabled).toBe(true);
    expect(screen.getByRole('button', { name: /Download report/i })).toBeTruthy();

    const reportTick = screen.getByLabelText(/I saved the report, continue anyway/i) as HTMLInputElement;
    fireEvent.click(reportTick);
    expect(openBtn.disabled).toBe(false);
    fireEvent.click(openBtn);
    expect(screen.getByText('APP_READY')).toBeTruthy();
  });

  it('F7-a: export failure shows error and Retry button; retrying succeeds, shows filename/Downloads & Download again', async () => {
    const inspectFn = vi.fn().mockResolvedValue(legacyInspection);
    const exportFn = vi
      .fn()
      .mockRejectedValueOnce(new Error('Export I/O failed'))
      .mockResolvedValueOnce('{"tables":{}}');

    render(
      <UpgradeGate forceInspect inspectFn={inspectFn} exportFn={exportFn}>
        <div>APP_READY</div>
      </UpgradeGate>,
    );

    fireEvent.click(await screen.findByRole('button', { name: /Download backup/i }));
    await screen.findByText(/Export I\/O failed/i);

    const retryBtn = screen.getByRole('button', { name: /Retry/i });
    fireEvent.click(retryBtn);

    await screen.findByText(/Downloads/i);
    expect(screen.getByText(/egg_khata_backup_.*\.json/i)).toBeTruthy();
    expect(screen.getByRole('button', { name: /Download again/i })).toBeTruthy();
    expect(screen.queryByText(/skip backup/i)).toBeNull();
  });

  it('F7-b: migration failure shows error screen with Retry button; retrying recovers', async () => {
    const inspectFn = vi.fn().mockResolvedValue(legacyInspection);
    const exportFn = vi.fn().mockResolvedValue('{"tables":{}}');
    const runUpgradeAndMigrateFn = vi
      .fn()
      .mockRejectedValueOnce(new Error('Migration crashed'))
      .mockResolvedValueOnce(makeVerification(0));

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
    const checkbox = screen.getByRole('checkbox') as HTMLInputElement;
    await waitFor(() => expect(checkbox.disabled).toBe(false));
    fireEvent.click(checkbox);
    fireEvent.click(screen.getByRole('button', { name: /Continue update/i }));

    await screen.findByText(/Migration crashed/i);
    const retryBtn = screen.getByRole('button', { name: /Retry/i });
    fireEvent.click(retryBtn);

    const continueBtn = await screen.findByRole('button', { name: /Continue update/i });
    fireEvent.click(continueBtn);
    await screen.findByText(/Update complete/i);
  });
});
