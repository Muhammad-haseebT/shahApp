import { useEffect, useState, type ReactNode } from 'react';
import {
  decideGate,
  exportLegacyDatabaseJSON,
  inspectLegacyDatabase,
  markMoneyV2MigrationDone,
  markMoneyV2MigrationStatus,
  verifyBackupJSON,
  type LegacyDatabaseInspection,
} from '../db/preUpgradeGate';
import { runDataHealthCheck, type DataHealthResult } from '../lib/dataHealth';
import type { MigrationResult } from '../repositories/dexie/initialPaidMigration';

export type GatePhase =
  | 'inspecting'
  | 'backup_required'
  | 'migrating'
  | 'verification'
  | 'ready'
  | 'error';

export interface DedupeReportEntry {
  key: string;
  rows: number;
  winner_id8: string;
  winner_value_len: number;
  winner_value_sha8: string;
  losers: Array<{ id8: string; value_len: number; value_sha8: string }>;
}

export interface VerificationSummary {
  result: MigrationResult;
  missingAfter: { sales: number; purchases: number };
  partyNames: Record<string, string>;
  dedupeReport: DedupeReportEntry[];
  healthCheck?: DataHealthResult;
}

export interface UpgradeGateProps {
  children: ReactNode;
  forceInspect?: boolean;
  inspectFn?: () => Promise<LegacyDatabaseInspection>;
  exportFn?: () => Promise<string>;
  runUpgradeAndMigrateFn?: () => Promise<VerificationSummary>;
}

function formatBackupFilename(d: Date): string {
  const pad = (n: number) => String(n).padStart(2, '0');
  return `egg_khata_backup_${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}_${pad(d.getHours())}${pad(d.getMinutes())}.json`;
}

function triggerJsonDownload(filename: string, json: string): void {
  if (typeof document === 'undefined' || typeof URL === 'undefined' || typeof URL.createObjectURL !== 'function') {
    return;
  }
  const blob = new Blob([json], { type: 'application/json' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  URL.revokeObjectURL(url);
}

export async function defaultRunUpgradeAndMigrate(): Promise<VerificationSummary> {
  const { db } = await import('../db/database');
  await db.open();
  const {
    ensureMigrated,
    runInitialPaidMigration,
    countBillsMissingInitialPaid,
  } = await import('../repositories/dexie/initialPaidMigration');
  const ensured = await ensureMigrated();
  const result = ensured ?? (await runInitialPaidMigration());
  const missingAfter = await countBillsMissingInitialPaid();

  const [customers, suppliers, sales, purchases, payments, appSettings] = await Promise.all([
    db.customers.toArray(),
    db.suppliers.toArray(),
    db.sales.toArray(),
    db.purchases.toArray(),
    db.payments.toArray(),
    db.app_settings.toArray(),
  ]);
  const healthCheck = runDataHealthCheck({
    customers,
    suppliers,
    sales,
    purchases,
    payments,
    appSettings,
  });
  const partyNames: Record<string, string> = {};
  for (const c of customers) partyNames[`customer:${c.id}`] = c.name;
  for (const s of suppliers) partyNames[`supplier:${s.id}`] = s.name;

  let dedupeReport: DedupeReportEntry[] = [];
  try {
    const raw = localStorage.getItem('app_settings_dedupe_report_v10');
    if (raw) dedupeReport = JSON.parse(raw) as DedupeReportEntry[];
  } catch {
    dedupeReport = [];
  }

  if (missingAfter.sales === 0 && missingAfter.purchases === 0) {
    const hasHealthError = healthCheck.issues.some((i) => i.severity === 'error');
    await markMoneyV2MigrationStatus(hasHealthError ? 'needs_review' : 'done');
  } else {
    await markMoneyV2MigrationStatus('needs_review');
  }

  return { result, missingAfter, partyNames, dedupeReport, healthCheck };
}

export function UpgradeGate({
  children,
  forceInspect = false,
  inspectFn = inspectLegacyDatabase,
  exportFn = exportLegacyDatabaseJSON,
  runUpgradeAndMigrateFn = defaultRunUpgradeAndMigrate,
}: UpgradeGateProps) {
  const isVitest = Boolean((import.meta as unknown as { env?: { VITEST?: unknown } }).env?.VITEST);
  const skipInTest = isVitest && !forceInspect;

  const [phase, setPhase] = useState<GatePhase>(skipInTest ? 'ready' : 'inspecting');
  const [inspection, setInspection] = useState<LegacyDatabaseInspection | null>(null);
  const [backupDownloaded, setBackupDownloaded] = useState(false);
  const [backupConfirmed, setBackupConfirmed] = useState(false);
  const [backupMeta, setBackupMeta] = useState<{ fileName: string; bytes: number } | null>(null);
  const [backupJson, setBackupJson] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [verification, setVerification] = useState<VerificationSummary | null>(null);
  const [reportConfirmed, setReportConfirmed] = useState(false);
  const [retryTick, setRetryTick] = useState(0);

  useEffect(() => {
    if (skipInTest) return;
    let cancelled = false;
    setPhase('inspecting');
    setErrorMsg(null);
    (async () => {
      try {
        const info = await inspectFn();
        if (cancelled) return;
        setInspection(info);
        const decision = decideGate({
          exists: info.exists,
          needsUpgrade: info.needsUpgrade,
          backupConfirmed: false,
        });
        if (decision === 'proceed') {
          setPhase('ready');
        } else {
          setPhase('backup_required');
        }
      } catch (err) {
        if (cancelled) return;
        setErrorMsg(err instanceof Error ? err.message : String(err));
        setPhase('error');
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [skipInTest, inspectFn, retryTick]);

  if (phase === 'ready') {
    return <>{children}</>;
  }

  if (phase === 'inspecting') {
    return (
      <div className="min-h-screen flex items-center justify-center bg-gray-50 p-4 text-gray-700">
        Checking local database...
      </div>
    );
  }

  if (phase === 'error') {
    const handleRetryFromError = () => {
      setErrorMsg(null);
      setRetryTick((t) => t + 1);
    };
    return (
      <div className="min-h-screen flex items-center justify-center bg-gray-50 p-4">
        <div className="max-w-md w-full bg-white border border-red-200 rounded-xl p-6 space-y-4">
          <h1 className="text-lg font-bold text-red-700">Update check failed</h1>
          <p className="text-sm text-gray-700">{errorMsg ?? 'Unknown error'}</p>
          <button
            type="button"
            onClick={handleRetryFromError}
            className="w-full py-2.5 px-4 rounded-lg bg-blue-600 text-white font-semibold text-sm hover:bg-blue-700"
          >
            Retry
          </button>
        </div>
      </div>
    );
  }

  if (phase === 'backup_required') {
    const canContinue = backupDownloaded && backupConfirmed;
    const canShareApi = typeof navigator !== 'undefined' && typeof navigator.share === 'function';
    const handleDownload = async () => {
      setErrorMsg(null);
      try {
        const json = await exportFn();
        await verifyBackupJSON(json, exportFn === exportLegacyDatabaseJSON);
        const fileName = formatBackupFilename(new Date());
        triggerJsonDownload(fileName, json);
        setBackupJson(json);
        setBackupMeta({ fileName, bytes: json.length });
        setBackupDownloaded(true);
      } catch (err) {
        setErrorMsg(err instanceof Error ? err.message : String(err));
        setBackupDownloaded(false);
        setBackupJson(null);
      }
    };

    const handleShare = async () => {
      if (!canShareApi || !backupJson || !backupMeta) return;
      setErrorMsg(null);
      try {
        const file = new File([backupJson], backupMeta.fileName, { type: 'application/json' });
        if (typeof navigator.canShare === 'function' && navigator.canShare({ files: [file] })) {
          await navigator.share({ title: 'Egg Khata Backup', files: [file] });
        } else {
          await navigator.share({ title: 'Egg Khata Backup', text: backupJson });
        }
      } catch (err) {
        if (err instanceof Error && err.name === 'AbortError') return;
        setErrorMsg(err instanceof Error ? err.message : String(err));
      }
    };

    const handleContinue = async () => {
      if (!canContinue) return;
      setErrorMsg(null);
      setPhase('migrating');
      try {
        const summary = await runUpgradeAndMigrateFn();
        try {
          localStorage.setItem(
            'migration_gate_log',
            JSON.stringify({
              at: new Date().toISOString(),
              rawVersionBefore: inspection?.rawVersion ?? null,
              dexieVersionBefore: inspection?.dexieVersion ?? null,
              backupFileName: backupMeta?.fileName ?? null,
              backupBytes: backupMeta?.bytes ?? null,
              resultSummary: summary.result.summary,
            }),
          );
        } catch {
          // ignore localStorage errors
        }
        setVerification(summary);
        setPhase('verification');
      } catch (err) {
        setErrorMsg(err instanceof Error ? err.message : String(err));
        setPhase('error');
      }
    };

    return (
      <div className="min-h-screen flex items-center justify-center bg-gray-50 p-4">
        <div className="max-w-md w-full bg-white border border-gray-200 rounded-xl p-6 space-y-4 shadow-sm">
          <h1 className="text-xl font-bold text-gray-900">Backup required before the update</h1>
          <p className="text-sm text-gray-700 leading-relaxed">
            This update changes how your khata is stored. Download a backup file first. Keep it somewhere safe (WhatsApp it to yourself or save it in Google Drive).
          </p>
          {errorMsg && (
            <div className="p-3 rounded-lg bg-red-50 border border-red-200 text-sm text-red-700 space-y-2">
              <div>{errorMsg}</div>
              <button
                type="button"
                onClick={handleDownload}
                className="px-3 py-1.5 rounded bg-red-600 text-white font-semibold text-xs hover:bg-red-700"
              >
                Retry
              </button>
            </div>
          )}
          <button
            type="button"
            onClick={handleDownload}
            className="w-full py-3 px-4 rounded-lg bg-blue-600 text-white font-semibold text-sm hover:bg-blue-700"
          >
            {backupDownloaded ? 'Download again' : 'Download backup'}
          </button>
          {backupDownloaded && canShareApi && (
            <button
              type="button"
              onClick={handleShare}
              className="w-full py-2.5 px-4 rounded-lg bg-indigo-600 text-white font-semibold text-sm hover:bg-indigo-700"
            >
              Share backup
            </button>
          )}
          {backupDownloaded && backupMeta && (
            <p className="text-xs text-gray-700 bg-blue-50 border border-blue-200 rounded-lg p-2.5">
              Saved as <span className="font-mono font-semibold">{backupMeta.fileName}</span>. Please check that it is in your Downloads folder.
            </p>
          )}
          <label className="flex items-center gap-2 text-sm text-gray-800">
            <input
              type="checkbox"
              disabled={!backupDownloaded}
              checked={backupConfirmed}
              onChange={(e) => setBackupConfirmed(e.target.checked)}
            />
            <span>I saved the backup file</span>
          </label>
          <button
            type="button"
            disabled={!canContinue}
            onClick={handleContinue}
            className="w-full py-3 px-4 rounded-lg bg-emerald-600 text-white font-semibold text-sm disabled:opacity-40 disabled:cursor-not-allowed"
          >
            Continue update
          </button>
        </div>
      </div>
    );
  }

  if (phase === 'migrating') {
    return (
      <div className="min-h-screen flex items-center justify-center bg-gray-50 p-4 text-gray-700 font-medium">
        Updating your data...
      </div>
    );
  }

  // verification
  const res = verification!.result;
  const missing = verification!.missingAfter;
  const hasHealthError = verification!.healthCheck?.issues.some((i) => i.severity === 'error') ?? false;
  const hasIssue =
    res.parties.some((p) => p.type === 'customer' && p.difference !== 0) ||
    res.summary.needs_review > 0 ||
    res.summary.orphans > 0 ||
    res.summary.skipped > 0 ||
    missing.sales > 0 ||
    missing.purchases > 0 ||
    hasHealthError;

  const handleDownloadReport = () => {
    const fileName = `egg_khata_migration_report_${new Date().toISOString().slice(0, 10)}.json`;
    triggerJsonDownload(fileName, JSON.stringify(verification, null, 2));
  };

  return (
    <div className="min-h-screen bg-gray-50 p-4">
      <div className="max-w-2xl mx-auto bg-white border border-gray-200 rounded-xl p-6 space-y-4 shadow-sm">
        <h1 className="text-xl font-bold text-gray-900">Update complete</h1>
        <div
          className={`p-3 rounded-lg border text-sm font-semibold ${
            hasIssue
              ? 'bg-red-50 border-red-200 text-red-700'
              : 'bg-emerald-50 border-emerald-200 text-emerald-700'
          }`}
        >
          {hasIssue ? 'Check needed' : 'All balances match'}
        </div>
        <div className="grid grid-cols-2 sm:grid-cols-3 gap-2 text-xs text-gray-700">
          <div>Migrated: {res.summary.migrated}</div>
          <div>Already migrated: {res.summary.already_migrated}</div>
          <div>Needs review: {res.summary.needs_review}</div>
          <div>Orphans: {res.summary.orphans}</div>
          <div>Skipped: {res.summary.skipped}</div>
          <div>Missing initial_paid: {missing.sales + missing.purchases}</div>
        </div>

        {verification!.healthCheck && (
          <div className="text-xs font-medium text-gray-800">
            {verification!.healthCheck.ok && verification!.healthCheck.issues.length === 0
              ? 'Health check: passed'
              : `Health check: ${verification!.healthCheck.issues.length} issues`}
          </div>
        )}

        {verification!.dedupeReport.length > 0 && (
          <div className="space-y-2 text-xs text-gray-800 border-t pt-3">
            {verification!.dedupeReport.map((entry) => {
              const hasDiff = entry.losers.some((l) => l.value_sha8 !== entry.winner_value_sha8);
              const showWarn =
                hasDiff && (entry.key === 'business_profile' || entry.key === 'signature');
              return (
                <div key={entry.key} className="space-y-1">
                  <div>
                    Settings cleanup: {entry.key}: kept the most recently saved of {entry.rows} copies
                  </div>
                  {showWarn && (
                    <div className="p-2 rounded bg-amber-50 border border-amber-200 text-amber-800">
                      This setting had different saved versions. The most recently saved one was kept. Please check Business profile and Signature.
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        )}

        <div className="overflow-x-auto">
          <table className="w-full text-xs border-collapse">
            <thead>
              <tr className="border-b text-left text-gray-500">
                <th className="py-1.5 pr-2">Party</th>
                <th className="py-1.5 pr-2">Old balance</th>
                <th className="py-1.5 pr-2">New balance</th>
                <th className="py-1.5 pr-2">Difference</th>
                <th className="py-1.5">Status</th>
              </tr>
            </thead>
            <tbody>
              {res.parties.map((p) => (
                <tr key={`${p.type}:${p.id}`} className="border-b">
                  <td className="py-1.5 pr-2 font-medium">
                    {verification!.partyNames[`${p.type}:${p.id}`] ?? p.label}
                  </td>
                  <td className="py-1.5 pr-2">{p.oldBalance}</td>
                  <td className="py-1.5 pr-2">{p.newBalance}</td>
                  <td className="py-1.5 pr-2">{p.difference}</td>
                  <td className="py-1.5">{p.status}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>

        {hasIssue && (
          <div className="space-y-3 border-t pt-3">
            <button
              type="button"
              onClick={handleDownloadReport}
              className="w-full py-2.5 px-4 rounded-lg bg-gray-100 border border-gray-300 text-gray-900 font-semibold text-sm hover:bg-gray-200"
            >
              Download report
            </button>
            <label className="flex items-center gap-2 text-sm text-gray-800">
              <input
                type="checkbox"
                checked={reportConfirmed}
                onChange={(e) => setReportConfirmed(e.target.checked)}
              />
              <span>I saved the report, continue anyway</span>
            </label>
          </div>
        )}

        <button
          type="button"
          disabled={hasIssue && !reportConfirmed}
          onClick={() => {
            if (missing.sales > 0 || missing.purchases > 0) {
              void markMoneyV2MigrationStatus('needs_review').catch(() => {
                // ignore if db not open in unit-mock tests
              });
            } else if (hasIssue) {
              void markMoneyV2MigrationDone().catch(() => {
                // ignore if db not open in unit-mock tests
              });
            }
            setPhase('ready');
          }}
          className="w-full py-3 px-4 rounded-lg bg-blue-600 text-white font-semibold text-sm hover:bg-blue-700 disabled:opacity-40 disabled:cursor-not-allowed"
        >
          Open app
        </button>
      </div>
    </div>
  );
}
