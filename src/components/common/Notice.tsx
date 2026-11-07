import { vi } from '../../locales/vi';
import React, { useEffect, useRef } from 'react';
import { AlertTriangle, CheckCircle2, X, XCircle } from 'lucide-react';

export type NoticeTone = 'error' | 'warning' | 'success';
export interface NoticeMessage { tone: NoticeTone; text: string }

const TONES: Record<NoticeTone, { box: string; icon: React.ComponentType<{ className?: string }> }> = {
  error: { box: 'border-rose-200 bg-rose-50 text-rose-800', icon: XCircle },
  warning: { box: 'border-amber-200 bg-amber-50 text-amber-800', icon: AlertTriangle },
  success: { box: 'border-emerald-200 bg-emerald-50 text-emerald-800', icon: CheckCircle2 },
};

/**
 * In-page result message for an action (instead of the browser's native alert dialog). It is pinned
 * to the bottom of the viewport so it stays visible wherever the action was taken,
 * and is announced by screen readers. Errors and warnings stay until dismissed; a
 * success message clears itself after a few seconds.
 */
export const SUCCESS_NOTICE_MS = 5000;

export const Notice: React.FC<{ notice: NoticeMessage | null; onDismiss: () => void }> = ({ notice, onDismiss }) => {
  const dismissRef = useRef(onDismiss);
  dismissRef.current = onDismiss;
  useEffect(() => {
    if (notice?.tone !== 'success') return;
    const timer = setTimeout(() => dismissRef.current(), SUCCESS_NOTICE_MS);
    return () => clearTimeout(timer);
  }, [notice]);

  if (!notice) return null;
  const { box, icon: Icon } = TONES[notice.tone];
  return (
    <div className="pointer-events-none fixed inset-x-0 bottom-4 z-[45] flex justify-center px-3">
      <div
        role={notice.tone === 'error' ? 'alert' : 'status'}
        className={`pointer-events-auto flex w-full max-w-lg items-start gap-2 rounded-xl border px-4 py-3 text-sm shadow-lg ${box}`}
      >
        <Icon className="mt-0.5 h-4 w-4 shrink-0" />
        <p className="min-w-0 flex-1 break-words">{notice.text}</p>
        <button
          type="button"
          aria-label={vi.screens.notice.dongThongBao}
          onClick={onDismiss}
          className="-m-2 flex min-h-11 min-w-11 shrink-0 items-center justify-center rounded-lg hover:bg-black/5"
        >
          <X className="h-4 w-4" />
        </button>
      </div>
    </div>
  );
};
