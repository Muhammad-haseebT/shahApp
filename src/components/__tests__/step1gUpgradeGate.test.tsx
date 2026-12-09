// @vitest-environment jsdom
import { describe, it, expect, vi, afterEach } from 'vitest';
import { render, screen, fireEvent, waitFor, cleanup } from '@testing-library/react';
import { UpgradeGate } from '../UpgradeGate';
import * as syncModule from '../../sync';

vi.mock('../../components/PwaUpdatePrompt', () => ({ PwaUpdatePrompt: () => null }));
vi.mock('../../routes/AppRouter', () => ({ AppRouter: () => <div>APP_ROUTER</div> }));

describe('Step 1g — UpgradeGate component & start order (G8, G9)', () => {
  afterEach(() => {
    cleanup();
    vi.restoreAllMocks();
  });

  it('G8: backup_required -> download -> checkbox -> Continue enabled -> verification -> Open app', async () => {
    const inspectFn = vi.fn().mockResolvedValue({
      exists: true,
      rawVersion: 80,
      dexieVersion: 8,
      needsUpgrade: true,
      targetDexieVersion: 10,
    });
    const exportFn = vi.fn().mockResolvedValue('{"tables":{}}');
    const runUpgradeAndMigrateFn = vi.fn().mockResolvedValue({
      result: {
        parties: [],
        orphans: [],
        skipped: [],
        summary: { totalParties: 0, migrated: 0, already_migrated: 0, needs_review: 0, appliedUpdates: 0, orphans: 0, skipped: 0 },
        walkInUpdates: 0,
      },
      missingAfter: { sales: 0, purchases: 0 },
      partyNames: {},
      dedupeReport: [],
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

    const continueBtn = (await screen.findByRole('button', { name: /Continue update/i })) as HTMLButtonElement;
    expect(continueBtn.disabled).toBe(true);

    const checkbox = screen.getByRole('checkbox') as HTMLInputElement;
    expect(checkbox.disabled).toBe(true);

    fireEvent.click(screen.getByRole('button', { name: /Download backup/i }));
    await waitFor(() => expect(checkbox.disabled).toBe(false));
    expect(continueBtn.disabled).toBe(true);

    fireEvent.click(checkbox);
    expect(continueBtn.disabled).toBe(false);

    fireEvent.click(continueBtn);
    await screen.findByText(/Update complete/i);
    expect(runUpgradeAndMigrateFn).toHaveBeenCalledTimes(1);

    fireEvent.click(screen.getByRole('button', { name: /Open app/i }));
    expect(screen.getByText('APP_READY')).toBeTruthy();
  });

  it('G8b: if export rejects, Continue stays disabled and error text is shown', async () => {
    const inspectFn = vi.fn().mockResolvedValue({
      exists: true,
      rawVersion: 80,
      dexieVersion: 8,
      needsUpgrade: true,
      targetDexieVersion: 10,
    });
    const exportFn = vi.fn().mockRejectedValue(new Error('Disk full'));

    render(
      <UpgradeGate forceInspect inspectFn={inspectFn} exportFn={exportFn}>
        <div>APP_READY</div>
      </UpgradeGate>,
    );

    const continueBtn = (await screen.findByRole('button', { name: /Continue update/i })) as HTMLButtonElement;
    fireEvent.click(screen.getByRole('button', { name: /Download backup/i }));
    await screen.findByText(/Disk full/i);
    expect(continueBtn.disabled).toBe(true);
  });

  it('G9: startSyncLifecycle is NOT called while gate is in backup_required; called once after ready', async () => {
    const syncSpy = vi.spyOn(syncModule, 'startSyncLifecycle').mockReturnValue(() => {});
    const { AppReadyShell } = await import('../../App');

    const inspectFn = vi.fn().mockResolvedValue({
      exists: true,
      rawVersion: 80,
      dexieVersion: 8,
      needsUpgrade: true,
      targetDexieVersion: 10,
    });
    const exportFn = vi.fn().mockResolvedValue('{"tables":{}}');
    const runUpgradeAndMigrateFn = vi.fn().mockResolvedValue({
      result: {
        parties: [],
        orphans: [],
        skipped: [],
        summary: { totalParties: 0, migrated: 0, already_migrated: 0, needs_review: 0, appliedUpdates: 0, orphans: 0, skipped: 0 },
        walkInUpdates: 0,
      },
      missingAfter: { sales: 0, purchases: 0 },
      partyNames: {},
      dedupeReport: [],
    });

    render(
      <UpgradeGate
        forceInspect
        inspectFn={inspectFn}
        exportFn={exportFn}
        runUpgradeAndMigrateFn={runUpgradeAndMigrateFn}
      >
        <AppReadyShell />
      </UpgradeGate>,
    );

    await screen.findByRole('button', { name: /Continue update/i });
    expect(syncSpy).toHaveBeenCalledTimes(0);

    fireEvent.click(screen.getByRole('button', { name: /Download backup/i }));
    const checkbox = screen.getByRole('checkbox') as HTMLInputElement;
    await waitFor(() => expect(checkbox.disabled).toBe(false));
    fireEvent.click(checkbox);
    fireEvent.click(screen.getByRole('button', { name: /Continue update/i }));
    await screen.findByText(/Update complete/i);
    expect(syncSpy).toHaveBeenCalledTimes(0);

    fireEvent.click(screen.getByRole('button', { name: /Open app/i }));
    await waitFor(() => expect(syncSpy).toHaveBeenCalledTimes(1));
  });
});
