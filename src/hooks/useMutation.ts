import { useCallback, useRef, useState } from 'react';
import { localizeAppError } from '../services/errorLocalization';

// Keep the current form open on rejection and ignore repeated submissions while
// the same mutation is pending. Canonical integrity still belongs to the RPC/RLS.
export function useMutation() {
  const pending = useRef(false);
  const [mutationPending, setPending] = useState(false);
  const [mutationError, setError] = useState<string>();

  const clearError = useCallback(() => {
    setError(undefined);
  }, []);

  const runMutation = async (action: () => Promise<void>): Promise<boolean> => {
    if (pending.current) return false;
    pending.current = true;
    setPending(true);
    setError(undefined);
    try {
      await action();
      return true;
    } catch (error) {
      setError(localizeAppError(error));
      return false;
    } finally {
      pending.current = false;
      setPending(false);
    }
  };

  return { runMutation, mutationPending, mutationError, clearError };
}
