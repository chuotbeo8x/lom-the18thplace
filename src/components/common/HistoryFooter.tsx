import React, { useState } from 'react';
import { vi } from '../../locales/vi';

interface HistoryFooterProps {
  note: string;
  /** Shown when present: loads older history. */
  onLoadMore?: () => Promise<void>;
  loadMoreLabel?: string;
}

/** Tells staff how much history is shown and lets them load older entries. */
export const HistoryFooter: React.FC<HistoryFooterProps> = ({ note, onLoadMore, loadMoreLabel = vi.history.loadMore }) => {
  const [pending, setPending] = useState(false);
  const [failed, setFailed] = useState(false);

  const loadMore = async () => {
    if (!onLoadMore) return;
    setPending(true);
    setFailed(false);
    try {
      await onLoadMore();
    } catch {
      setFailed(true);
    } finally {
      setPending(false);
    }
  };

  return (
    <div className="flex flex-col items-center gap-2 px-4 py-4 text-center text-xs text-slate-600 sm:flex-row sm:justify-between sm:text-left">
      <span className="min-w-0 break-words">{note}</span>
      {onLoadMore && (
        <button
          type="button"
          disabled={pending}
          onClick={() => void loadMore()}
          className="min-h-11 shrink-0 rounded-lg border border-slate-300 bg-white px-3 text-xs font-semibold text-slate-700 hover:bg-slate-50 disabled:opacity-50 lg:min-h-10"
        >
          {pending ? vi.history.loading : loadMoreLabel}
        </button>
      )}
      {failed && <span role="alert" className="text-rose-700">{vi.history.loadFailed}</span>}
    </div>
  );
};
