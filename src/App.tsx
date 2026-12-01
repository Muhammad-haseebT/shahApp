import { useEffect } from 'react';
import { PwaUpdatePrompt } from './components/PwaUpdatePrompt';
import { settingsRepo } from './repositories';
import { AppRouter } from './routes/AppRouter';
import { startSyncLifecycle } from './sync';

export function App() {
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

export default App;
