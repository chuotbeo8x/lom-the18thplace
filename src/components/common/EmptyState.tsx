import React from 'react';
import type { LucideIcon } from 'lucide-react';
import { FilterX, Inbox, Plus } from 'lucide-react';
import { vi } from '../../locales/vi';

interface EmptyStateProps {
  icon?: LucideIcon;
  title: string;
  description?: string;
  isFiltered?: boolean;
  onClearFilters?: () => void;
  actionLabel?: string;
  onAction?: () => void;
  compact?: boolean;
}

export const EmptyState: React.FC<EmptyStateProps> = ({
  icon: Icon = Inbox,
  title,
  description,
  isFiltered = false,
  onClearFilters,
  actionLabel,
  onAction,
  compact = false,
}) => {
  const helperText = description ?? (isFiltered ? vi.empty.filteredDescription : vi.empty.noDataDescription);

  return (
    <div
      className={`flex flex-col items-center justify-center rounded-xl border border-dashed border-slate-300 bg-white text-center ${
        compact ? 'px-4 py-6' : 'px-6 py-12'
      }`}
    >
      <div
        className={`flex items-center justify-center rounded-xl bg-slate-100 text-slate-600 ${
          compact ? 'h-10 w-10' : 'h-12 w-12'
        }`}
      >
        <Icon aria-hidden="true" className={compact ? 'h-5 w-5' : 'h-6 w-6'} />
      </div>
      <p className={`mt-3 font-semibold text-slate-800 ${compact ? 'text-sm' : 'text-base'}`}>{title}</p>
      {helperText && <p className="mt-1 max-w-md text-xs text-slate-600">{helperText}</p>}

      {((isFiltered && onClearFilters) || (!isFiltered && actionLabel && onAction)) && (
        <div className="mt-4 flex flex-wrap items-center justify-center gap-2">
          {isFiltered && onClearFilters && (
            <button
              type="button"
              onClick={onClearFilters}
              className="inline-flex min-h-11 items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-4 py-2 text-xs font-semibold text-slate-700 transition-colors hover:bg-slate-50"
            >
              <FilterX aria-hidden="true" className="h-4 w-4" />
              {vi.empty.clearFilters}
            </button>
          )}
          {!isFiltered && actionLabel && onAction && (
            <button
              type="button"
              onClick={onAction}
              className="inline-flex min-h-11 items-center gap-1.5 rounded-lg bg-indigo-600 px-4 py-2 text-xs font-semibold text-white transition-colors hover:bg-indigo-700"
            >
              <Plus aria-hidden="true" className="h-4 w-4" />
              {actionLabel}
            </button>
          )}
        </div>
      )}
    </div>
  );
};
