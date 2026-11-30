import { useRef, useState, type ChangeEvent } from 'react';
import { useNavigate } from 'react-router-dom';
import { C01_MobileShell } from '../components/C01_MobileShell';
import { C03_Header } from '../components/C03_Header';
import { C06_SectionHeader } from '../components/C06_SectionHeader';
import { C11_Button } from '../components/C11_Button';
import { Icon } from '../components/Icon';
import { useCurrentUser } from '../hooks/useCurrentUser';
import { getTodayISODate } from '../lib/formatters';
import { settingsRepo } from '../repositories';
import { useUIStore } from '../store/uiStore';
import { S45_LogoutConfirmModal } from './S45_LogoutConfirmModal';

export function S41_SettingsScreen() {
  const navigate = useNavigate();
  const user = useCurrentUser();
  const showToast = useUIStore((s) => s.showToast);
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const [busy, setBusy] = useState(false);
  const [showLogoutModal, setShowLogoutModal] = useState(false);

  const initials = user.name
    .split(' ')
    .map((w) => w[0] ?? '')
    .join('')
    .slice(0, 2)
    .toUpperCase();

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

  const handleReset = async () => {
    setBusy(true);
    try {
      await settingsRepo.resetDemoData();
      showToast('Demo egg business data reset.');
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Reset failed.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <C01_MobileShell>
      <C03_Header title="Settings" backTo="/dashboard" />

      <div className="flex-1 px-4 pb-8 flex flex-col gap-5">
        {/* Profile card */}
        <div className="bg-surface rounded-2xl p-4 flex flex-col items-center gap-2 shadow-card">
          <div className="w-14 h-14 rounded-full bg-soft flex items-center justify-center">
            <span className="text-[20px] font-bold text-primary">{initials}</span>
          </div>
          <p className="text-[16px] font-semibold text-ink">{user.name}</p>
          <p className="text-[12px] text-muted">{user.business_name}</p>
          <p className="text-[12px] text-muted">{user.business_name} — Retail</p>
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
            {/* Language picker [NA in spec] */}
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
          <div className="px-4 py-4 flex items-center justify-between min-h-[56px]">
            <div>
              <p className="text-[14px] font-medium text-ink">Business details</p>
              <p className="text-[12px] text-muted">{user.business_name} — Retail</p>
            </div>
            {/* Business details screen [NA in spec] */}
            <Icon name="back" size={18} className="text-muted rotate-180 opacity-40" />
          </div>
        </div>

        {/* Data and backup section */}
        <div className="flex flex-col gap-3">
          <C06_SectionHeader title="Data and backup" />
          <C11_Button variant="primary" size="md" disabled={busy} onClick={handleExport}>
            Export JSON Backup
          </C11_Button>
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
          <C11_Button variant="danger" size="md" disabled={busy} onClick={handleReset}>
            Reset Demo Data
          </C11_Button>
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

      <S45_LogoutConfirmModal open={showLogoutModal} onClose={() => setShowLogoutModal(false)} />
    </C01_MobileShell>
  );
}

