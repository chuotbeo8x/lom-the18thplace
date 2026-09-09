import { canCompleteTask } from '../../services/supabaseTaskService';
import { useMutation } from '../../hooks/useMutation';
import { hasCapabilityWithLocation, hasCapability } from '../../services/permissionService';
import React, { useState } from 'react';
import { useApp } from '../../context/AppContext';
import { StatCard } from '../common/StatCard';
import { Badge } from '../common/Badge';
import { Modal } from '../common/Modal';
import { vi, formatDate, formatDateTime } from '../../locales/vi';
import {
  Calendar,
  LogIn,
  LogOut,
  AlertTriangle,
  CheckCircle2,
  Wrench,
  Clock,
  Sparkles,
  ArrowRight,
  ShieldAlert,
  User,
  Plus,
} from 'lucide-react';
import { Booking, Task, MaintenanceIssue } from '../../types';

export const TodayView: React.FC<{
  onNavigate: (tab: string, extra?: any) => void;
}> = ({ onNavigate }) => {
  const { organization, currentUser,
    bookings,
    spaces,
    tasks,
    maintenanceIssues,
    updateBookingStatus,
    toggleChecklistItem,
    completeTask,
    locations,
    currentLocationId,
  } = useApp();
  const { runMutation, mutationPending, mutationError } = useMutation();


  const [selectedBookingForCheckIn, setSelectedBookingForCheckIn] = useState<Booking | null>(null);
  const [selectedTaskForDetail, setSelectedTaskForDetail] = useState<Task | null>(null);
  const [taskCompletionNote, setTaskCompletionNote] = useState('');
  const [checkInWarning, setCheckInWarning] = useState<string | null>(null);
  const [checkInError, setCheckInError] = useState<string | null>(null);

  // Scope filter: if in location workspace, filter by location
  const scopeBookings = currentLocationId
    ? bookings.filter((b) => b.locationId === currentLocationId)
    : bookings;
  const scopeSpaces = currentLocationId
    ? spaces.filter((s) => s.locationId === currentLocationId)
    : spaces;
  const scopeTasks = currentLocationId
    ? tasks.filter((t) => t.locationId === currentLocationId)
    : tasks;
  const scopeIssues = currentLocationId
    ? maintenanceIssues.filter((i) => i.locationId === currentLocationId)
    : maintenanceIssues;

  // Filter Today Arrivals & Departures
  const todayStr = new Date().toISOString().split('T')[0];

  const todayArrivals = scopeBookings.filter((b) => {
    const arrDate = b.startDateTime.split('T')[0];
    return (
      (arrDate === todayStr || b.bookingStatus === 'confirmed') &&
      b.bookingStatus !== 'checked_in' &&
      b.bookingStatus !== 'checked_out' &&
      b.bookingStatus !== 'cancelled'
    );
  });

  const todayDepartures = scopeBookings.filter((b) => {
    const depDate = b.endDateTime.split('T')[0];
    return (
      (depDate === todayStr || b.bookingStatus === 'checked_in') &&
      b.bookingStatus === 'checked_in'
    );
  });

  const dirtySpaces = scopeSpaces.filter((s) => s.housekeepingStatus === 'dirty');
  const overdueTasks = scopeTasks.filter((t) => {
    if (t.status === 'completed' || t.status === 'cancelled') return false;
    return new Date(t.dueAt).getTime() < Date.now();
  });
  const todayDueTasks = scopeTasks.filter(
    (t) => t.status !== 'completed' && t.status !== 'cancelled'
  );
  const criticalIssues = scopeIssues.filter(
    (i) => (i.severity === 'critical' || i.severity === 'high') && i.status !== 'closed' && i.status !== 'resolved'
  );

  const handleCheckInSubmit = (booking: Booking) => runMutation(async () => {
    setCheckInError(null);
    setCheckInWarning(null);
    const result = await updateBookingStatus(booking.id, 'checked_in');
    if (!result.success) {
      setCheckInError(result.error || 'Nhận phòng thất bại');
    } else {
      if (result.warnings && result.warnings.length > 0) {
        setCheckInWarning(result.warnings.join('; '));
      }
      setSelectedBookingForCheckIn(null);
    }
  });

  const handleCheckOutSubmit = (booking: Booking) => runMutation(async () => {
    const result = await updateBookingStatus(booking.id, 'checked_out');
    if (!result.success) {
      alert(result.error);
    }
  });

  return (
    <div className="space-y-6 animate-in fade-in duration-200">
      {mutationError && <p role="alert" className="text-sm text-red-600">{mutationError}</p>}
      {/* Top Banner / Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 bg-white p-6 rounded-xl border border-slate-200 shadow-2xs">
        <div>
          <div className="flex items-center gap-2">
            <h1 className="text-2xl font-bold text-slate-900 tracking-tight">{vi.today.title}</h1>
            <span className="bg-indigo-50 text-indigo-700 text-xs font-semibold px-2.5 py-0.5 rounded-full border border-indigo-100">
              Trực tiếp (Thời gian thực)
            </span>
          </div>
          <p className="text-xs text-slate-500 mt-1">
            {formatDate(new Date())} • {currentLocationId ? locations.find((l) => l.id === currentLocationId)?.name : vi.app.allLocations}
          </p>
        </div>

        <div className="flex items-center gap-2">
          <button
            onClick={() => onNavigate(currentLocationId ? 'loc_bookings' : 'bookings')}
            className="flex items-center gap-1.5 px-3 py-2 bg-indigo-600 hover:bg-indigo-700 text-white rounded-lg text-xs font-semibold shadow-2xs transition-colors"
          >
            <Plus className="w-4 h-4" /> {vi.today.quickBooking}
          </button>
          <button
            onClick={() => onNavigate(currentLocationId ? 'loc_tasks' : 'tasks')}
            className="flex items-center gap-1.5 px-3 py-2 bg-white hover:bg-slate-50 border border-slate-200 text-slate-700 rounded-lg text-xs font-semibold transition-colors"
          >
            <Plus className="w-4 h-4" /> {vi.tasks.createTask}
          </button>
        </div>
      </div>

      {/* Critical Operational Attention Bar */}
      {(overdueTasks.length > 0 || criticalIssues.length > 0 || dirtySpaces.length > 0) && (
        <div className="bg-rose-50/80 border border-rose-200 rounded-xl p-4 flex flex-col md:flex-row items-start md:items-center justify-between gap-4">
          <div className="flex items-start gap-3">
            <div className="p-2 bg-rose-100 text-rose-700 rounded-lg shrink-0">
              <ShieldAlert className="w-5 h-5" />
            </div>
            <div>
              <h3 className="text-sm font-semibold text-rose-900">Cảnh báo vận hành cần xử lý ngay</h3>
              <p className="text-xs text-rose-700 mt-0.5">
                {overdueTasks.length} nhiệm vụ trễ hạn • {criticalIssues.length} sự cố bảo trì nghiêm trọng •{' '}
                {dirtySpaces.length} không gian chưa vệ sinh
              </p>
            </div>
          </div>
          <div className="flex items-center gap-2 self-end md:self-auto">
            {overdueTasks.length > 0 && (
              <button
                onClick={() => onNavigate(currentLocationId ? 'loc_tasks' : 'tasks')}
                className="px-3 py-1.5 bg-rose-600 hover:bg-rose-700 text-white rounded-lg text-xs font-medium transition-colors"
              >
                Xử lý nhiệm vụ quá hạn ({overdueTasks.length})
              </button>
            )}
          </div>
        </div>
      )}

      {/* Metrics Row */}
      <div className="grid grid-cols-2 lg:grid-cols-5 gap-4">
        <StatCard
          title={vi.today.arrivalsToday}
          value={todayArrivals.length}
          subtitle={vi.today.pendingCheckIn}
          icon={LogIn}
          color="indigo"
          onClick={() => onNavigate(currentLocationId ? 'loc_bookings' : 'bookings')}
        />
        <StatCard
          title={vi.today.departuresToday}
          value={todayDepartures.length}
          subtitle={vi.today.checkedIn}
          icon={LogOut}
          color="amber"
          onClick={() => onNavigate(currentLocationId ? 'loc_bookings' : 'bookings')}
        />
        <StatCard
          title={vi.today.uncleanedSpaces}
          value={dirtySpaces.length}
          subtitle={`Tổng số ${scopeSpaces.length} không gian`}
          icon={AlertTriangle}
          color="rose"
          onClick={() => onNavigate(currentLocationId ? 'loc_spaces' : 'spaces')}
        />
        <StatCard
          title="Nhiệm vụ cần làm"
          value={todayDueTasks.length}
          subtitle={`${overdueTasks.length} Trễ hạn`}
          icon={Clock}
          color="purple"
          onClick={() => onNavigate(currentLocationId ? 'loc_tasks' : 'tasks')}
        />
        <StatCard
          title={vi.today.activeIssues}
          value={criticalIssues.length}
          subtitle={vi.today.unresolvedFaults}
          icon={Wrench}
          color="emerald"
          onClick={() => onNavigate(currentLocationId ? 'loc_maintenance' : 'maintenance')}
        />
      </div>

      {/* Main Grid: Arrivals & Departures + Space Readiness */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        {/* Arrivals & Departures Box */}
        <div className="bg-white rounded-xl border border-slate-200 p-5 shadow-2xs space-y-4">
          <div className="flex items-center justify-between border-b border-slate-100 pb-3">
            <div className="flex items-center gap-2">
              <Calendar className="w-5 h-5 text-indigo-600" />
              <h2 className="text-base font-semibold text-slate-900">Lượt Nhận phòng & Trả phòng hôm nay</h2>
            </div>
            <button
              onClick={() => onNavigate(currentLocationId ? 'loc_bookings' : 'bookings')}
              className="text-xs font-semibold text-indigo-600 hover:text-indigo-800 flex items-center gap-1"
            >
              {vi.common.viewAll} <ArrowRight className="w-3.5 h-3.5" />
            </button>
          </div>

          <div className="space-y-4">
            {/* Arrivals */}
            <div>
              <span className="text-xs font-bold text-slate-500 uppercase tracking-wider block mb-2">
                {vi.today.arrivalsToday} ({todayArrivals.length})
              </span>
              {todayArrivals.length === 0 ? (
                <div className="p-3 bg-slate-50 rounded-lg text-xs text-slate-500 text-center">
                  Không có lượt nhận phòng dự kiến hôm nay.
                </div>
              ) : (
                <div className="space-y-2">
                  {todayArrivals.map((bk) => {
                    const assignedSpaces = scopeSpaces.filter((s) => bk.spaceIds.includes(s.id));
                    const isDirty = assignedSpaces.some((s) => s.housekeepingStatus === 'dirty');
                    const loc = locations.find((l) => l.id === bk.locationId);

                    return (
                      <div
                        key={bk.id}
                        className="p-3 rounded-lg border border-slate-200 hover:border-slate-300 bg-slate-50/50 flex items-center justify-between gap-3"
                      >
                        <div className="min-w-0 flex-1">
                          <div className="flex items-center gap-2">
                            <span className="font-semibold text-slate-900 text-sm truncate">
                              {bk.customer.name}
                            </span>
                            <Badge status={bk.bookingStatus} size="sm" />
                            {isDirty && (
                              <span className="text-[10px] font-bold bg-rose-100 text-rose-700 px-1.5 py-0.5 rounded border border-rose-200">
                                PHÒNG CHƯA DỌN
                              </span>
                            )}
                          </div>
                          <p className="text-xs text-slate-500 mt-0.5 truncate">
                            {assignedSpaces.map((s) => s.name).join(', ') || 'Chưa gán phòng'} • {loc?.name}
                          </p>
                          <p className="text-[11px] text-slate-400 mt-0.5">
                            Giờ dự kiến: {new Date(bk.startDateTime).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })} • {bk.guestCount} khách
                          </p>
                        </div>
                        <button
                          disabled={mutationPending || !hasCapabilityWithLocation(currentUser, 'manageBookings', bk.locationId)} onClick={() => handleCheckInSubmit(bk)}
                          className="px-3 py-1.5 bg-indigo-600 hover:bg-indigo-700 text-white rounded-lg text-xs font-semibold shrink-0 shadow-2xs transition-colors"
                        >
                          {vi.today.checkInAction}
                        </button>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>

            {/* Departures */}
            <div>
              <span className="text-xs font-bold text-slate-500 uppercase tracking-wider block mb-2">
                {vi.today.departuresToday} ({todayDepartures.length})
              </span>
              {todayDepartures.length === 0 ? (
                <div className="p-3 bg-slate-50 rounded-lg text-xs text-slate-500 text-center">
                  Không có khách trả phòng trong ngày hôm nay.
                </div>
              ) : (
                <div className="space-y-2">
                  {todayDepartures.map((bk) => {
                    const assignedSpaces = scopeSpaces.filter((s) => bk.spaceIds.includes(s.id));
                    return (
                      <div
                        key={bk.id}
                        className="p-3 rounded-lg border border-slate-200 hover:border-slate-300 bg-slate-50/50 flex items-center justify-between gap-3"
                      >
                        <div className="min-w-0 flex-1">
                          <div className="flex items-center gap-2">
                            <span className="font-semibold text-slate-900 text-sm truncate">
                              {bk.customer.name}
                            </span>
                            <Badge status={bk.bookingStatus} size="sm" />
                          </div>
                          <p className="text-xs text-slate-500 mt-0.5 truncate">
                            {assignedSpaces.map((s) => s.name).join(', ')}
                          </p>
                          <p className="text-[11px] text-slate-400 mt-0.5">
                            Hạn trả phòng: {new Date(bk.endDateTime).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}
                          </p>
                        </div>
                        <button
                          disabled={mutationPending || !hasCapabilityWithLocation(currentUser, 'manageBookings', bk.locationId)} onClick={() => handleCheckOutSubmit(bk)}
                          className="px-3 py-1.5 bg-amber-600 hover:bg-amber-700 text-white rounded-lg text-xs font-semibold shrink-0 shadow-2xs transition-colors"
                        >
                          {vi.today.checkOutAction}
                        </button>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          </div>
        </div>

        {/* Space Readiness & Housekeeping Matrix */}
        <div className="bg-white rounded-xl border border-slate-200 p-5 shadow-2xs space-y-4">
          <div className="flex items-center justify-between border-b border-slate-100 pb-3">
            <div className="flex items-center gap-2">
              <Sparkles className="w-5 h-5 text-indigo-600" />
              <h2 className="text-base font-semibold text-slate-900">{vi.today.housekeepingAlerts}</h2>
            </div>
            <button
              onClick={() => onNavigate(currentLocationId ? 'loc_spaces' : 'spaces')}
              className="text-xs font-semibold text-indigo-600 hover:text-indigo-800 flex items-center gap-1"
            >
              Tất cả không gian <ArrowRight className="w-3.5 h-3.5" />
            </button>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 max-h-[380px] overflow-y-auto pr-1">
            {scopeSpaces.map((space) => {
              const loc = locations.find((l) => l.id === space.locationId);
              return (
                <div
                  key={space.id}
                  className="p-3 rounded-lg border border-slate-200 bg-white hover:border-slate-300 transition-all space-y-2"
                >
                  <div className="flex items-start justify-between">
                    <div>
                      <h4 className="font-semibold text-slate-900 text-xs">{space.name}</h4>
                      <p className="text-[11px] text-slate-400 truncate">{loc?.name}</p>
                    </div>
                    <span className="text-[10px] font-mono text-slate-400">{space.code}</span>
                  </div>

                  <div className="flex flex-wrap gap-1">
                    <Badge status={space.operationalStatus} size="sm" />
                    <Badge status={space.occupancyStatus} size="sm" />
                    <Badge status={space.housekeepingStatus} size="sm" />
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      </div>

      {/* Tasks & Maintenance Issues Grid */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        {/* Today Tasks */}
        <div className="bg-white rounded-xl border border-slate-200 p-5 shadow-2xs space-y-4">
          <div className="flex items-center justify-between border-b border-slate-100 pb-3">
            <div className="flex items-center gap-2">
              <Clock className="w-5 h-5 text-indigo-600" />
              <h2 className="text-base font-semibold text-slate-900">Nhiệm vụ hôm nay ({todayDueTasks.length})</h2>
            </div>
            <button
              onClick={() => onNavigate(currentLocationId ? 'loc_tasks' : 'tasks')}
              className="text-xs font-semibold text-indigo-600 hover:text-indigo-800 flex items-center gap-1"
            >
              Bảng công việc <ArrowRight className="w-3.5 h-3.5" />
            </button>
          </div>

          <div className="space-y-3">
            {todayDueTasks.length === 0 ? (
              <p className="text-xs text-slate-500 py-4 text-center">Không có nhiệm vụ nào cần làm hôm nay.</p>
            ) : (
              todayDueTasks.slice(0, 5).map((task) => {
                const isOverdue = new Date(task.dueAt).getTime() < Date.now();
                return (
                  <div
                    key={task.id}
                    className={`p-3 rounded-lg border ${
                      isOverdue ? 'border-rose-200 bg-rose-50/40' : 'border-slate-200 bg-white'
                    } flex items-start justify-between gap-3`}
                  >
                    <div className="min-w-0 flex-1">
                      <div className="flex items-center gap-2">
                        <span className="font-semibold text-slate-900 text-xs truncate">{task.title}</span>
                        <Badge status={task.priority} size="sm" />
                        <Badge status={task.status} size="sm" />
                      </div>
                      <p className="text-xs text-slate-500 mt-1 line-clamp-1">{task.description}</p>

                      {/* Checklist Quick Progress */}
                      {task.checklist && task.checklist.length > 0 && (
                        <div className="mt-2 space-y-1">
                          {task.checklist.map((chk) => (
                            <label
                              key={chk.id}
                              className="flex items-center gap-2 text-[11px] text-slate-600 cursor-pointer hover:text-slate-900"
                            >
                              <input
                                type="checkbox"
                                checked={chk.completed}
                                onChange={() => toggleChecklistItem(task.id, chk.id)}
                                className="rounded text-indigo-600 focus:ring-indigo-500 w-3.5 h-3.5"
                              />
                              <span className={chk.completed ? 'line-through text-slate-400' : ''}>
                                {chk.text}
                              </span>
                            </label>
                          ))}
                        </div>
                      )}
                    </div>

                    <button
                      onClick={() => setSelectedTaskForDetail(task)}
                      className="px-2.5 py-1 bg-slate-100 hover:bg-slate-200 text-slate-700 rounded text-xs font-semibold shrink-0"
                    >
                      {vi.tasks.complete}
                    </button>
                  </div>
                );
              })
            )}
          </div>
        </div>

        {/* Maintenance Issues */}
        <div className="bg-white rounded-xl border border-slate-200 p-5 shadow-2xs space-y-4">
          <div className="flex items-center justify-between border-b border-slate-100 pb-3">
            <div className="flex items-center gap-2">
              <Wrench className="w-5 h-5 text-indigo-600" />
              <h2 className="text-base font-semibold text-slate-900">{vi.today.openMaintenance} ({scopeIssues.length})</h2>
            </div>
            <button
              onClick={() => onNavigate(currentLocationId ? 'loc_maintenance' : 'maintenance')}
              className="text-xs font-semibold text-indigo-600 hover:text-indigo-800 flex items-center gap-1"
            >
              {vi.common.viewAll} <ArrowRight className="w-3.5 h-3.5" />
            </button>
          </div>

          <div className="space-y-3">
            {scopeIssues.length === 0 ? (
              <p className="text-xs text-slate-500 py-4 text-center">Không có sự cố bảo trì nào.</p>
            ) : (
              scopeIssues.map((iss) => (
                <div
                  key={iss.id}
                  className="p-3 rounded-lg border border-slate-200 bg-white hover:border-slate-300 space-y-2"
                >
                  <div className="flex items-center justify-between">
                    <span className="font-semibold text-slate-900 text-xs">{iss.id}</span>
                    <div className="flex items-center gap-1.5">
                      <Badge status={iss.severity} size="sm" />
                      <Badge status={iss.status} size="sm" />
                    </div>
                  </div>
                  <p className="text-xs text-slate-700">{iss.description}</p>
                  <p className="text-[11px] text-slate-400">
                    Báo cáo ngày {formatDate(iss.reportedAt)}
                  </p>
                </div>
              ))
            )}
          </div>
        </div>
      </div>

      {/* Task Completion Modal */}
      {selectedTaskForDetail && (
        <Modal
          isOpen={true}
          onClose={() => setSelectedTaskForDetail(null)}
          title={`${vi.tasks.completionModalTitle}: ${selectedTaskForDetail.title}`}
          subtitle="Nhập ghi chú hoặc kết quả hoàn thành nhiệm vụ"
        >
          <div className="space-y-4">
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">{vi.tasks.completionNote}</label>
              <textarea
                rows={3}
                value={taskCompletionNote}
                onChange={(e) => setTaskCompletionNote(e.target.value)}
                placeholder="Ví dụ: Đã kiểm tra không gian, thay ga giường, tất cả thiết bị hoạt động tốt."
                className="w-full px-3 py-2 text-xs border border-slate-200 rounded-lg focus:ring-2 focus:ring-indigo-500 outline-hidden"
              />
            </div>
            <div className="flex justify-end gap-2 pt-2">
              <button
                onClick={() => setSelectedTaskForDetail(null)}
                className="px-4 py-2 border border-slate-200 rounded-lg text-xs font-medium text-slate-600 hover:bg-slate-50"
              >
                {vi.common.cancel}
              </button>
              <button
                disabled={mutationPending || !canCompleteTask(selectedTaskForDetail, bookings) || !hasCapabilityWithLocation(currentUser, 'manageTasks', selectedTaskForDetail.locationId)} onClick={() => void runMutation(async () => {
                  await completeTask(selectedTaskForDetail.id, taskCompletionNote);
                  setSelectedTaskForDetail(null);
                  setTaskCompletionNote('');
                })}
                className="px-4 py-2 bg-emerald-600 hover:bg-emerald-700 text-white rounded-lg text-xs font-semibold shadow-2xs"
              >
                {vi.tasks.finalize}
              </button>
            </div>
          </div>
        </Modal>
      )}
    </div>
  );
};

