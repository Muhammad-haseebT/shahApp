import { useCallback } from 'react';
import { useNavigate } from 'react-router-dom';

/**
 * History-aware back navigation with a safe fallback for deep links.
 * Uses React Router's history index (`window.history.state?.idx > 0`) to
 * decide whether `navigate(-1)` stays inside the app.
 */
export function useSmartBack(fallback: string = '/') {
  const navigate = useNavigate();

  return useCallback(() => {
    const idx = (window.history.state as { idx?: number } | null)?.idx;
    if (typeof idx === 'number' && idx > 0) {
      navigate(-1);
    } else {
      navigate(fallback, { replace: true });
    }
  }, [navigate, fallback]);
}
