import { canCompleteTask, canWorkTaskChecklist, taskCompletionBlocker } from '../../services/supabaseTaskService';
import { useMutation } from '../../hooks/useMutation';
import { canReportMaintenanceAtLocation, canWorkOnTask, hasCapabilityWithLocation, hasCapability } from '../../services/permissionService';
import { shouldUseReceptionShiftOverview } from '../../services/staffMobileMode';
import {
  effectiveHousekeepingStatus,
  getPendingBookingTurnoverForSpace,
} from '../../services/bookingTurnoverPresentation';
import {
  formatOperationalDate,
  formatOperationalTime,
  isBookingArrivalForOperationalDay,
  isBookingDepartureForOperationalDay,
  isOpenMaintenanceIssue,
  isTaskDueByOperationalDay,
  isTaskOverdue,
} from '../../services/operationalPresentation';
import React, { useState } from 'react';
import { useApp } from '../../context/AppContext';
import { StatCard } from '../common/StatCard';
import { Badge } from '../common/Badge';
import { ConfirmDialog } from '../common/ConfirmDialog';
import { Modal } from '../common/Modal';
import { Notice, type NoticeMessage } from '../common/Notice';
import { maintenanceIssueTitle, shortCode } from '../../services/displayCodes';
import { vi, formatCurrency, formatDate } from '../../locales/vi';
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
  const { currentUser,
    bookings,
    bookingPayments = [],
    spaces,
    assets,
    tasks,
    maintenanceIssues,
    updateBookingStatus,
    toggleChecklistItem,
    completeTask,
    locations,
    currentLocationId,
    closedTasksSince,
    realtimeStatus = 'connected',
  } = useApp();
  const { runMutation, mutationPending, mutationError, clearError } = useMutation();

  const [selectedTaskId, setSelectedTaskId] = useState<string | null>(null);
  const [taskCompletionNote, setTaskCompletionNote] = useState('');
  const [notice, setNotice] = useState<NoticeMessage | null>(null);
  const [pendingCheckoutConfirm, setPendingCheckoutConfirm] = useState<{
    booking: Booking;
    dueFormatted: string;
  } | null>(null);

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

  const now = new Date();
  const timeZoneForLocation = (locationId: string) => locations.find((location) => location.id === locationId)?.timezone;
  const activeTimeZone = currentLocationId ? timeZoneForLocation(currentLocationId) : undefined;

  // Today is derived from each record's canonical Location timezone. In the
  // organization-wide view this means each Location contributes its own local day.
  const todayArrivals = scopeBookings.filter((booking) =>
    isBookingArrivalForOperationalDay(booking, now, timeZoneForLocation(booking.locationId))
  );
  const todayDepartures = scopeBookings.filter((booking) =>
    isBookingDepartureForOperationalDay(booking, now, timeZoneForLocation(booking.locationId))
  );

  const effectiveSpaceHousekeeping = (space: (typeof scopeSpaces)[number]) =>
    effectiveHousekeepingStatus(
      space.housekeepingStatus,
      getPendingBookingTurnoverForSpace(space.id, bookings, tasks, closedTasksSince)
    );

  const dirtySpaces = scopeSpaces.filter((s) => effectiveSpaceHousekeeping(s).status === 'dirty');
  const overdueTasks = scopeTasks.filter((task) => isTaskOverdue(task, now));
  const todayDueTasks = scopeTasks.filter((task) =>
    isTaskDueByOperationalDay(task, now, timeZoneForLocation(task.locationId))
  );
  const selectedTaskForDetail = selectedTaskId
    ? scopeTasks.find((task) => task.id === selectedTaskId) ?? null
    : null;
  const openIssues = scopeIssues.filter(isOpenMaintenanceIssue);
  const criticalIssues = openIssues.filter(
    (issue) => issue.severity === 'critical' || issue.severity === 'high'
  );

  const handleCheckInSubmit = (booking: Booking) => runMutation(async () => {
    setNotice(null);
    const result = await updateBookingStatus(booking.id, 'checked_in');
    if (!result.success) {
      setNotice({ tone: 'error', text: result.error || vi.screens.today.nhanPhongThatBai });
    } else {
      setNotice(result.warnings && result.warnings.length > 0
        ? { tone: 'warning', text: vi.screens.today.daNhanPhongLuuY(result.warnings.join('; ')) }
        : { tone: 'success', text: vi.screens.today.daNhanPhongCho(booking.customer.name) });
    }
  });

  const executeCheckOut = (booking: Booking) => runMutation(async () => {
    setNotice(null);
    const result = await updateBookingStatus(booking.id, 'checked_out');
    if (!result.success) {
      setNotice({ tone: 'error', text: result.error || vi.screens.today.traPhongThatBai });
    } else if (result.warnings && result.warnings.length > 0) {
      setNotice({ tone: 'warning', text: vi.screens.today.daTraPhongLuuY(result.warnings.join('; ')) });
    } else {
      setNotice({ tone: 'success', text: vi.screens.today.daTraPhongCho(booking.customer.name) });
    }
    setPendingCheckoutConfirm(null);
  });

  const handleCheckOutSubmit = (booking: Booking) => {
    const rows = bookingPayments.filter((p) => p.bookingId === booking.id);
    const netPaid = rows.reduce((sum, p) => sum + (p.type === 'refund' ? -p.amount : p.amount), 0);
    const due = Math.max(0, booking.pricing.totalAmount - netPaid);
    if (booking.paymentStatus !== 'paid' && booking.pricing.totalAmount > 0 && due > 0) {
      clearError();
      setPendingCheckoutConfirm({
        booking,
        dueFormatted: formatCurrency(due, booking.pricing.currency),
      });
      return;
    }
    return executeCheckOut(booking);
  };

  const hasOpenModal = Boolean(selectedTaskForDetail) || Boolean(pendingCheckoutConfirm);
  const isReceptionShift = shouldUseReceptionShiftOverview(currentUser);
  const canQuickReportIssue =
    isReceptionShift &&
    locations.some((loc) => (!currentLocationId || loc.id === currentLocationId) && canReportMaintenanceAtLocation(currentUser, loc.id));
  const liveBadge =
    realtimeStatus === 'disconnected'
      ? { box: 'border-rose-200 bg-rose-50 text-rose-700', dot: 'bg-rose-600', label: vi.dashboard.liveDisconnected }
      : realtimeStatus === 'connecting'
        ? { box: 'border-amber-200 bg-amber-50 text-amber-800', dot: 'bg-amber-600', label: vi.dashboard.liveConnecting }
        : { box: 'border-emerald-200 bg-emerald-50 text-emerald-700', dot: 'bg-emerald-600', label: vi.dashboard.liveConnected };

  return (
    <div className="space-y-6 pb-12">
      {mutationError && !hasOpenModal && <p role="alert" className="break-words text-sm text-rose-700">{mutationError}</p>}
      <Notice notice={notice} onDismiss={() => setNotice(null)} />
      {/* Top Banner / Header */}
      <div className="flex flex-col justify-between gap-4 rounded-xl border border-slate-200 bg-white p-4 shadow-2xs sm:flex-row sm:items-center sm:p-6">
        <div className="min-w-0">
          <div className="flex flex-wrap items-center gap-2">
            <h1 className="text-2xl font-bold tracking-tight text-slate-900">{vi.today.title}</h1>
            {isReceptionShift && (
              <span className="inline-flex items-center rounded-full border border-indigo-200 bg-indigo-50 px-2.5 py-0.5 text-xs font-semibold text-indigo-700">
                {vi.shell.receptionModeBadge}
              </span>
            )}
            <span className={`hidden md:inline-flex items-center gap-1.5 rounded-full border px-2.5 py-0.5 text-xs font-semibold ${liveBadge.box}`}>
              <span aria-hidden="true" className={`h-1.5 w-1.5 rounded-full ${liveBadge.dot}`} />
              {liveBadge.label}
            </span>
          </div>
          <p className="mt-1 break-words text-xs text-slate-600">
            {activeTimeZone ? formatOperationalDate(now, activeTimeZone) : formatDate(now)} • {currentLocationId ? locations.find((l) => l.id === currentLocationId)?.name : vi.app.allLocations}
          </p>
        </div>

        <div className="grid w-full grid-cols-1 gap-2 min-[430px]:grid-cols-2 sm:flex sm:w-auto sm:items-center">
          <button
            type="button"
            onClick={() => onNavigate(currentLocationId ? 'loc_bookings' : 'bookings')}
            className="flex min-h-11 w-full items-center justify-center gap-1.5 rounded-lg bg-indigo-600 px-3 py-2 text-xs font-semibold text-white shadow-2xs transition-colors hover:bg-indigo-700 sm:w-auto cursor-pointer"
          >
            <Plus aria-hidden="true" className="h-4 w-4" /> {vi.today.quickBooking}
          </button>
          <button
            type="button"
            onClick={() => onNavigate(currentLocationId ? 'loc_tasks' : 'tasks')}
            className="flex min-h-11 w-full items-center justify-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs font-semibold text-slate-700 transition-colors hover:bg-slate-50 sm:w-auto cursor-pointer"
          >
            <Plus aria-hidden="true" className="h-4 w-4" /> {vi.tasks.createTask}
          </button>
          {canQuickReportIssue && (
            <button
              type="button"
              onClick={() => onNavigate(currentLocationId ? 'loc_maintenance' : 'maintenance')}
              className="flex min-h-11 w-full items-center justify-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs font-semibold text-slate-700 transition-colors hover:bg-slate-50 min-[430px]:col-span-2 sm:col-span-1 sm:w-auto cursor-pointer"
            >
              <Wrench aria-hidden="true" className="h-4 w-4 text-indigo-600" /> {vi.today.reportIssueQuick}
            </button>
          )}
        </div>
      </div>

      {/* Critical Operational Attention Bar */}
      {(overdueTasks.length > 0 || criticalIssues.length > 0 || dirtySpaces.length > 0) && (
        <div className="flex flex-col items-start justify-between gap-4 rounded-xl border border-rose-200 bg-rose-50/80 p-4 md:flex-row md:items-center">
          <div className="flex min-w-0 items-start gap-3">
            <div className="shrink-0 rounded-lg bg-rose-100 p-2 text-rose-700">
              <ShieldAlert aria-hidden="true" className="h-5 w-5" />
            </div>
            <div className="min-w-0">
              <h2 className="text-sm font-semibold text-rose-900">{vi.dashboard.criticalAlertTitle}</h2>
              <p className="mt-0.5 break-words text-xs tabular-nums text-rose-700">
                {overdueTasks.length} {vi.dashboard.overdueTasks} • {criticalIssues.length} {vi.dashboard.criticalIssues} •{' '}
                {dirtySpaces.length} {vi.dashboard.dirtySpaces}
              </p>
            </div>
          </div>
          <div className="w-full md:w-auto">
            {overdueTasks.length > 0 && (
              <button
                type="button"
                onClick={() => onNavigate(currentLocationId ? 'loc_tasks' : 'tasks')}
                className="min-h-11 w-full rounded-lg bg-rose-700 px-3 py-2 text-xs font-semibold text-white transition-colors hover:bg-rose-800 md:w-auto cursor-pointer"
              >
                {vi.dashboard.handleOverdueTasks} ({overdueTasks.length})
              </button>
            )}
          </div>
        </div>
      )}

      {/* Metrics Row */}
      <div className="grid grid-cols-2 gap-4 lg:grid-cols-5">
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
          subtitle={vi.screens.today.tongSoKhongGian(scopeSpaces.length)}
          icon={AlertTriangle}
          color="rose"
          onClick={() => onNavigate(currentLocationId ? 'loc_spaces' : 'spaces')}
        />
        <StatCard
          title={vi.locationOverview.openTasksTitle}
          value={todayDueTasks.length}
          subtitle={vi.screens.today.treHan(overdueTasks.length)}
          icon={Clock}
          color="purple"
          onClick={() => onNavigate(currentLocationId ? 'loc_tasks' : 'tasks')}
        />
        <StatCard
          title={vi.today.activeIssues}
          value={openIssues.length}
          subtitle={vi.today.unresolvedFaults}
          icon={Wrench}
          color="emerald"
          onClick={() => onNavigate(currentLocationId ? 'loc_maintenance' : 'maintenance')}
        />
      </div>

      {/* Main Grid: Arrivals & Departures + Space Readiness */}
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
        {/* Arrivals & Departures Box */}
        <div className="space-y-4 rounded-xl border border-slate-200 bg-white p-4 shadow-2xs sm:p-5">
          <div className="flex flex-col gap-2 border-b border-slate-100 pb-3 min-[430px]:flex-row min-[430px]:items-center min-[430px]:justify-between">
            <div className="flex min-w-0 items-start gap-2">
              <Calendar className="mt-px h-5 w-5 shrink-0 text-indigo-600" />
              <h2 className="min-w-0 break-words text-base font-semibold text-slate-900">{vi.screens.today.luotNhanPhongTraPhong}</h2>
            </div>
            <button
              onClick={() => onNavigate(currentLocationId ? 'loc_bookings' : 'bookings')}
              className="flex min-h-10 shrink-0 items-center gap-1 self-start text-xs font-semibold text-indigo-600 hover:text-indigo-800 min-[430px]:self-auto"
            >
              {vi.common.viewAll} <ArrowRight className="h-3.5 w-3.5" />
            </button>
          </div>

          <div className="space-y-4">
            {/* Arrivals */}
            <div>
              <span className="mb-2 block text-xs font-bold uppercase tracking-wider text-slate-500">
                {vi.today.arrivalsToday} ({todayArrivals.length})
              </span>
              {todayArrivals.length === 0 ? (
                <div className="rounded-lg bg-slate-50 p-3 text-center text-xs text-slate-500">
                  {vi.dashboard.noArrivalsToday}
                </div>
              ) : (
                <div className="space-y-2">
                  {todayArrivals.map((bk) => {
                    const assignedSpaces = scopeSpaces.filter((s) => bk.spaceIds.includes(s.id));
                    const isDirty = assignedSpaces.some((s) => effectiveSpaceHousekeeping(s).status === 'dirty');
                    const loc = locations.find((l) => l.id === bk.locationId);
                    const canRequestCheckIn = bk.bookingStatus === 'confirmed';

                    return (
                      <div
                        key={bk.id}
                        className="flex flex-col items-stretch gap-3 rounded-lg border border-slate-200 bg-slate-50/50 p-3 hover:border-slate-300 min-[430px]:flex-row min-[430px]:items-center min-[430px]:justify-between"
                      >
                        <div className="min-w-0 flex-1">
                          <div className="flex min-w-0 flex-wrap items-center gap-2">
                            <span className="min-w-0 break-words text-sm font-semibold text-slate-900">
                              {bk.customer.name}
                            </span>
                            <Badge status={bk.bookingStatus} size="sm" />
                            {isDirty && (
                              <span className="rounded border border-rose-200 bg-rose-100 px-1.5 py-0.5 text-xs font-bold text-rose-700">
                                {vi.statuses.dirty.toUpperCase()}
                              </span>
                            )}
                          </div>
                          <p className="mt-0.5 break-words text-xs text-slate-500">
                            {assignedSpaces.map((s) => s.name).join(', ') || vi.screens.today.chuaGanPhong} • {loc?.name}
                          </p>
                          <p className="mt-0.5 text-xs text-slate-500">{vi.screens.today.gioDuKien}{formatOperationalTime(bk.startDateTime, loc?.timezone)} • {bk.guestCount} {vi.dashboard.guestCount}
                          </p>
                        </div>
                        <button
                          disabled={mutationPending || !canRequestCheckIn || !hasCapabilityWithLocation(currentUser, 'manageBookings', bk.locationId)}
                          onClick={() => handleCheckInSubmit(bk)}
                          className="min-h-11 w-full shrink-0 rounded-lg bg-indigo-600 px-3 py-2 text-xs font-semibold text-white shadow-2xs transition-colors hover:bg-indigo-700 disabled:cursor-not-allowed disabled:opacity-50 min-[430px]:w-auto"
                        >
                          {canRequestCheckIn ? vi.today.checkInAction : vi.screens.today.canXacNhan}
                        </button>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>

            {/* Departures */}
            <div>
              <span className="mb-2 block text-xs font-bold uppercase tracking-wider text-slate-500">
                {vi.today.departuresToday} ({todayDepartures.length})
              </span>
              {todayDepartures.length === 0 ? (
                <div className="rounded-lg bg-slate-50 p-3 text-center text-xs text-slate-500">
                  {vi.dashboard.noDeparturesToday}
                </div>
              ) : (
                <div className="space-y-2">
                  {todayDepartures.map((bk) => {
                    const assignedSpaces = scopeSpaces.filter((s) => bk.spaceIds.includes(s.id));
                    const loc = locations.find((l) => l.id === bk.locationId);
                    return (
                      <div
                        key={bk.id}
                        className="flex flex-col items-stretch gap-3 rounded-lg border border-slate-200 bg-slate-50/50 p-3 hover:border-slate-300 min-[430px]:flex-row min-[430px]:items-center min-[430px]:justify-between"
                      >
                        <div className="min-w-0 flex-1">
                          <div className="flex min-w-0 flex-wrap items-center gap-2">
                            <span className="min-w-0 break-words text-sm font-semibold text-slate-900">
                              {bk.customer.name}
                            </span>
                            <Badge status={bk.bookingStatus} size="sm" />
                          </div>
                          <p className="mt-0.5 break-words text-xs text-slate-500">
                            {assignedSpaces.map((s) => s.name).join(', ')}
                          </p>
                          <p className="mt-0.5 text-xs text-slate-500">{vi.screens.today.hanTraPhong}{formatOperationalTime(bk.endDateTime, loc?.timezone)}
                          </p>
                        </div>
                        <button
                          disabled={mutationPending || !hasCapabilityWithLocation(currentUser, 'manageBookings', bk.locationId)} onClick={() => handleCheckOutSubmit(bk)}
                          className="min-h-11 w-full shrink-0 rounded-lg bg-amber-700 px-3 py-2 text-xs font-semibold text-white shadow-2xs transition-colors hover:bg-amber-800 min-[430px]:w-auto"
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
        <div className="space-y-4 rounded-xl border border-slate-200 bg-white p-4 shadow-2xs sm:p-5">
          <div className="flex flex-col gap-2 border-b border-slate-100 pb-3 min-[430px]:flex-row min-[430px]:items-center min-[430px]:justify-between">
            <div className="flex min-w-0 items-start gap-2">
              <Sparkles className="mt-px h-5 w-5 shrink-0 text-indigo-600" />
              <h2 className="min-w-0 break-words text-base font-semibold text-slate-900">{vi.today.housekeepingAlerts}</h2>
            </div>
            <button
              onClick={() => onNavigate(currentLocationId ? 'loc_spaces' : 'spaces')}
              className="flex min-h-10 shrink-0 items-center gap-1 self-start text-xs font-semibold text-indigo-600 hover:text-indigo-800 min-[430px]:self-auto"
            >
              {vi.locationOverview.allSpaces} <ArrowRight className="h-3.5 w-3.5" />
            </button>
          </div>

          <div tabIndex={0} role="region" aria-label={vi.screens.today.danhSachPhong} className="grid max-h-[380px] rounded-lg focus-visible:outline-2 focus-visible:outline-indigo-500 grid-cols-1 gap-3 overflow-y-auto pr-1 sm:grid-cols-2">
            {scopeSpaces.map((space) => {
              const loc = locations.find((l) => l.id === space.locationId);
              return (
                <div
                  key={space.id}
                  className="min-w-0 space-y-2 rounded-lg border border-slate-200 bg-white p-3 transition-all hover:border-slate-300"
                >
                  <div className="flex min-w-0 items-start justify-between gap-2">
                    <div className="min-w-0">
                      <h3 className="break-words text-xs font-semibold text-slate-900">{space.name}</h3>
                      <p className="break-words text-xs text-slate-600">{loc?.name}</p>
                    </div>
                    <span className="max-w-[40%] shrink-0 break-all text-right font-mono text-xs text-slate-600">{space.code}</span>
                  </div>

                  <div className="flex flex-wrap gap-1">
                    <Badge status={space.operationalStatus} size="sm" />
                    <Badge status={space.occupancyStatus} size="sm" />
                    {(() => {
                      const hk = effectiveSpaceHousekeeping(space);
                      return (
                        <Badge
                          status={hk.status}
                          label={hk.awaitingTurnover ? vi.spaces.awaitingTurnover : undefined}
                          size="sm"
                        />
                      );
                    })()}
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      </div>

      {/* Tasks & Maintenance Issues Grid */}
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
        {/* Today Tasks */}
        <div className="space-y-4 rounded-xl border border-slate-200 bg-white p-4 shadow-2xs sm:p-5">
          <div className="flex flex-col gap-2 border-b border-slate-100 pb-3 min-[430px]:flex-row min-[430px]:items-center min-[430px]:justify-between">
            <div className="flex min-w-0 items-start gap-2">
              <Clock className="mt-px h-5 w-5 shrink-0 text-indigo-600" />
              <h2 className="min-w-0 break-words text-base font-semibold text-slate-900">{vi.locationOverview.openTasksTitle} ({todayDueTasks.length})</h2>
            </div>
            <button
              onClick={() => onNavigate(currentLocationId ? 'loc_tasks' : 'tasks')}
              className="flex min-h-10 shrink-0 items-center gap-1 self-start text-xs font-semibold text-indigo-600 hover:text-indigo-800 min-[430px]:self-auto"
            >
              {vi.locationOverview.taskBoard} <ArrowRight className="h-3.5 w-3.5" />
            </button>
          </div>

          <div className="space-y-3">
            {todayDueTasks.length === 0 ? (
              <p className="py-4 text-center text-xs text-slate-500">{vi.dashboard.noOpenTasks}</p>
            ) : (
              todayDueTasks.slice(0, 5).map((task) => {
                const isOverdue = isTaskOverdue(task, now);
                return (
                  <div
                    key={task.id}
                    className={`rounded-lg border p-3 ${
                      isOverdue ? 'border-rose-200 bg-rose-50/40' : 'border-slate-200 bg-white'
                    } flex flex-col items-stretch gap-3 min-[430px]:flex-row min-[430px]:items-start min-[430px]:justify-between`}
                  >
                    <div className="min-w-0 flex-1">
                      <div className="flex min-w-0 flex-wrap items-center gap-2">
                        <span className="min-w-0 break-words text-xs font-semibold text-slate-900">{task.title}</span>
                        <Badge status={task.priority} size="sm" />
                        <Badge status={task.status} size="sm" />
                      </div>
                      <p className="mt-1 break-words text-xs text-slate-500">{task.description}</p>

                      {/* Checklist Quick Progress */}
                      {task.checklist && task.checklist.length > 0 && (() => {
                        const canCheck = canWorkOnTask(currentUser, task) && canWorkTaskChecklist(task, bookings);
                        return (
                          <div className="mt-2 space-y-1">
                            {task.checklist.map((chk) => (
                              <label
                                key={chk.id}
                                className="flex min-h-11 w-full min-w-0 cursor-pointer items-center gap-3 rounded px-1 text-xs text-slate-600 hover:bg-slate-50 hover:text-slate-900"
                              >
                                <input
                                  type="checkbox"
                                  checked={chk.completed}
                                  disabled={mutationPending || !canCheck}
                                  onChange={() => void runMutation(() => toggleChecklistItem(task.id, chk.id))}
                                  className="h-6 w-6 shrink-0 rounded text-indigo-600 focus:ring-indigo-500"
                                />
                                <span className={`min-w-0 break-words ${chk.completed ? 'line-through text-slate-500' : ''}`}>
                                  {chk.text}
                                </span>
                              </label>
                            ))}
                          </div>
                        );
                      })()}
                    </div>

                    {canWorkOnTask(currentUser, task) && (
                      <button
                        type="button"
                        onClick={() => {
                          clearError();
                          setSelectedTaskId(task.id);
                        }}
                        className="min-h-11 w-full shrink-0 rounded bg-slate-100 px-2.5 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-200 min-[430px]:w-auto cursor-pointer"
                      >
                        {vi.tasks.complete}
                      </button>
                    )}
                  </div>
                );
              })
            )}
          </div>
        </div>

        {/* Maintenance Issues */}
        <div className="space-y-4 rounded-xl border border-slate-200 bg-white p-4 shadow-2xs sm:p-5">
          <div className="flex flex-col gap-2 border-b border-slate-100 pb-3 min-[430px]:flex-row min-[430px]:items-center min-[430px]:justify-between">
            <div className="flex min-w-0 items-start gap-2">
              <Wrench className="mt-px h-5 w-5 shrink-0 text-indigo-600" />
              <h2 className="min-w-0 break-words text-base font-semibold text-slate-900">{vi.today.openMaintenance} ({openIssues.length})</h2>
            </div>
            <button
              onClick={() => onNavigate(currentLocationId ? 'loc_maintenance' : 'maintenance')}
              className="flex min-h-10 shrink-0 items-center gap-1 self-start text-xs font-semibold text-indigo-600 hover:text-indigo-800 min-[430px]:self-auto"
            >
              {vi.common.viewAll} <ArrowRight className="h-3.5 w-3.5" />
            </button>
          </div>

          <div className="space-y-3">
            {openIssues.length === 0 ? (
              <p className="py-4 text-center text-xs text-slate-500">{vi.dashboard.noOpenIssues}</p>
            ) : (
              openIssues.map((iss) => (
                <div
                  key={iss.id}
                  className="space-y-2 rounded-lg border border-slate-200 bg-white p-3 hover:border-slate-300"
                >
                  <div className="flex flex-wrap items-start justify-between gap-2">
                    <span className="min-w-0 break-words text-xs font-semibold text-slate-900">{maintenanceIssueTitle(iss, spaces, assets)} <span className="font-mono font-normal text-slate-500" title={iss.id}>#{shortCode(iss.id)}</span></span>
                    <div className="flex flex-wrap items-center gap-1.5">
                      <Badge status={iss.severity} size="sm" />
                      <Badge status={iss.status} size="sm" />
                    </div>
                  </div>
                  <p className="break-words text-xs text-slate-700">{iss.description}</p>
                  <p className="text-xs text-slate-500">{vi.screens.today.baoCaoNgay}{formatOperationalDate(iss.reportedAt, timeZoneForLocation(iss.locationId))}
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
          onClose={() => {
            clearError();
            setSelectedTaskId(null);
          }}
          title={`${vi.tasks.completionModalTitle}: ${selectedTaskForDetail.title}`}
          subtitle={vi.screens.today.nhapGhiChuHoacKet}
          error={mutationError}
        >
          <div className="space-y-4">
            <div>
              <label htmlFor="today-view-field-1" className="mb-1 block text-xs font-semibold text-slate-700">{vi.tasks.completionNote}</label>
              <textarea id="today-view-field-1"
                rows={3}
                value={taskCompletionNote}
                onChange={(e) => setTaskCompletionNote(e.target.value)}
                placeholder={vi.screens.today.viDuDaKiemTra}
                className="min-h-28 w-full rounded-lg border border-slate-200 px-3 py-2 text-base focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-indigo-500 sm:text-xs"
              />
            </div>
            {taskCompletionBlocker(selectedTaskForDetail, bookings) && (
              <p className="rounded-lg bg-amber-50 px-3 py-2 text-sm text-amber-900">{taskCompletionBlocker(selectedTaskForDetail, bookings)}</p>
            )}
            <div className="flex flex-col-reverse gap-2 pt-2 min-[430px]:flex-row min-[430px]:justify-end">
              <button
                type="button"
                disabled={mutationPending}
                onClick={() => {
                  clearError();
                  setSelectedTaskId(null);
                }}
                className="min-h-11 w-full rounded-lg border border-slate-300 px-4 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50 disabled:opacity-50 min-[430px]:w-auto"
              >
                {vi.common.cancel}
              </button>
              <button
                type="button"
                disabled={mutationPending || !canCompleteTask(selectedTaskForDetail, bookings) || !canWorkOnTask(currentUser, selectedTaskForDetail)} onClick={() => void runMutation(async () => {
                  await completeTask(selectedTaskForDetail.id, taskCompletionNote);
                  setSelectedTaskId(null);
                  setTaskCompletionNote('');
                })}
                className="min-h-11 w-full rounded-lg bg-indigo-600 px-4 py-2 text-xs font-semibold text-white shadow-2xs hover:bg-indigo-700 disabled:opacity-50 min-[430px]:w-auto"
              >
                {mutationPending ? vi.common.saving : vi.tasks.finalize}
              </button>
            </div>
          </div>
        </Modal>
      )}

      <ConfirmDialog
        isOpen={Boolean(pendingCheckoutConfirm)}
        onClose={() => {
          if (!mutationPending) {
            clearError();
            setPendingCheckoutConfirm(null);
          }
        }}
        onConfirm={async () => {
          if (!pendingCheckoutConfirm) return;
          await executeCheckOut(pendingCheckoutConfirm.booking);
        }}
        title={vi.confirmActions.checkoutUnpaidTitle}
        message={
          pendingCheckoutConfirm
            ? vi.confirmActions.checkoutUnpaidMessage(
                pendingCheckoutConfirm.booking.customer.name,
                pendingCheckoutConfirm.dueFormatted,
              )
            : ''
        }
        tone="warning"
        pending={mutationPending}
        error={mutationError}
      />
    </div>
  );
};
