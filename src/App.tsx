import { useEffect } from 'react';
import { AppRouter } from './routes/AppRouter';

export function App() {
  useEffect(() => {
    if (typeof navigator !== 'undefined' && navigator.storage?.persist) {
      void navigator.storage.persist().catch(() => {
        // Ignore storage persistence errors on unsupported browsers
      });
    }
  }, []);

  return <AppRouter />;
}

export default App;
