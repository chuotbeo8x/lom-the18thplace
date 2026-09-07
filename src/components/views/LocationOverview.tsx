import React from 'react';
import { useApp } from '../../context/AppContext';
import { StatCard } from '../common/StatCard';
import { Badge } from '../common/Badge';
import { vi, formatDate } from '../../locales/vi';
import {
  Building2,
  LogIn,
  LogOut,
  AlertTriangle,
  Clock,
  Wrench,
  Layers,
  Users,
  MapPin,
  ArrowRight,
} from 'lucide-react';

export const LocationOverview: React.FC<{
  onNavigate: (tab: string) => void;
}> = ({ onNavigate }) => {
  const { activeLocation, spaces, bookings, tasks, maintenanceIssues, people } = useApp();

  if (!activeLocation) return null;

  const locSpaces = spaces.filter((s) => s.locationId === activeLocation.id);
  const locBookings = bookings.filter((b) => b.locationId === activeLocation.id);
  const locTasks = tasks.filter((t) => t.locationId === activeLocation.id);
  const locIssues = maintenanceIssues.filter((i) => i.locationId === activeLocation.id);
  const locManagers = people.filter((p) => activeLocation.managerIds.includes(p.id));

  const todayStr = new Date().toISOString().split('T')[0];

  const arrivals = locBookings.filter((b) => {
    const arrDate = b.startDateTime.split('T')[0];
    return (
      (arrDate === todayStr || b.bookingStatus === 'confirmed') &&
      b.bookingStatus !== 'checked_in' &&
      b.bookingStatus !== 'checked_out'
    );
  });

  const departures = locBookings.filter((b) => {
    const depDate = b.endDateTime.split('T')[0];
    return (depDate === todayStr || b.bookingStatus === 'checked_in') && b.bookingStatus === 'checked_in';
  });

  const dirtySpaces = locSpaces.filter((s) => s.housekeepingStatus === 'dirty');
  const openTasks = locTasks.filter((t) => t.status !== 'completed' && t.status !== 'cancelled');
  const activeIssues = locIssues.filter((i) => i.status !== 'closed' && i.status !== 'resolved');

  return (
    <div className="space-y-6 animate-in fade-in duration-200">
      {/* Banner */}
      <div className="relative rounded-2xl bg-slate-900 overflow-hidden shadow-md text-white">
        <img
          src={
            activeLocation.coverImage ||
            'https://images.unsplash.com/photo-1580587771525-78b9dba3b914?w=800&auto=format&fit=crop&q=80'
          }
          alt={activeLocation.name}
          className="w-full h-52 object-cover opacity-35"
        />
        <div className="absolute inset-0 bg-gradient-to-t from-slate-950 via-slate-900/60 to-transparent" />

        <div className="absolute bottom-6 left-6 right-6 flex flex-col md:flex-row md:items-end justify-between gap-4">
          <div>
            <div className="flex items-center gap-2">
              <span className="font-mono text-xs bg-indigo-500/80 px-2 py-0.5 rounded font-bold uppercase">
                {activeLocation.code}
              </span>
              <Badge status={activeLocation.status} />
            </div>
            <h1 className="text-2xl font-extrabold mt-1 text-white leading-tight">
              {activeLocation.name}
            </h1>
            <p className="text-xs text-slate-300 mt-1 flex items-center gap-1.5">
              <MapPin className="w-3.5 h-3.5 text-indigo-400" /> {activeLocation.address}
            </p>
          </div>

          <div className="flex items-center gap-2 text-xs bg-black/40 backdrop-blur-xs px-3 py-2 rounded-xl border border-white/10">
            <Users className="w-4 h-4 text-indigo-400" />
            <span>Quản lý:</span>
            <span className="font-semibold text-white">
              {locManagers.length > 0 ? locManagers.map((m) => m.name).join(', ') : 'Chưa phân công'}
            </span>
          </div>
        </div>
      </div>

      {/* Metrics Row */}
      <div className="grid grid-cols-2 sm:grid-cols-5 gap-4">
        <StatCard
          title="Tổng không gian"
          value={locSpaces.length}
          subtitle="Khu vực sử dụng"
          icon={Layers}
          color="indigo"
          onClick={() => onNavigate('loc_spaces')}
        />
        <StatCard
          title="Khách đến hôm nay"
          value={arrivals.length}
          subtitle="Chờ nhận phòng"
          icon={LogIn}
          color="amber"
          onClick={() => onNavigate('loc_bookings')}
        />
        <StatCard
          title="Khách đi hôm nay"
          value={departures.length}
          subtitle="Đang lưu trú"
          icon={LogOut}
          color="slate"
          onClick={() => onNavigate('loc_bookings')}
        />
        <StatCard
          title="Chưa dọn dẹp"
          value={dirtySpaces.length}
          subtitle="Cần vệ sinh"
          icon={AlertTriangle}
          color="rose"
          onClick={() => onNavigate('loc_spaces')}
        />
        <StatCard
          title="Sự cố bảo trì"
          value={activeIssues.length}
          subtitle="Đang xử lý"
          icon={Wrench}
          color="purple"
          onClick={() => onNavigate('loc_maintenance')}
        />
      </div>

      {/* Main Grid */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        {/* Spaces Matrix */}
        <div className="bg-white rounded-xl border border-slate-200 p-5 shadow-2xs space-y-4">
          <div className="flex items-center justify-between border-b border-slate-100 pb-3">
            <h2 className="text-base font-semibold text-slate-900">Danh sách không gian tại {activeLocation.name}</h2>
            <button
              onClick={() => onNavigate('loc_spaces')}
              className="text-xs font-semibold text-indigo-600 hover:text-indigo-800 flex items-center gap-1"
            >
              Tất cả không gian <ArrowRight className="w-3.5 h-3.5" />
            </button>
          </div>

          <div className="space-y-2">
            {locSpaces.map((sp) => (
              <div
                key={sp.id}
                className="p-3 bg-slate-50/80 rounded-lg border border-slate-200 flex items-center justify-between gap-3"
              >
                <div>
                  <div className="font-bold text-slate-900 text-xs">{sp.name}</div>
                  <div className="text-[11px] text-slate-500 capitalize">{sp.type.replace('_', ' ')} • Sức chứa: {sp.capacity}</div>
                </div>

                <div className="flex items-center gap-1">
                  <Badge status={sp.operationalStatus} size="sm" />
                  <Badge status={sp.occupancyStatus} size="sm" />
                  <Badge status={sp.housekeepingStatus} size="sm" />
                </div>
              </div>
            ))}
          </div>
        </div>

        {/* Tasks & Maintenance */}
        <div className="bg-white rounded-xl border border-slate-200 p-5 shadow-2xs space-y-4">
          <div className="flex items-center justify-between border-b border-slate-100 pb-3">
            <h2 className="text-base font-semibold text-slate-900">Nhiệm vụ đang mở ({openTasks.length})</h2>
            <button
              onClick={() => onNavigate('loc_tasks')}
              className="text-xs font-semibold text-indigo-600 hover:text-indigo-800 flex items-center gap-1"
            >
              Bảng nhiệm vụ <ArrowRight className="w-3.5 h-3.5" />
            </button>
          </div>

          <div className="space-y-2">
            {openTasks.slice(0, 5).map((t) => (
              <div
                key={t.id}
                className="p-3 bg-white rounded-lg border border-slate-200 flex items-center justify-between gap-3"
              >
                <div>
                  <div className="font-semibold text-slate-900 text-xs">{t.title}</div>
                  <div className="text-[11px] text-slate-400">Hạn chót {formatDate(t.dueAt)}</div>
                </div>
                <Badge status={t.priority} size="sm" />
              </div>
            ))}
          </div>
        </div>
      </div>
    </div>
  );
};

