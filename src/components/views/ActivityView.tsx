import React, { useState } from 'react';
import { useApp } from '../../context/AppContext';
import { vi, formatDateTime } from '../../locales/vi';
import {
  History,
  Search,
  User,
  Calendar,
  Layers,
  Wrench,
  Box,
  CheckCircle2,
} from 'lucide-react';

export const ActivityView: React.FC = () => {
  const { activityLogs, locations, currentLocationId } = useApp();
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
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 bg-white p-6 rounded-xl border border-slate-200 shadow-2xs">
        <div>
          <h1 className="text-2xl font-bold text-slate-900 tracking-tight">{vi.activity.title}</h1>
          <p className="text-xs text-slate-500 mt-1">
            Lịch sử nhật ký ghi lại các thay đổi trạng thái, đặt phòng, hoàn thành nhiệm vụ và bảo trì
          </p>
        </div>
      </div>

      {/* Filter Bar */}
      <div className="bg-white p-4 rounded-xl border border-slate-200 shadow-2xs">
        <div className="relative w-full sm:w-80">
          <Search className="w-4 h-4 absolute left-3 top-2.5 text-slate-400" />
          <input
            type="text"
            placeholder={vi.activity.searchPlaceholder}
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            className="w-full pl-9 pr-3 py-1.5 text-xs border border-slate-200 rounded-lg focus:ring-2 focus:ring-indigo-500 outline-hidden bg-slate-50/50"
          />
        </div>
      </div>

      {/* Operational Timeline */}
      <div className="bg-white rounded-xl border border-slate-200 shadow-2xs p-6">
        <div className="relative border-l-2 border-slate-200 ml-4 space-y-6">
          {filteredLogs.map((log) => {
            const loc = locations.find((l) => l.id === log.locationId);

            return (
              <div key={log.id} className="relative pl-6 group">
                {/* Timeline Dot */}
                <div className="absolute -left-[9px] top-1 w-4 h-4 rounded-full bg-white border-2 border-indigo-600 group-hover:scale-125 transition-transform" />

                <div className="bg-slate-50/80 p-3 rounded-lg border border-slate-200/80 space-y-1">
                  <div className="flex items-center justify-between text-xs">
                    <span className="font-bold text-indigo-700 font-mono text-[11px]">
                      {log.action}
                    </span>
                    <span className="text-slate-400 text-[11px]">
                      {formatDateTime(log.createdAt)}
                    </span>
                  </div>

                  <p className="text-xs text-slate-800 font-medium">{log.description}</p>

                  <div className="flex items-center gap-3 text-[11px] text-slate-500 pt-1">
                    <span className="flex items-center gap-1 font-semibold text-slate-700">
                      <User className="w-3 h-3 text-slate-400" /> {log.actorName}
                    </span>
                    {loc && (
                      <span className="text-slate-400">
                        • Địa điểm: {loc.name}
                      </span>
                    )}
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      </div>
    </div>
  );
};

