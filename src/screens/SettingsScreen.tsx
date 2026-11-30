import { useRef, useState, type ChangeEvent } from 'react';
import { useNavigate } from 'react-router-dom';
import { C01_MobileShell } from '../components/C01_MobileShell';
import { C03_Header } from '../components/C03_Header';
import { C06_SectionHeader } from '../components/C06_SectionHeader';
import { C11_Button } from '../components/C11_Button';
import { C14_SummaryCard } from '../components/C14_SummaryCard';
import { useCurrentUser } from '../hooks/useCurrentUser';
import { getTodayISODate } from '../lib/formatters';
import { settingsRepo } from '../repositories';
import { useUIStore } from '../store/uiStore';

export function SettingsScreen() {
  const navigate = useNavigate();
  const user = useCurrentUser();
  const setLoggedIn = useUIStore((s) => s.setLoggedIn);
  const showToast = useUIStore((s) => s.showToast);
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const [busy, setBusy] = useState(false);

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
      await settingsRepo.eraseAllLocalData();
      showToast('All local data erased.');
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Erase failed.');
    } finally {
      setBusy(false);
    }
  };

  const handleLogout = () => {
    setLoggedIn(false);
    navigate('/login', { replace: true });
  };

  return (
    <C01_MobileShell>
      <C03_Header title="Settings" backTo="/dashboard" />

      <div className="flex-1 px-4 pb-8 flex flex-col gap-5">
        <C14_SummaryCard
          rows={[
            { label: 'Active User', value: user.name, tone: 'primary' },
            { label: 'Role', value: user.role, tone: 'ink' },
            { label: 'Business ID', value: user.business_id, tone: 'ink' },
          ]}
        />

        <div className="flex flex-col gap-3">
          <C06_SectionHeader title="Local Data & Backup" />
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
            Erase all local data
          </C11_Button>
        </div>

        <div className="mt-auto pt-4">
          <C11_Button variant="soft" size="md" onClick={handleLogout}>
            Log out
          </C11_Button>
        </div>
      </div>
    </C01_MobileShell>
  );
}
