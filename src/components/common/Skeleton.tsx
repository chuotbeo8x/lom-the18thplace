import React from 'react';
import { Loader2 } from 'lucide-react';
import { vi } from '../../locales/vi';

export const InlineSpinner: React.FC<{ className?: string }> = ({ className = 'h-4 w-4' }) => (
  <Loader2 aria-hidden="true" className={`animate-spin ${className}`} />
);

export const PageSkeleton: React.FC<{ label?: string }> = ({ label = vi.app.loadingView }) => (
  <div role="status" aria-label={label} className="space-y-6 pb-8">
    <div className="rounded-xl border border-slate-200 bg-white p-4 shadow-2xs sm:p-6">
      <div className="flex items-center gap-3">
        <div className="h-12 w-12 shrink-0 rounded-xl bg-slate-200 animate-pulse" />
        <div className="min-w-0 flex-1 space-y-2">
          <div className="h-6 w-48 max-w-full rounded bg-slate-200 animate-pulse" />
          <div className="h-4 w-72 max-w-full rounded bg-slate-100 animate-pulse" />
        </div>
      </div>
    </div>

    <div className="grid grid-cols-2 gap-4 lg:grid-cols-4">
      {[0, 1, 2, 3].map((idx) => (
        <div key={idx} className="rounded-xl border border-slate-200 bg-white p-4 shadow-xs">
          <div className="h-3 w-24 rounded bg-slate-200 animate-pulse" />
          <div className="mt-3 h-7 w-20 rounded bg-slate-200 animate-pulse" />
        </div>
      ))}
    </div>

    <div className="rounded-xl border border-slate-200 bg-white p-6 shadow-2xs">
      <div className="space-y-3">
        <div className="h-4 w-full rounded bg-slate-100 animate-pulse" />
        <div className="h-4 w-11/12 rounded bg-slate-100 animate-pulse" />
        <div className="h-4 w-4/5 rounded bg-slate-100 animate-pulse" />
        <div className="h-4 w-full rounded bg-slate-100 animate-pulse" />
      </div>
      <p className="mt-4 text-center text-xs text-slate-600">{label}</p>
    </div>
  </div>
);
