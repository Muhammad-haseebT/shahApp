import { useEffect } from 'react';
import { PwaUpdatePrompt } from './components/PwaUpdatePrompt';
import { UpgradeGate } from './components/UpgradeGate';
import { settingsRepo } from './repositories';
import { AppRouter } from './routes/AppRouter';
import { startSyncLifecycle } from './sync';

export function AppReadyShell() {
  useEffect(() => {
    void settingsRepo.initializeWorkspace().catch(() => {});
    if (typeof navigator !== 'undefined' && navigator.storage?.persist) {
      void navigator.storage.persist().catch(() => {
        // Ignore storage persistence errors on unsupported browsers
      });
    }
    return startSyncLifecycle();
  }, []);

  return (
    <>
      <AppRouter />
      <PwaUpdatePrompt />
    </>
  );
}

export function App() {
  return (
    <UpgradeGate>
      <AppReadyShell />
    </UpgradeGate>
  );
}

export default App;
