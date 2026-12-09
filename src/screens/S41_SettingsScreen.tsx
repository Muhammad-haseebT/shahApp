import { useRef, useState, type ChangeEvent, type FormEvent } from 'react';
import { useNavigate } from 'react-router-dom';
import { C01_MobileShell } from '../components/C01_MobileShell';
import { C03_Header } from '../components/C03_Header';
import { C05_FilterChip } from '../components/C05_FilterChip';
import { C06_SectionHeader } from '../components/C06_SectionHeader';
import { C10_FormField } from '../components/C10_FormField';
import { C11_Button } from '../components/C11_Button';
import { Icon } from '../components/Icon';
import { db } from '../db/database';
import { useAsyncData } from '../hooks/useAsyncData';
import { useCurrentUser } from '../hooks/useCurrentUser';
import { getStoredAuthMeta, isSupabaseConfigured } from '../lib/authSession';
import {
  getBusinessProfile,
  setBusinessProfile,
  type BusinessProfile,
} from '../lib/businessProfile';
import {
  getSignatureSettings,
  processSignatureFileToDataUrl,
  saveSignatureSettings,
  type SignatureSettings,
  type SignatureToggles,
} from '../lib/signature';
import {
  formatBillNumber,
  getInvoiceSettings,
  setInvoiceSettings,
  type InvoiceSettings,
} from '../lib/invoiceSettings';
import { getInitials, getTodayISODate } from '../lib/formatters';
import { formatDataHealthSummary, runDataHealthCheck, type DataHealthResult } from '../lib/dataHealth';
import {
  EGG_BILL_UNITS,
  formatStock,
  getEggsPerTray,
  getLowStockThresholdPieces,
  getTraysPerCrate,
  getUnitPackSize,
  setEggsPerTray,
  setLowStockThresholdPieces,
  setTraysPerCrate,
  toBasePieces,
  type EggBillUnit,
} from '../lib/eggUnits';
import { getMaxDaysBack, setMaxDaysBack } from '../lib/entryDates';
import {
  getReminderSettings,
  setReminderSettings,
  type ReminderSettings,
} from '../lib/whatsapp';
import { productRepo, settingsRepo } from '../repositories';

declare const __APP_COMMIT_HASH__: string | undefined;
declare const __APP_BUILD_TIME__: string | undefined;
import { useUIStore } from '../store/uiStore';
import { getFailedSyncEntries, retryFailedSyncEntry, syncNow } from '../sync';
import {
  compareLocalAndCloud,
  getSyncHistory,
  isAutoSyncEnabled,
  setAutoSyncEnabled,
  type SyncHistoryEntry,
  type TableComparisonRow,
} from '../sync/syncEngine';
import { S45_LogoutConfirmModal } from './S45_LogoutConfirmModal';

export function S41_SettingsScreen() {
  const navigate = useNavigate();
  const user = useCurrentUser();
  const showToast = useUIStore((s) => s.showToast);
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const [busy, setBusy] = useState(false);
  const [syncing, setSyncing] = useState(false);
  const [autoSync, setAutoSync] = useState(() => isAutoSyncEnabled());
  const [compareRows, setCompareRows] = useState<TableComparisonRow[] | null>(null);
  const [comparing, setComparing] = useState(false);
  const [syncHistory, setSyncHistory] = useState<SyncHistoryEntry[]>(() => getSyncHistory());
  const [showLogoutModal, setShowLogoutModal] = useState(false);
  const [healthResult, setHealthResult] = useState<DataHealthResult | null>(null);
  const [healthChecking, setHealthChecking] = useState(false);
  const { data: failedSyncs, reload: reloadFailedSyncs } = useAsyncData(() => getFailedSyncEntries(), []);

  // Business profile state (A2)
  const [profile, setProfile] = useState<BusinessProfile>(() => getBusinessProfile());
  const [showBusinessModal, setShowBusinessModal] = useState(false);
  const [draftProfile, setDraftProfile] = useState<BusinessProfile>(() => getBusinessProfile());
  const { data: eggProducts, reload: reloadEggProducts } = useAsyncData(() => productRepo.getAllWithStock(), []);
  const [newEggName, setNewEggName] = useState('');
  const [editingEggId, setEditingEggId] = useState<string | null>(null);
  const [editingEggName, setEditingEggName] = useState('');
  const [eggTypeError, setEggTypeError] = useState<string | null>(null);

  const handleRenameEggType = async (id: string) => {
    setEggTypeError(null);
    try {
      await productRepo.renameProduct(id, editingEggName, user);
      setEditingEggId(null);
      setEditingEggName('');
      await reloadEggProducts();
      showToast('Egg type renamed.');
    } catch (err) {
      setEggTypeError(err instanceof Error ? err.message : 'Failed to rename.');
    }
  };

  const handleAddEggType = async () => {
    setEggTypeError(null);
    const trimmed = newEggName.trim();
    if (!trimmed || trimmed.length > 40) {
      setEggTypeError('Egg type name must be 1–40 characters.');
      return;
    }
    try {
      await productRepo.createItemOrStockEntry({ name: trimmed, unit: 'pcs', quantity: 0, entry_type: 'stock_in' }, user);
      setNewEggName('');
      await reloadEggProducts();
      showToast('Egg type added.');
    } catch (err) {
      setEggTypeError(err instanceof Error ? err.message : 'Failed to add.');
    }
  };

  const handleToggleEggActive = async (id: string, currentActive: boolean) => {
    setEggTypeError(null);
    try {
      await productRepo.setProductActive(id, !currentActive, user);
      await reloadEggProducts();
      showToast(currentActive ? 'Egg type deactivated.' : 'Egg type reactivated.');
    } catch (err) {
      setEggTypeError(err instanceof Error ? err.message : 'Failed to update.');
    }
  };
  const [sigSettings, setSigSettings] = useState<SignatureSettings>(() => getSignatureSettings());
  const [sigError, setSigError] = useState<string | null>(null);

  const handleSignatureUpload = async (file: File | undefined) => {
    if (!file) return;
    setSigError(null);
    try {
      const dataUrl = await processSignatureFileToDataUrl(file);
      const next: SignatureSettings = { ...sigSettings, dataUrl };
      await saveSignatureSettings(next, user);
      setSigSettings(next);
      showToast('Signature saved.');
    } catch (err) {
      setSigError(err instanceof Error ? err.message : 'Failed to process signature.');
    }
  };

  const handleSignatureRemove = async () => {
    const next: SignatureSettings = { ...sigSettings, dataUrl: null };
    await saveSignatureSettings(next, user);
    setSigSettings(next);
    showToast('Signature removed.');
  };

  const handleToggleSignatureDoc = async (key: keyof SignatureToggles) => {
    const next: SignatureSettings = {
      ...sigSettings,
      toggles: { ...sigSettings.toggles, [key]: !sigSettings.toggles[key] },
    };
    await saveSignatureSettings(next, user);
    setSigSettings(next);
  };

  // Invoice numbering settings (B4)
  const [showInvoiceModal, setShowInvoiceModal] = useState(false);
  const [invSettings, setInvSettingsState] = useState<InvoiceSettings>(() => getInvoiceSettings());
  const [draftInv, setDraftInv] = useState<InvoiceSettings>(() => getInvoiceSettings());
  const [saleNextSeq, setSaleNextSeq] = useState('1');
  const [hasSales, setHasSales] = useState(false);
  const [invError, setInvError] = useState('');

  // Backdated entry date policy (Phase 3)
  const [showDateModal, setShowDateModal] = useState(false);
  const [showStockModal, setShowStockModal] = useState(false);
  const [lowStockQty, setLowStockQty] = useState(() => String(Math.round(getLowStockThresholdPieces() / getUnitPackSize('tray'))));
  const [lowStockUnit, setLowStockUnit] = useState<EggBillUnit>('tray');
  const [eggsPerTrayDraft, setEggsPerTrayDraft] = useState(() => String(getEggsPerTray()));
  const [traysPerCrateDraft, setTraysPerCrateDraft] = useState(() => String(getTraysPerCrate()));
  const [integrityResult, setIntegrityResult] = useState<{ ok: boolean; issues: string[] } | null>(null);
  const [maxDaysBack, setMaxDaysBackState] = useState(() => String(getMaxDaysBack()));

  // WhatsApp balance reminder templates (Phase 4.2)
  const [showWaModal, setShowWaModal] = useState(false);
  const [waSettings, setWaSettings] = useState<ReminderSettings>(() => getReminderSettings());
  const [draftWa, setDraftWa] = useState<ReminderSettings>(() => getReminderSettings());

  // Erase all local data typed-confirmation modal (A1)
  const [showEraseModal, setShowEraseModal] = useState(false);
  const [eraseConfirmText, setEraseConfirmText] = useState('');

  const initials = getInitials(profile.owner_name || user.name);

  const handleExport = async () => {
    setBusy(true);
    try {
      const json = await settingsRepo.exportJSON();
      const blob = new Blob([json], { type: 'application/json' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `khata-backup-${getTodayISODate()}.json`;
      a.click();
      URL.revokeObjectURL(url);
      showToast('Backup JSON exported.');
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Export failed.');
    } finally {
      setBusy(false);
    }
  };

  const handleImportFile = async (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setBusy(true);
    try {
      const text = await file.text();
      await settingsRepo.importJSON(text);
      showToast('Backup JSON imported successfully.');
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Invalid JSON backup.');
    } finally {
      setBusy(false);
      if (fileInputRef.current) fileInputRef.current.value = '';
    }
  };

  const handleEraseAll = async () => {
    if (eraseConfirmText.trim().toUpperCase() !== 'ERASE') return;
    setBusy(true);
    try {
      await settingsRepo.eraseAllLocalData();
      setProfile(getBusinessProfile());
      setShowEraseModal(false);
      setEraseConfirmText('');
      showToast('All local data erased.');
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Erase failed.');
    } finally {
      setBusy(false);
    }
  };

  const handleSaveBusiness = (e: FormEvent) => {
    e.preventDefault();
    setBusinessProfile(draftProfile);
    setProfile(getBusinessProfile());
    setShowBusinessModal(false);
    showToast('Business details updated.');
  };

  const openInvoiceSettings = async () => {
    setInvError('');
    setDraftInv(getInvoiceSettings());
    try {
      const info = await settingsRepo.getInvoiceCounterInfo();
      setDraftInv((prev) => ({
        ...prev,
        sale_prefix: info.sale_prefix,
        purchase_prefix: info.purchase_prefix,
        estimate_prefix: info.estimate_prefix,
      }));
      setSaleNextSeq(String(info.sale_next_seq));
      setHasSales(info.has_sales);
    } catch {
      // keep defaults
    }
    setShowInvoiceModal(true);
  };

  const handleSaveInvoices = async (e: FormEvent) => {
    e.preventDefault();
    setInvError('');
    const nextNum = Math.max(1, Number.parseInt(saleNextSeq, 10) || 1);
    try {
      await settingsRepo.updateInvoiceCounterInfo(
        {
          sale_prefix: draftInv.sale_prefix,
          sale_next_seq: nextNum,
          purchase_prefix: draftInv.purchase_prefix,
          estimate_prefix: draftInv.estimate_prefix,
        },
        user
      );
      setInvoiceSettings(draftInv);
      setInvSettingsState(getInvoiceSettings());
      setShowInvoiceModal(false);
      showToast('Invoice settings saved.');
    } catch (err) {
      setInvError(err instanceof Error ? err.message : 'Failed to save invoice settings.');
    }
  };

  return (
    <C01_MobileShell>
      <C03_Header title="Settings" backTo="/dashboard" />

      <div className="flex-1 px-4 pb-8 flex flex-col gap-5">
        {/* Profile card */}
        <div className="bg-surface rounded-2xl p-4 flex flex-col items-center gap-1.5 shadow-card">
          <div className="w-14 h-14 rounded-full bg-soft flex items-center justify-center">
            <span className="text-[20px] font-bold text-primary">{initials}</span>
          </div>
          <p className="text-[16px] font-semibold text-ink">{profile.business_name}</p>
          <p className="text-[14px] text-primary font-medium" dir="rtl">
            {profile.name_urdu}
          </p>
          <p className="text-[12px] text-muted">{profile.owner_name}</p>
        </div>

        {/* Account section */}
        <div className="bg-surface rounded-2xl shadow-card overflow-hidden">
          <div className="px-4 pt-4">
            <div className="flex items-center gap-2 mb-2">
              <span className="w-1 h-4 bg-primary rounded-full" />
              <span className="text-[14px] font-semibold text-primary">Account</span>
            </div>
          </div>
          <button
            type="button"
            onClick={() => navigate('/settings/change-password')}
            className="w-full px-4 py-4 flex items-center justify-between min-h-[56px] text-left hover:bg-soft transition-colors"
          >
            <div>
              <p className="text-[14px] font-medium text-ink">Change password</p>
              <p className="text-[12px] text-muted">Update your login password</p>
            </div>
            <Icon name="back" size={18} className="text-muted rotate-180" />
          </button>
          <div className="h-px bg-soft mx-4" />
          <div className="px-4 py-4 flex items-center justify-between min-h-[56px]">
            <div>
              <p className="text-[14px] font-medium text-ink">Language</p>
              <p className="text-[12px] text-muted">English</p>
            </div>
            <Icon name="back" size={18} className="text-muted rotate-180 opacity-40" />
          </div>
        </div>

        {/* Business section */}
        <div className="bg-surface rounded-2xl shadow-card overflow-hidden">
          <div className="px-4 pt-4">
            <div className="flex items-center gap-2 mb-2">
              <span className="w-1 h-4 bg-primary rounded-full" />
              <span className="text-[14px] font-semibold text-primary">Business</span>
            </div>
          </div>
          <button
            type="button"
            onClick={() => {
              setDraftProfile(getBusinessProfile());
              setShowBusinessModal(true);
            }}
            className="w-full px-4 py-4 flex items-center justify-between min-h-[56px] text-left hover:bg-soft transition-colors"
          >
            <div className="min-w-0 pr-3">
              <p className="text-[14px] font-medium text-ink">Business details</p>
              <p className="text-[12px] text-muted truncate">
                {profile.business_name} — {profile.phone_1}
              </p>
            </div>
            <Icon name="back" size={18} className="text-muted rotate-180 shrink-0" />
          </button>
          <div className="px-4 py-4 border-t border-soft flex flex-col gap-3">
            <div className="flex items-center justify-between">
              <div>
                <p className="text-[14px] font-medium text-ink">Authorized Signature</p>
                <p className="text-[12px] text-muted">PNG or JPG photo; paper background removed automatically</p>
              </div>
              <label className="min-h-[36px] px-3 rounded-xl bg-soft text-primary text-[12px] font-semibold flex items-center cursor-pointer">
                {sigSettings.dataUrl ? 'Replace' : 'Upload'}
                <input
                  type="file"
                  accept="image/png,image/jpeg"
                  className="hidden"
                  onChange={(e) => void handleSignatureUpload(e.target.files?.[0])}
                />
              </label>
            </div>
            {sigError && <p className="text-[12px] text-danger">{sigError}</p>}
            {sigSettings.dataUrl && (
              <div className="flex items-center justify-between gap-3 bg-gray-200 rounded-xl p-3">
                <img src={sigSettings.dataUrl} alt="Authorized signature preview" className="max-h-16 object-contain" />
                <button
                  type="button"
                  onClick={() => void handleSignatureRemove()}
                  className="text-[12px] font-semibold text-danger px-2 py-1"
                >
                  Remove
                </button>
              </div>
            )}
            <div className="grid grid-cols-2 gap-2 pt-1">
              {(
                [
                  ['invoice', 'Invoice'],
                  ['reports', 'Reports'],
                  ['estimate', 'Estimate'],
                  ['statements', 'Statements'],
                  ['purchase', 'Purchase'],
                ] as const
              ).map(([key, label]) => (
                <label key={key} className="flex items-center gap-2 text-[12px] text-ink cursor-pointer">
                  <input
                    type="checkbox"
                    checked={sigSettings.toggles[key]}
                    onChange={() => void handleToggleSignatureDoc(key)}
                    className="rounded border-border-subtle"
                  />
                  <span>{label}</span>
                </label>
              ))}
            </div>
          </div>
          <div className="h-px bg-soft mx-4" />
          <button
            type="button"
            onClick={openInvoiceSettings}
            className="w-full px-4 py-4 flex items-center justify-between min-h-[56px] text-left hover:bg-soft transition-colors"
          >
            <div className="min-w-0 pr-3">
              <p className="text-[14px] font-medium text-ink">Invoices</p>
              <p className="text-[12px] text-muted truncate">
                Format: {formatBillNumber(invSettings.sale_prefix, 1, invSettings.sale_padding)} • Purchases: {invSettings.purchase_prefix}
              </p>
            </div>
            <Icon name="back" size={18} className="text-muted rotate-180 shrink-0" />
          </button>
          <div className="h-px bg-soft mx-4" />
          <button
            type="button"
            onClick={() => {
              setMaxDaysBackState(String(getMaxDaysBack()));
              setShowDateModal(true);
            }}
            className="w-full px-4 py-4 flex items-center justify-between min-h-[56px] text-left hover:bg-soft transition-colors"
          >
            <div className="min-w-0 pr-3">
              <p className="text-[14px] font-medium text-ink">Backdated entries</p>
              <p className="text-[12px] text-muted truncate">
                Allowed back: {getMaxDaysBack()} days
              </p>
            </div>
            <Icon name="back" size={18} className="text-muted rotate-180 shrink-0" />
          </button>
          <div className="h-px bg-soft mx-4" />
          <button
            type="button"
            onClick={() => {
              setLowStockQty(String(Math.round(getLowStockThresholdPieces() / getUnitPackSize(lowStockUnit))));
              setShowStockModal(true);
            }}
            className="w-full px-4 py-4 flex items-center justify-between min-h-[56px] text-left hover:bg-soft transition-colors"
          >
            <div className="min-w-0 pr-3">
              <p className="text-[14px] font-medium text-ink">Stock</p>
              <p className="text-[12px] text-muted truncate">
                Low-stock alert: {formatStock(getLowStockThresholdPieces())}
              </p>
            </div>
            <Icon name="back" size={18} className="text-muted rotate-180 shrink-0" />
          </button>
          <div className="h-px bg-soft mx-4" />
          <button
            type="button"
            onClick={() => {
              setDraftWa(getReminderSettings());
              setShowWaModal(true);
            }}
            className="w-full px-4 py-4 flex items-center justify-between min-h-[56px] text-left hover:bg-soft transition-colors"
          >
            <div className="min-w-0 pr-3">
              <p className="text-[14px] font-medium text-ink">WhatsApp reminders</p>
              <p className="text-[12px] text-muted truncate">
                {waSettings.language === 'en' ? 'English' : 'Roman Urdu'} — used by one-tap balance reminders
              </p>
            </div>
            <Icon name="back" size={18} className="text-muted rotate-180 shrink-0" />
          </button>
        </div>
        <div className="flex flex-col gap-3">
          <C06_SectionHeader title="Data and backup" />
          <C11_Button variant="primary" size="md" disabled={busy} onClick={handleExport}>
            Export JSON Backup
          </C11_Button>
          <C11_Button
            variant="soft"
            size="md"
            disabled={busy}
            onClick={async () => {
              const res = await productRepo.checkStockLedgerIntegrity();
              setIntegrityResult(res);
              showToast(res.ok ? 'Data integrity verified: no issues.' : `Found ${res.issues.length} issue(s).`);
            }}
          >
            Verify data integrity
          </C11_Button>
          {integrityResult && (
            <div className={`rounded-xl p-3 text-[12px] ${integrityResult.ok ? 'bg-soft text-primary' : 'bg-danger-bg text-danger'}`}>
              {integrityResult.ok ? (
                <p className="font-semibold">All bills and stock movements match.</p>
              ) : (
                <ul className="list-disc pl-4 space-y-1">
                  {integrityResult.issues.map((issue, i) => (
                    <li key={i}>{issue}</li>
                  ))}
                </ul>
              )}
            </div>
          )}
          <C11_Button
            variant="soft"
            size="md"
            disabled={busy}
            onClick={() => fileInputRef.current?.click()}
          >
            Import JSON Backup
          </C11_Button>
          <input
            ref={fileInputRef}
            type="file"
            accept="application/json,.json"
            onChange={handleImportFile}
            className="hidden"
          />
          <C11_Button
            variant="danger"
            size="md"
            disabled={busy}
            onClick={() => {
              setEraseConfirmText('');
              setShowEraseModal(true);
            }}
          >
            Erase all local data
          </C11_Button>
        </div>

        {/* Data health check (STEP 2a) */}
        <C06_SectionHeader title="Data health check" />
        <div className="bg-surface rounded-2xl p-4 shadow-card flex flex-col gap-3">
          <C11_Button
            variant="soft"
            size="md"
            disabled={healthChecking}
            onClick={async () => {
              setHealthChecking(true);
              try {
                const [customers, suppliers, sales, purchases, payments, appSettings] = await Promise.all([
                  db.customers.toArray(),
                  db.suppliers.toArray(),
                  db.sales.toArray(),
                  db.purchases.toArray(),
                  db.payments.toArray(),
                  db.app_settings.toArray(),
                ]);
                setHealthResult(
                  runDataHealthCheck({ customers, suppliers, sales, purchases, payments, appSettings }),
                );
              } finally {
                setHealthChecking(false);
              }
            }}
          >
            {healthChecking ? 'Checking...' : 'Run check'}
          </C11_Button>
          {healthResult && (
            <div className="text-[12px] space-y-2">
              {(() => {
                const summary = formatDataHealthSummary(healthResult);
                return (
                  <div
                    className={
                      summary.tone === 'green'
                        ? 'text-emerald-700 font-semibold'
                        : 'text-red-700 font-semibold'
                    }
                  >
                    {summary.headline}
                  </div>
                );
              })()}
              {healthResult.issues.length > 0 && (
                <ul className="space-y-1 text-gray-700">
                  {healthResult.issues.map((issue, idx) => (
                    <li key={`${issue.code}-${issue.ref}-${idx}`}>
                      <span className="font-mono font-semibold">[{issue.severity}] {issue.code}</span>{' '}
                      ({issue.ref}): {issue.detail}
                    </li>
                  ))}
                </ul>
              )}
            </div>
          )}
        </div>

        {/* Egg types (Phase 13A) */}
        <C06_SectionHeader title="Egg types" />
        <div className="bg-surface rounded-2xl p-4 shadow-card flex flex-col gap-3">
          {eggTypeError && <p className="text-[12px] text-danger">{eggTypeError}</p>}
          {(eggProducts ?? []).map((prod) => (
            <div key={prod.id} className="flex items-center justify-between gap-2 py-1.5 border-b border-soft last:border-b-0">
              {editingEggId === prod.id ? (
                <div className="flex-1 flex items-center gap-2">
                  <input
                    type="text"
                    value={editingEggName}
                    onChange={(e) => setEditingEggName(e.target.value)}
                    aria-label="Edit egg type name"
                    className="flex-1 h-9 px-2.5 rounded-lg bg-soft border border-border-subtle text-[13px]"
                  />
                  <button
                    type="button"
                    onClick={() => void handleRenameEggType(prod.id)}
                    className="text-[12px] font-semibold text-primary px-2 py-1"
                  >
                    Save
                  </button>
                  <button
                    type="button"
                    onClick={() => setEditingEggId(null)}
                    className="text-[12px] text-muted px-1 py-1"
                  >
                    Cancel
                  </button>
                </div>
              ) : (
                <>
                  <div className="min-w-0">
                    <p className={`text-[14px] font-medium truncate ${prod.is_active === false ? 'line-through text-muted' : 'text-ink'}`}>
                      {prod.name}
                    </p>
                  </div>
                  <div className="flex items-center gap-2 shrink-0">
                    <button
                      type="button"
                      onClick={() => {
                        setEditingEggId(prod.id);
                        setEditingEggName(prod.name);
                      }}
                      className="text-[12px] font-semibold text-primary px-2 py-1"
                    >
                      Rename
                    </button>
                    <button
                      type="button"
                      onClick={() => void handleToggleEggActive(prod.id, prod.is_active !== false)}
                      className="text-[12px] font-semibold text-muted px-2 py-1"
                    >
                      {prod.is_active === false ? 'Activate' : 'Deactivate'}
                    </button>
                  </div>
                </>
              )}
            </div>
          ))}
          <div className="flex items-center gap-2 pt-1">
            <input
              type="text"
              placeholder="New egg type..."
              value={newEggName}
              onChange={(e) => setNewEggName(e.target.value)}
              className="flex-1 h-9 px-3 rounded-xl bg-soft border border-border-subtle text-[13px]"
            />
            <C11_Button type="button" size="md" variant="soft" onClick={() => void handleAddEggType()}>
              Add
            </C11_Button>
          </div>
        </div>

        {/* About / Build Info (Phase 13A) */}
        <C06_SectionHeader title="About" />
        <div className="bg-surface rounded-2xl p-4 shadow-card flex flex-col gap-1 text-[12px] text-muted">
          <p>
            Version: <strong className="text-ink font-mono">{typeof __APP_COMMIT_HASH__ !== 'undefined' ? __APP_COMMIT_HASH__ : 'dev'}</strong>
          </p>
          <p>
            Built: <span className="font-mono">{typeof __APP_BUILD_TIME__ !== 'undefined' ? __APP_BUILD_TIME__ : 'local'}</span>
          </p>
        </div>

        {/* Sync status & configuration */}
        <C06_SectionHeader title="Sync" />
        <div className="bg-surface rounded-2xl p-4 shadow-card flex flex-col gap-2.5">
          {!isSupabaseConfigured() ? (
            <div className="bg-warning-bg text-warning rounded-xl px-3 py-2.5 text-[12px] font-medium">
              Supabase is not configured (<code className="font-mono">VITE_SUPABASE_URL</code> /{' '}
              <code className="font-mono">VITE_SUPABASE_ANON_KEY</code> missing). Cloud sync is disabled.
            </div>
          ) : !getStoredAuthMeta()?.businessId ? (
            <div className="bg-warning-bg text-warning rounded-xl px-3 py-2.5 text-[12px] font-medium">
              Your account is not linked to a business yet. Run <code className="font-mono">supabase/bootstrap.sql</code> in Supabase SQL Editor and sign in again.
            </div>
          ) : (
            <div className="flex items-center justify-between gap-2">
              <div className="min-w-0">
                <p className="text-[13px] font-semibold text-ink truncate">
                  {getStoredAuthMeta()?.email || 'Connected'}
                </p>
                <p className="text-[11px] text-muted truncate">
                  Business: {getStoredAuthMeta()?.businessId}
                </p>
              </div>
              <button
                type="button"
                disabled={syncing}
                onClick={async () => {
                  setSyncing(true);
                  try {
                    await syncNow();
                  } finally {
                    setSyncing(false);
                  }
                }}
                className="min-h-[36px] px-3 rounded-lg bg-soft text-primary text-[12px] font-semibold shrink-0 disabled:opacity-60 flex items-center"
              >
                <span className={syncing ? 'inline-block animate-spin mr-1.5' : 'hidden'}>◌</span>
                {syncing ? 'Syncing...' : 'Sync now'}
              </button>
            </div>
          )}
          {isSupabaseConfigured() && getStoredAuthMeta()?.businessId && (
            <div className="flex items-center justify-between gap-2 pt-2 mt-2 border-t border-border-subtle">
              <div>
                <p className="text-[12px] font-semibold text-ink">Auto-sync</p>
                <p className="text-[11px] text-muted">Sync automatically in background</p>
              </div>
              <button
                type="button"
                role="switch"
                aria-checked={autoSync}
                onClick={() => {
                  const next = !autoSync;
                  setAutoSync(next);
                  setAutoSyncEnabled(next);
                  showToast(next ? 'Auto-sync enabled' : 'Auto-sync paused');
                }}
                className={`px-3 py-1.5 rounded-full text-[12px] font-semibold transition-colors ${
                  autoSync ? 'bg-primary text-white' : 'bg-surface-alt text-muted'
                }`}
              >
                {autoSync ? 'ON' : 'OFF'}
              </button>
            </div>
          )}
          {isSupabaseConfigured() && getStoredAuthMeta()?.businessId && (
            <div className="pt-2 mt-2 border-t border-border-subtle flex flex-col gap-2">
              <div className="flex items-center justify-between gap-2">
                <span className="text-[12px] font-semibold text-ink">Cloud vs Local</span>
                <button
                  type="button"
                  disabled={comparing}
                  onClick={async () => {
                    const bizId = getStoredAuthMeta()?.businessId;
                    if (!bizId) return;
                    setComparing(true);
                    try {
                      const rows = await compareLocalAndCloud(bizId);
                      setCompareRows(rows);
                      setSyncHistory(getSyncHistory());
                    } finally {
                      setComparing(false);
                    }
                  }}
                  className="px-3 py-1 rounded-lg bg-soft text-primary text-[12px] font-semibold disabled:opacity-60"
                >
                  {comparing ? 'Comparing...' : 'Compare'}
                </button>
              </div>
              {compareRows && (
                <div className="text-[11px] border border-border-subtle rounded-xl overflow-hidden">
                  <div className="grid grid-cols-4 bg-surface-alt px-2.5 py-1.5 font-semibold text-muted">
                    <span>Table</span>
                    <span className="text-right">Local</span>
                    <span className="text-right">Cloud</span>
                    <span className="text-right">Status</span>
                  </div>
                  {compareRows.map((r) => (
                    <div key={r.table} className="grid grid-cols-4 px-2.5 py-1 border-t border-border-subtle">
                      <span className="truncate text-ink">{r.table}</span>
                      <span className="text-right">{r.localCount}</span>
                      <span className="text-right">{r.cloudCount < 0 ? 'ERR' : r.cloudCount}</span>
                      <span className={`text-right font-semibold ${r.diff === 0 ? 'text-success' : 'text-warning'}`}>
                        {r.cloudCount < 0 ? 'Error' : r.diff === 0 ? 'Match' : `Diff ${r.diff > 0 ? `+${r.diff}` : r.diff}`}
                      </span>
                    </div>
                  ))}
                </div>
              )}
              {syncHistory.length > 0 && (
                <details className="text-[11px] text-muted">
                  <summary className="cursor-pointer font-semibold text-ink">
                    Recent Sync History ({syncHistory.length})
                  </summary>
                  <div className="mt-1.5 flex flex-col gap-1 max-h-40 overflow-y-auto">
                    {syncHistory.slice(0, 20).map((h, i) => (
                      <div key={`${h.timestamp}-${i}`} className="flex justify-between gap-2 border-b border-border-subtle pb-1">
                        <span className="truncate">
                          {h.direction.toUpperCase()} {h.table} ({h.count})
                        </span>
                        <span className={h.status === 'ok' ? 'text-success' : 'text-danger'}>
                          {h.status === 'ok' ? 'OK' : 'ERR'}
                        </span>
                      </div>
                    ))}
                  </div>
                </details>
              )}
            </div>
          )}
        </div>

        {/* Sync problems */}
        <div className="flex items-center justify-between">
          <C06_SectionHeader title="Sync problems" />
          {failedSyncs && failedSyncs.length > 0 && (
            <button
              type="button"
              onClick={async () => {
                for (const entry of failedSyncs) {
                  await retryFailedSyncEntry(entry.id);
                }
                await reloadFailedSyncs();
                showToast('Retrying all failed sync entries...');
              }}
              className="min-h-[30px] px-3 rounded-lg bg-soft text-primary text-[12px] font-semibold"
            >
              Retry all
            </button>
          )}
        </div>
        <div id="sync-problems" className="bg-surface rounded-2xl p-4 shadow-card flex flex-col gap-2.5">
          {!failedSyncs || failedSyncs.length === 0 ? (
            <p className="text-[12px] text-muted">No failed sync entries.</p>
          ) : (
            failedSyncs.map((entry) => (
              <div
                key={entry.id}
                className="flex items-start justify-between gap-2 pb-2 border-b border-border-subtle last:border-b-0 last:pb-0"
              >
                <div className="min-w-0 flex-1">
                  <p className="text-[12px] font-semibold text-ink">
                    {entry.table_name} ({entry.operation})
                  </p>
                  <p className="text-[11px] text-danger break-words">
                    {entry.error_message || 'Sync failed'}
                  </p>
                </div>
                <div className="flex items-center gap-1.5 shrink-0">
                  <button
                    type="button"
                    onClick={async () => {
                      await retryFailedSyncEntry(entry.id);
                      await reloadFailedSyncs();
                      showToast('Retrying sync entry...');
                    }}
                    className="min-h-[34px] px-3 rounded-lg bg-soft text-primary text-[12px] font-semibold shrink-0"
                  >
                    Retry
                  </button>
                  <button
                    type="button"
                    onClick={async () => {
                      await db.sync_queue.delete(entry.id);
                      await reloadFailedSyncs();
                      showToast('Dismissed sync entry');
                    }}
                    className="min-h-[34px] px-2.5 rounded-lg bg-surface-alt text-muted text-[12px] font-semibold shrink-0"
                  >
                    Dismiss
                  </button>
                </div>
              </div>
            ))
          )}
        </div>

        {/* Log out button */}
        <div className="mt-auto">
          <button
            type="button"
            onClick={() => setShowLogoutModal(true)}
            className="w-full min-h-[44px] bg-danger text-white text-[16px] font-semibold rounded-xl py-3"
          >
            Log out
          </button>
        </div>
      </div>

      {/* Business Details Modal */}
      {showBusinessModal && (
        <div
          className="fixed inset-0 z-50 bg-black/40 flex items-end sm:items-center justify-center p-4"
          role="dialog"
          aria-modal="true"
          aria-label="Business details"
        >
          <form
            onSubmit={handleSaveBusiness}
            className="bg-surface w-full max-w-[400px] rounded-2xl p-5 shadow-xl flex flex-col gap-3 max-h-[90vh] overflow-y-auto"
          >
            <h2 className="text-[18px] font-bold text-deep">Business details</h2>
            <C10_FormField
              label="Business name"
              value={draftProfile.business_name}
              onChange={(e) => setDraftProfile((p) => ({ ...p, business_name: e.target.value }))}
            />
            <C10_FormField
              label="Business name (Urdu)"
              value={draftProfile.name_urdu}
              dir="rtl"
              onChange={(e) => setDraftProfile((p) => ({ ...p, name_urdu: e.target.value }))}
            />
            <C10_FormField
              label="Owner name"
              value={draftProfile.owner_name}
              onChange={(e) => setDraftProfile((p) => ({ ...p, owner_name: e.target.value }))}
            />
            <div className="grid grid-cols-2 gap-3">
              <C10_FormField
                label="Phone 1"
                value={draftProfile.phone_1}
                onChange={(e) => setDraftProfile((p) => ({ ...p, phone_1: e.target.value }))}
              />
              <C10_FormField
                label="Phone 2"
                value={draftProfile.phone_2}
                onChange={(e) => setDraftProfile((p) => ({ ...p, phone_2: e.target.value }))}
              />
            </div>
            <C10_FormField
              label="Address"
              value={draftProfile.address}
              onChange={(e) => setDraftProfile((p) => ({ ...p, address: e.target.value }))}
            />
            <div className="grid grid-cols-2 gap-3 pt-2">
              <C11_Button
                type="button"
                variant="soft"
                size="md"
                onClick={() => setShowBusinessModal(false)}
              >
                Cancel
              </C11_Button>
              <C11_Button type="submit" size="md">
                Save
              </C11_Button>
            </div>
          </form>
        </div>
      )}

      {/* Erase All Local Data Confirmation Modal */}
      {showEraseModal && (
        <div
          className="fixed inset-0 z-50 bg-black/40 flex items-center justify-center p-4"
          role="dialog"
          aria-modal="true"
          aria-label="Erase all local data"
        >
          <div className="bg-surface w-full max-w-[380px] rounded-2xl p-5 shadow-xl flex flex-col gap-3">
            <h2 className="text-[18px] font-bold text-danger">Erase all local data?</h2>
            <p className="text-[13px] text-muted">
              This will permanently delete all customers, suppliers, bills, payments, expenses, and
              stock movements from this device. Type <strong className="text-ink">ERASE</strong> to
              confirm.
            </p>
            <C10_FormField
              label="Confirmation"
              value={eraseConfirmText}
              onChange={(e) => setEraseConfirmText(e.target.value)}
              placeholder="Type ERASE"
            />
            <div className="grid grid-cols-2 gap-3 pt-1">
              <C11_Button
                type="button"
                variant="soft"
                size="md"
                onClick={() => setShowEraseModal(false)}
              >
                Cancel
              </C11_Button>
              <C11_Button
                type="button"
                variant="danger"
                size="md"
                disabled={busy || eraseConfirmText.trim().toUpperCase() !== 'ERASE'}
                onClick={handleEraseAll}
              >
                {busy ? 'Erasing...' : 'Erase'}
              </C11_Button>
            </div>
          </div>
        </div>
      )}

      {/* Invoices Modal (B4) */}
      {showInvoiceModal && (
        <div
          className="fixed inset-0 z-50 bg-black/40 flex items-end sm:items-center justify-center p-4"
          role="dialog"
          aria-modal="true"
          aria-label="Invoice settings"
        >
          <form
            onSubmit={handleSaveInvoices}
            className="bg-surface w-full max-w-[400px] rounded-2xl p-5 shadow-xl flex flex-col gap-3 max-h-[90vh] overflow-y-auto"
          >
            <h2 className="text-[18px] font-bold text-deep">Invoices &amp; Numbering</h2>
            <div className="grid grid-cols-2 gap-3">
              <C10_FormField
                label="Sale prefix"
                value={draftInv.sale_prefix}
                onChange={(e) => setDraftInv((p) => ({ ...p, sale_prefix: e.target.value }))}
              />
              <C10_FormField
                label="Padding digits"
                type="number"
                min={1}
                max={8}
                value={String(draftInv.sale_padding)}
                onChange={(e) =>
                  setDraftInv((p) => ({
                    ...p,
                    sale_padding: Number.parseInt(e.target.value, 10) || 4,
                  }))
                }
              />
            </div>
            <C10_FormField
              label="Next invoice number"
              type="number"
              min={1}
              value={saleNextSeq}
              onChange={(e) => setSaleNextSeq(e.target.value)}
            />
            {hasSales && (
              <p className="text-[11px] text-muted -mt-1">
                Invoices already exist; next number can only be increased.
              </p>
            )}
            <C10_FormField
              label="Purchase prefix"
              value={draftInv.purchase_prefix}
              onChange={(e) => setDraftInv((p) => ({ ...p, purchase_prefix: e.target.value }))}
            />
            <div className="grid grid-cols-2 gap-3">
              <C10_FormField
                label="Estimate prefix"
                value={draftInv.estimate_prefix}
                onChange={(e) => setDraftInv((p) => ({ ...p, estimate_prefix: e.target.value }))}
              />
              <C10_FormField
                label="Estimate validity (days)"
                type="number"
                min={1}
                value={String(draftInv.estimate_valid_days)}
                onChange={(e) =>
                  setDraftInv((p) => ({
                    ...p,
                    estimate_valid_days: Number.parseInt(e.target.value, 10) || 7,
                  }))
                }
              />
            </div>
            <label className="flex items-center justify-between py-2 cursor-pointer">
              <span className="text-[13px] font-medium text-ink">
                Show previous balance on invoice PDF
              </span>
              <input
                type="checkbox"
                checked={draftInv.show_previous_balance}
                onChange={(e) =>
                  setDraftInv((p) => ({ ...p, show_previous_balance: e.target.checked }))
                }
                className="w-5 h-5 accent-primary"
              />
            </label>
            <div className="flex items-center justify-between gap-3 py-2">
              <label
                htmlFor="payment-allocation-opening"
                className="text-[13px] font-medium text-ink"
              >
                Payments settle: Bills first / Opening balance first
              </label>
              <select
                id="payment-allocation-opening"
                value={draftInv.payment_allocation_opening}
                onChange={(e) =>
                  setDraftInv((p) => ({
                    ...p,
                    payment_allocation_opening:
                      e.target.value === 'first' ? 'first' : 'last',
                  }))
                }
                className="shrink-0 rounded-lg border border-border-subtle bg-surface px-2 py-1.5 text-[13px] text-ink"
              >
                <option value="last">Bills first</option>
                <option value="first">Opening balance first</option>
              </select>
            </div>
            <p className="text-[12px] text-primary bg-soft rounded-lg px-3 py-2">
              Preview:{' '}
              <strong>
                {formatBillNumber(
                  draftInv.sale_prefix || 'INV-',
                  Number.parseInt(saleNextSeq, 10) || 1,
                  draftInv.sale_padding
                )}
              </strong>
            </p>
            {invError && <p className="text-[12px] text-danger">{invError}</p>}
            <div className="grid grid-cols-2 gap-3 pt-2">
              <C11_Button
                type="button"
                variant="soft"
                size="md"
                onClick={() => setShowInvoiceModal(false)}
              >
                Cancel
              </C11_Button>
              <C11_Button type="submit" size="md">
                Save
              </C11_Button>
            </div>
          </form>
        </div>
      )}

      {/* Backdated entry dates modal (Phase 3) */}
      {showDateModal && (
        <div
          className="fixed inset-0 z-50 bg-black/40 flex items-end sm:items-center justify-center p-4"
          role="dialog"
          aria-modal="true"
          aria-label="Backdated entry settings"
        >
          <form
            onSubmit={(e) => {
              e.preventDefault();
              const n = Number.parseInt(maxDaysBack, 10);
              setMaxDaysBack(Number.isFinite(n) && n >= 1 ? n : getMaxDaysBack());
              showToast('Entry date settings saved.');
              setShowDateModal(false);
            }}
            className="bg-surface w-full max-w-[400px] rounded-2xl p-5 shadow-xl flex flex-col gap-3"
          >
            <h2 className="text-[18px] font-bold text-deep">Backdated entries</h2>
            <C10_FormField
              label="Max days back"
              type="number"
              min={1}
              value={maxDaysBack}
              onChange={(e) => setMaxDaysBackState(e.target.value)}
            />
            <p className="text-[12px] text-muted">
              How far back a sale, purchase, estimate, payment, expense or stock entry may be
              dated. Default 1825 days (about 5 years). Future dates are never allowed.
            </p>
            <div className="grid grid-cols-2 gap-3 pt-2">
              <C11_Button
                type="button"
                variant="soft"
                size="md"
                onClick={() => setShowDateModal(false)}
              >
                Cancel
              </C11_Button>
              <C11_Button type="submit" size="md">
                Save
              </C11_Button>
            </div>
          </form>
        </div>
      )}

      {/* WhatsApp reminder templates modal (Phase 4.2) */}
      {showWaModal && (
        <div
          className="fixed inset-0 z-50 bg-black/40 flex items-end sm:items-center justify-center p-4"
          role="dialog"
          aria-modal="true"
          aria-label="WhatsApp reminder templates"
        >
          <form
            onSubmit={(e) => {
              e.preventDefault();
              const saved: ReminderSettings = { ...draftWa, en: draftWa.en.trim(), ur: draftWa.ur.trim() };
              setReminderSettings(saved);
              setWaSettings(saved);
              showToast('WhatsApp reminder saved.');
              setShowWaModal(false);
            }}
            className="bg-surface w-full max-w-[400px] rounded-2xl p-5 shadow-xl flex flex-col gap-3"
          >
            <h2 className="text-[18px] font-bold text-deep">WhatsApp reminders</h2>
            <p className="text-[12px] text-muted">
              Message sent when you tap Remind on a customer. Placeholders: {'{name}'}, {'{amount}'} and{' '}
              {'{business}'} — {'{amount}'} shows as “PKR 42,500”. Saving an empty message restores the default.
            </p>
            <div className="flex gap-2">
              <C05_FilterChip
                label="Roman Urdu"
                active={draftWa.language === 'ur'}
                onClick={() => setDraftWa((p) => ({ ...p, language: 'ur' }))}
              />
              <C05_FilterChip
                label="English"
                active={draftWa.language === 'en'}
                onClick={() => setDraftWa((p) => ({ ...p, language: 'en' }))}
              />
            </div>
            <label className="text-[12px] text-muted font-medium">
              {draftWa.language === 'en' ? 'English message' : 'Roman Urdu message'}
              <textarea
                value={draftWa[draftWa.language]}
                onChange={(e) => setDraftWa((p) => ({ ...p, [p.language]: e.target.value }))}
                rows={4}
                className="mt-1.5 w-full rounded-xl border border-border-subtle bg-surface px-3 py-2.5 text-[13px] text-ink focus:outline-none focus:ring-2 focus:ring-primary resize-none"
              />
            </label>
            <div className="grid grid-cols-2 gap-3 pt-2">
              <C11_Button
                type="button"
                variant="soft"
                size="md"
                onClick={() => setShowWaModal(false)}
              >
                Cancel
              </C11_Button>
              <C11_Button type="submit" size="md">
                Save
              </C11_Button>
            </div>
          </form>
        </div>
      )}

      {showStockModal && (
        <div
          className="fixed inset-0 z-50 bg-black/40 flex items-center justify-center p-4"
          role="dialog"
          aria-modal="true"
          aria-label="Stock settings"
        >
          <form
            onSubmit={(e) => {
              e.preventDefault();
              const ept = Math.max(1, Math.round(Number(eggsPerTrayDraft) || 30));
              const tpc = Math.max(1, Math.round(Number(traysPerCrateDraft) || 12));
              setEggsPerTray(ept);
              setTraysPerCrate(tpc);
              const qty = Math.max(0, Math.round(Number(lowStockQty) || 0));
              setLowStockThresholdPieces(toBasePieces(qty, lowStockUnit, getUnitPackSize(lowStockUnit, ept, tpc)));
              showToast('Stock settings saved.');
              setShowStockModal(false);
            }}
            className="bg-surface w-full max-w-[380px] rounded-2xl p-5 shadow-xl flex flex-col gap-3"
          >
            <h2 className="text-[18px] font-bold text-deep">Stock</h2>
            <div className="grid grid-cols-2 gap-3">
              <C10_FormField
                label="Eggs per tray"
                type="number"
                min={1}
                step={1}
                value={eggsPerTrayDraft}
                onChange={(e) => setEggsPerTrayDraft(e.target.value)}
              />
              <C10_FormField
                label="Trays per crate"
                type="number"
                min={1}
                step={1}
                value={traysPerCrateDraft}
                onChange={(e) => setTraysPerCrateDraft(e.target.value)}
              />
            </div>
            <p className="text-[11px] font-semibold text-primary">
              1 crate = {Math.max(1, Math.round(Number(eggsPerTrayDraft) || 30)) * Math.max(1, Math.round(Number(traysPerCrateDraft) || 12))} eggs
            </p>
            <p className="text-[12px] text-muted">
              Alert when total egg stock falls at or below this threshold.
            </p>
            <div className="grid grid-cols-3 gap-2">
              {EGG_BILL_UNITS.map((u) => (
                <button
                  key={u}
                  type="button"
                  onClick={() => setLowStockUnit(u)}
                  className={`min-h-[40px] rounded-xl text-[12px] font-semibold border ${
                    lowStockUnit === u
                      ? 'bg-primary text-white border-primary'
                      : 'bg-surface text-ink border-border-subtle'
                  }`}
                >
                  {u === 'crate' ? 'Crate' : u === 'tray' ? 'Tray' : 'Pc'}
                </button>
              ))}
            </div>
            <C10_FormField
              label={`Threshold (${lowStockUnit})`}
              type="number"
              min={0}
              step={1}
              value={lowStockQty}
              onChange={(e) => setLowStockQty(e.target.value)}
            />
            <p className="text-[11px] text-muted">
              = {toBasePieces(Math.max(0, Math.round(Number(lowStockQty) || 0)), lowStockUnit, getUnitPackSize(lowStockUnit)).toLocaleString()} eggs
            </p>
            <div className="grid grid-cols-2 gap-3 pt-1">
              <C11_Button type="button" variant="soft" size="md" onClick={() => setShowStockModal(false)}>
                Cancel
              </C11_Button>
              <C11_Button type="submit" size="md">
                Save
              </C11_Button>
            </div>
          </form>
        </div>
      )}

      <S45_LogoutConfirmModal open={showLogoutModal} onClose={() => setShowLogoutModal(false)} />
    </C01_MobileShell>
  );
}
