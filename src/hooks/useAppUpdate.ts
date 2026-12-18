import { useEffect, useState } from 'react';
import { hasNewerBuild } from '../services/appUpdate';

/** How often an open tab asks the server which release is live. */
export const APP_UPDATE_CHECK_INTERVAL_MS = 15 * 60 * 1000;

/**
 * True once the server is serving a newer release than this tab, or a screen's
 * code file failed to load (the usual sign of a tab left open across a deploy).
 * Checks when the tab comes back to the front, when the network returns, and
 * every 15 minutes.
 */
const defaultCheck = () => hasNewerBuild();

export function useAppUpdate(check: () => Promise<boolean> = defaultCheck): boolean {
  const [updateAvailable, setUpdateAvailable] = useState(false);

  useEffect(() => {
    if (typeof window === 'undefined' || typeof window.addEventListener !== 'function') return;
    let cancelled = false;
    let running = false;

    const runCheck = () => {
      if (running || cancelled) return;
      if (typeof document !== 'undefined' && document.visibilityState === 'hidden') return;
      running = true;
      void check()
        .then((newer) => {
          if (newer && !cancelled) setUpdateAvailable(true);
        })
        .catch(() => undefined)
        .finally(() => {
          running = false;
        });
    };
    const markUpdate = () => setUpdateAvailable(true);

    const page = typeof document !== 'undefined' ? document : undefined;
    window.addEventListener('vite:preloadError', markUpdate);
    window.addEventListener('online', runCheck);
    page?.addEventListener?.('visibilitychange', runCheck);
    const timer = globalThis.setInterval(runCheck, APP_UPDATE_CHECK_INTERVAL_MS);

    return () => {
      cancelled = true;
      window.removeEventListener?.('vite:preloadError', markUpdate);
      window.removeEventListener?.('online', runCheck);
      page?.removeEventListener?.('visibilitychange', runCheck);
      globalThis.clearInterval(timer);
    };
  }, [check]);

  return updateAvailable;
}
