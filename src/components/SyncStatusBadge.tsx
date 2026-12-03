import { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { AlertTriangle, Cloud, CloudOff, RefreshCw } from 'lucide-react';
import { getBackendMode } from '../lib/supabase';
import { formatDisplayDateTime } from '../lib/formatters';
import {
  getSyncStatusSnapshot,
  subscribeSyncStatus,
  syncNow,
  type SyncStatusSnapshot,
} from '../sync';
import { C11_Button } from './C11_Button';

export function SyncStatusBadge() {
  const navigate = useNavigate();
  const isLocalMode = getBackendMode() === 'local';
  const [snap, setSnap] = useState<SyncStatusSnapshot>(() => getSyncStatusSnapshot());
  const [open, setOpen] = useState(false);

  useEffect(() => {
    if (isLocalMode) return;
    return subscribeSyncStatus(setSnap);
  }, [isLocalMode]);

  if (isLocalMode) {
    return (
      <span
        aria-label="Sync status: Local mode"
        className="min-h-[36px] px-2.5 rounded-full inline-flex items-center gap-1.5 text-[11px] font-semibold whitespace-nowrap bg-soft text-primary"
      >
        <CloudOff size={14} />
        <span className="hidden min-[380px]:inline">Local mode</span>
      </span>
    );
  }

  const label =
    snap.state === 'needs_attention'
      ? 'Needs attention'
      : snap.state === 'syncing'
        ? 'Syncing'
        : snap.state === 'offline'
          ? 'Offline'
          : snap.pendingCount > 0
            ? `${snap.pendingCount} pending`
            : 'Synced';

  const toneClass =
    snap.state === 'needs_attention'
      ? 'bg-danger-bg text-danger'
      : snap.state === 'offline'
        ? 'bg-border-subtle/70 text-muted'
        : snap.pendingCount > 0 || snap.state === 'syncing'
          ? 'bg-warning-bg text-warning'
          : 'bg-soft text-primary';

  return (
    <>
      <button
        type="button"
        onClick={() => setOpen(true)}
        aria-label={`Sync status: ${label}`}
        className={`min-h-[36px] px-2.5 rounded-full inline-flex items-center gap-1.5 text-[11px] font-semibold whitespace-nowrap active:scale-95 transition-transform ${toneClass}`}
      >
        {snap.state === 'needs_attention' ? (
          <AlertTriangle size={14} />
        ) : snap.state === 'offline' ? (
          <CloudOff size={14} />
        ) : snap.state === 'syncing' ? (
          <RefreshCw size={14} className="animate-spin" />
        ) : (
          <Cloud size={14} />
        )}
        <span className="hidden min-[380px]:inline">{label}</span>
      </button>

      {open && (
        <div
          className="fixed inset-0 z-50 bg-black/40 flex items-end sm:items-center justify-center p-4"
          role="dialog"
          aria-modal="true"
          aria-label="Sync Status"
          onClick={() => setOpen(false)}
        >
          <div
            className="w-full max-w-sm bg-surface rounded-2xl p-4 shadow-xl flex flex-col gap-3"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between">
              <h2 className="text-[16px] font-bold text-deep">Cloud Sync</h2>
              <span className={`px-2.5 py-0.5 rounded-full text-[11px] font-semibold ${toneClass}`}>
                {label}
              </span>
            </div>

            <div className="bg-app-bg rounded-xl p-3 flex flex-col gap-1.5 text-[12px]">
              <div className="flex justify-between">
                <span className="text-muted">Last synced</span>
                <span className="font-semibold text-ink">
                  {snap.lastSyncedAt ? formatDisplayDateTime(snap.lastSyncedAt) : 'Never'}
                </span>
              </div>
              <div className="flex justify-between">
                <span className="text-muted">Pending upload</span>
                <span className="font-semibold text-ink">{snap.pendingCount}</span>
              </div>
              <div className="flex justify-between">
                <span className="text-muted">Failed entries</span>
                <span className={`font-semibold ${snap.failedCount > 0 ? 'text-danger' : 'text-ink'}`}>
                  {snap.failedCount}
                </span>
              </div>
              {snap.lastError && (
                <p className="text-[11px] text-danger mt-1">{snap.lastError}</p>
              )}
            </div>

            <p className="text-[11px] text-muted leading-relaxed">
              Changes are saved locally first. If you close the browser before upload finishes,
              sync will resume automatically the next time you open the app.
            </p>

            {snap.failedCount > 0 && (
              <button
                type="button"
                onClick={() => {
                  setOpen(false);
                  navigate('/settings');
                }}
                className="text-left text-[12px] font-semibold text-danger underline"
              >
                View Sync problems in Settings →
              </button>
            )}

            <div className="grid grid-cols-2 gap-2 pt-1">
              <C11_Button variant="soft" size="md" onClick={() => setOpen(false)}>
                Close
              </C11_Button>
              <C11_Button
                size="md"
                disabled={snap.state === 'syncing'}
                onClick={() => void syncNow()}
              >
                {snap.state === 'syncing' ? 'Syncing...' : 'Sync now'}
              </C11_Button>
            </div>
          </div>
        </div>
      )}
    </>
  );
}
