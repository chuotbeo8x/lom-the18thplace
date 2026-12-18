import React, { useState } from 'react';
import { presentActivityDescription } from '../../services/activityPresentation';
import { useApp } from '../../context/AppContext';
import { vi } from '../../locales/vi';
import { formatOperationalDateTime } from '../../services/operationalPresentation';
import { Search, User, History } from 'lucide-react';
import { HistoryFooter } from '../common/HistoryFooter';
import { EmptyState } from '../common/EmptyState';

export const ActivityView: React.FC = () => {
  const { activityLogs, locations, currentLocationId, hasMoreActivity, loadMoreActivity } = useApp();
  const [searchQuery, setSearchQuery] = useState('');

  const scopeLogs = currentLocationId
    ? activityLogs.filter((l) => !l.locationId || l.locationId === currentLocationId)
    : activityLogs;

  const activeLocationTz = currentLocationId
    ? locations.find((l) => l.id === currentLocationId)?.timezone
    : undefined;

  const q = searchQuery.trim().toLowerCase();
  const filteredLogs = scopeLogs.filter((log) => {
    const actionLabel = vi.activityActions[log.action as keyof typeof vi.activityActions] ?? vi.activityText.otherAction;
    return (
      !q ||
      log.description.toLowerCase().includes(q) ||
      presentActivityDescription(log).toLowerCase().includes(q) ||
      log.actorName.toLowerCase().includes(q) ||
      log.action.toLowerCase().includes(q) ||
      actionLabel.toLowerCase().includes(q)
    );
  });

  return (
    <div className="mx-auto max-w-5xl space-y-6 pb-12">
      {/* Header */}
      <div className="rounded-xl border border-slate-200 bg-white p-4 shadow-2xs sm:p-6">
        <div className="flex items-center gap-3.5 min-w-0">
          <div className="w-12 h-12 rounded-xl bg-indigo-50 border border-indigo-200 text-indigo-700 flex items-center justify-center shrink-0">
            <History aria-hidden="true" className="w-6 h-6" />
          </div>
          <div className="min-w-0">
            <h1 className="text-xl sm:text-2xl font-bold text-slate-900 tracking-tight">{vi.activity.title}</h1>
            <p className="mt-0.5 break-words text-xs text-slate-600">{vi.screens.activity.lichSuNhatKyGhi}</p>
          </div>
        </div>
      </div>

      {/* Filter Bar */}
      <div className="rounded-xl border border-slate-200 bg-white p-4 shadow-2xs">
        <div className="relative w-full sm:w-80">
          <Search aria-hidden="true" className="absolute left-3 top-3.5 h-4 w-4 text-slate-600" />
          <input aria-label={vi.activity.searchPlaceholder}
            type="text"
            placeholder={vi.activity.searchPlaceholder}
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            className="min-h-11 w-full rounded-lg border border-slate-200 bg-slate-50/50 py-2 pl-9 pr-3 text-base focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-indigo-500 sm:text-xs"
          />
        </div>
      </div>

      {/* Operational Timeline */}
      <div className="rounded-xl border border-slate-200 bg-white p-3 shadow-2xs sm:p-6">
        {filteredLogs.length === 0 ? (
          <EmptyState
            compact
            title={vi.empty.noLogs}
            isFiltered={scopeLogs.length > 0 && Boolean(q)}
            onClearFilters={() => setSearchQuery('')}
          />
        ) : (
        <div className="relative ml-2 space-y-5 border-l-2 border-slate-200 sm:ml-4 sm:space-y-6">
          {filteredLogs.map((log) => {
            const loc = locations.find((l) => l.id === log.locationId);
            const mappedAction = vi.activityActions[log.action as keyof typeof vi.activityActions];
            const actionLabel = mappedAction ?? vi.activityText.otherAction;

            return (
              <div key={log.id} className="group relative min-w-0 pl-4 sm:pl-6">
                {/* Timeline Dot */}
                <div className="absolute -left-[9px] top-1 h-4 w-4 rounded-full border-2 border-indigo-600 bg-white transition-transform group-hover:scale-125" />

                <div className="min-w-0 space-y-2 rounded-lg border border-slate-200/80 bg-slate-50/80 p-3">
                  <div className="flex min-w-0 flex-col gap-1 text-xs min-[430px]:flex-row min-[430px]:items-start min-[430px]:justify-between">
                    <span
                      title={log.action}
                      className="min-w-0 break-words text-xs font-bold text-indigo-700"
                    >
                      {actionLabel}
                    </span>
                    <span className="shrink-0 text-xs tabular-nums text-slate-600">
                      {formatOperationalDateTime(log.createdAt, loc?.timezone ?? activeLocationTz)}
                    </span>
                  </div>

                  <p className="break-words text-xs font-medium leading-relaxed text-slate-800">{presentActivityDescription(log)}</p>

                  <div className="flex min-w-0 flex-col gap-1.5 pt-1 text-xs text-slate-600 min-[430px]:flex-row min-[430px]:flex-wrap min-[430px]:items-center min-[430px]:gap-3">
                    <span className="flex min-w-0 items-start gap-1 font-semibold text-slate-700">
                      <User aria-hidden="true" className="mt-0.5 h-3 w-3 shrink-0 text-slate-600" />
                      <span className="break-words">{log.actorName}</span>
                    </span>
                    {loc && (
                      <span className="min-w-0 break-words text-slate-600">
                        <span className="hidden min-[430px]:inline">• </span>{vi.screens.activity.diaDiem}{loc.name}
                      </span>
                    )}
                  </div>
                </div>
              </div>
            );
          })}
        </div>
        )}
        <div className="border-t border-slate-100">
          <HistoryFooter
            note={vi.history.activityNote(scopeLogs.length)}
            onLoadMore={hasMoreActivity ? loadMoreActivity : undefined}
          />
        </div>
      </div>
    </div>
  );
};
