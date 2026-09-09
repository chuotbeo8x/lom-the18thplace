import { useRef, useState } from 'react';

// Keep the current form open on rejection and ignore repeated submissions while
// the same mutation is pending. Canonical integrity still belongs to the RPC/RLS.
export function useMutation() {
  const pending = useRef(false);
  const [mutationPending, setPending] = useState(false);
  const [mutationError, setError] = useState<string>();
  const runMutation = async (action: () => Promise<void>) => {
    if (pending.current) return;
    pending.current = true;
    setPending(true);
    setError(undefined);
    try { await action(); }
    catch (error) { setError(error instanceof Error ? error.message : String((error as { message?: string })?.message || 'Thao tác thất bại.')); }
    finally { pending.current = false; setPending(false); }
  };
  return { runMutation, mutationPending, mutationError };
}
