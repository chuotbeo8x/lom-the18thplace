import React, { useState } from 'react';
import { useApp } from '../../context/AppContext';
import { vi, formatDateTime } from '../../locales/vi';
import { Search, User, History } from 'lucide-react';
import { HistoryFooter } from '../common/HistoryFooter';

export const ActivityView: React.FC = () => {
  const { activityLogs, locations, currentLocationId, hasMoreActivity, loadMoreActivity } = useApp();
  const [searchQuery, setSearchQuery] = useState('');

  const scopeLogs = currentLocationId
    ? activityLogs.filter((l) => !l.locationId || l.locationId === currentLocationId)
    : activityLogs;

  const filteredLogs = scopeLogs.filter((log) => {
    return (
      log.description.toLowerCase().includes(searchQuery.toLowerCase()) ||
      log.actorName.toLowerCase().includes(searchQuery.toLowerCase()) ||
      log.action.toLowerCase().includes(searchQuery.toLowerCase())
    );
  });

  return (
    <div className="space-y-6 animate-in fade-in duration-200">
      {/* Header */}
      <div className="rounded-xl border border-slate-200 bg-white p-4 shadow-2xs sm:p-6">
        <div className="flex items-center gap-3.5 min-w-0">
          <div className="w-12 h-12 rounded-xl bg-slate-500/10 text-slate-700 flex items-center justify-center shrink-0 font-bold">
            <History className="w-6 h-6" />
          </div>
          <div className="min-w-0">
            <h1 className="text-xl sm:text-2xl font-bold text-slate-900 tracking-tight">{vi.activity.title}</h1>
            <p className="mt-0.5 break-words text-xs text-slate-500">
              Lịch sử nhật ký ghi lại các thay đổi trạng thái, đặt phòng, hoàn thành nhiệm vụ và bảo trì
            </p>
          </div>
        </div>
      </div>

      {/* Filter Bar */}
      <div className="rounded-xl border border-slate-200 bg-white p-4 shadow-2xs">
        <div className="relative w-full sm:w-80">
          <Search className="absolute left-3 top-3.5 h-4 w-4 text-slate-400" />
          <input aria-label={vi.activity.searchPlaceholder}
            type="text"
            placeholder={vi.activity.searchPlaceholder}
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            className="min-h-11 w-full rounded-lg border border-slate-200 bg-slate-50/50 py-2 pl-9 pr-3 text-base outline-hidden focus:ring-2 focus:ring-indigo-500 sm:text-xs"
          />
        </div>
      </div>

      {/* Operational Timeline */}
      <div className="rounded-xl border border-slate-200 bg-white p-3 shadow-2xs sm:p-6">
        <div className="relative ml-2 space-y-5 border-l-2 border-slate-200 sm:ml-4 sm:space-y-6">
          {filteredLogs.map((log) => {
            const loc = locations.find((l) => l.id === log.locationId);

            return (
              <div key={log.id} className="group relative min-w-0 pl-4 sm:pl-6">
                {/* Timeline Dot */}
                <div className="absolute -left-[9px] top-1 h-4 w-4 rounded-full border-2 border-indigo-600 bg-white transition-transform group-hover:scale-125" />

                <div className="min-w-0 space-y-2 rounded-lg border border-slate-200/80 bg-slate-50/80 p-3">
                  <div className="flex min-w-0 flex-col gap-1 text-xs min-[430px]:flex-row min-[430px]:items-start min-[430px]:justify-between">
                    <span className="min-w-0 break-all font-mono text-[11px] font-bold text-indigo-700">
                      {log.action}
                    </span>
                    <span className="shrink-0 text-[11px] text-slate-400">
                      {formatDateTime(log.createdAt)}
                    </span>
                  </div>

                  <p className="break-words text-xs font-medium leading-relaxed text-slate-800">{log.description}</p>

                  <div className="flex min-w-0 flex-col gap-1.5 pt-1 text-[11px] text-slate-500 min-[430px]:flex-row min-[430px]:flex-wrap min-[430px]:items-center min-[430px]:gap-3">
                    <span className="flex min-w-0 items-start gap-1 font-semibold text-slate-700">
                      <User className="mt-0.5 h-3 w-3 shrink-0 text-slate-400" />
                      <span className="break-words">{log.actorName}</span>
                    </span>
                    {loc && (
                      <span className="min-w-0 break-words text-slate-400">
                        <span className="hidden min-[430px]:inline">• </span>Địa điểm: {loc.name}
                      </span>
                    )}
                  </div>
                </div>
              </div>
            );
          })}
        </div>
        <div className="border-t border-slate-100">
          <HistoryFooter
            note={vi.history.activityNote(activityLogs.length)}
            onLoadMore={hasMoreActivity ? loadMoreActivity : undefined}
          />
        </div>
      </div>
    </div>
  );
};
