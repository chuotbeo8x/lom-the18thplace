import { useCallback, useRef, useState } from 'react';
import { localizeAppError } from '../services/errorLocalization';
import { buildClientRequestId, newClientRequestSeed, type ClientRequestOptions } from '../services/clientRequestKey';

// Keep the current form open on rejection and ignore repeated submissions while
// the same mutation is pending. Canonical integrity still belongs to the RPC/RLS.
//
// requestOptions(payload) gives the duplicate-protection key for a save: resending
// the same content after an error reuses the key, and the key changes once a save
// succeeds (see clientRequestKey.ts).
export function useMutation() {
  const pending = useRef(false);
  const requestSeed = useRef<string | undefined>(undefined);
  const [mutationPending, setPending] = useState(false);
  const [mutationError, setError] = useState<string>();

  const clearError = useCallback(() => {
    setError(undefined);
  }, []);

  const requestOptions = useCallback((payload: unknown): ClientRequestOptions => {
    if (!requestSeed.current) requestSeed.current = newClientRequestSeed();
    return { clientRequestId: buildClientRequestId(requestSeed.current, payload) };
  }, []);

  // The action may return false when the save did not go through but should not be
  // shown as a thrown error (e.g. a result object with success: false). The key is
  // then kept, so pressing Save again resends the same key.
  const runMutation = async (action: () => Promise<void | boolean>): Promise<boolean> => {
    if (pending.current) return false;
    pending.current = true;
    setPending(true);
    setError(undefined);
    try {
      const saved = await action();
      if (saved !== false) requestSeed.current = undefined;
      return true;
    } catch (error) {
      setError(localizeAppError(error));
      return false;
    } finally {
      pending.current = false;
      setPending(false);
    }
  };

  return { runMutation, requestOptions, mutationPending, mutationError, clearError };
}
