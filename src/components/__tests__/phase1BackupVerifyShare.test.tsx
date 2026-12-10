// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { UpgradeGate } from '../UpgradeGate';

const legacyInspection = {
  exists: true,
  rawVersion: 80,
  dexieVersion: 8,
  needsUpgrade: true,
  targetDexieVersion: 10,
};

describe('Phase 1b — Backup verification (non-empty + parses) & Web Share API', () => {
  afterEach(() => {
    cleanup();
    vi.restoreAllMocks();
    Object.defineProperty(navigator, 'share', {
      configurable: true,
      value: undefined,
    });
    Object.defineProperty(navigator, 'canShare', {
      configurable: true,
      value: undefined,
    });
  });

  it('rejects empty or corrupt backup JSON, shows error + Retry, keeps checkbox disabled', async () => {
    const inspectFn = vi.fn().mockResolvedValue(legacyInspection);
    const exportFn = vi.fn().mockResolvedValueOnce('').mockResolvedValueOnce('{not-json');

    render(
      <UpgradeGate forceInspect inspectFn={inspectFn} exportFn={exportFn}>
        <div>APP_READY</div>
      </UpgradeGate>,
    );

    fireEvent.click(await screen.findByRole('button', { name: /Download backup/i }));
    await screen.findByText(/empty|invalid/i);
    const cb = screen.getByRole('checkbox') as HTMLInputElement;
    expect(cb.disabled).toBe(true);

    fireEvent.click(screen.getByRole('button', { name: /Retry/i }));
    await screen.findByText(/invalid|parse/i);
    expect(cb.disabled).toBe(true);
  });

  it('offers Share backup button when navigator.share is available and invokes it', async () => {
    const shareMock = vi.fn().mockResolvedValue(undefined);
    Object.defineProperty(navigator, 'share', { configurable: true, value: shareMock });
    Object.defineProperty(navigator, 'canShare', { configurable: true, value: () => true });

    const inspectFn = vi.fn().mockResolvedValue(legacyInspection);
    const exportFn = vi.fn().mockResolvedValue('{"tables":{"sales":[{"id":"1"}]}}');

    render(
      <UpgradeGate forceInspect inspectFn={inspectFn} exportFn={exportFn}>
        <div>APP_READY</div>
      </UpgradeGate>,
    );

    fireEvent.click(await screen.findByRole('button', { name: /Download backup/i }));
    const shareBtn = await screen.findByRole('button', { name: /Share backup/i });
    fireEvent.click(shareBtn);
    await waitFor(() => expect(shareMock).toHaveBeenCalledTimes(1));
  });
});
