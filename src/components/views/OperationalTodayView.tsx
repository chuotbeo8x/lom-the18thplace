import React, { useState } from 'react';
import {
  AlertTriangle,
  ArrowRight,
  Box,
  CalendarDays,
  CheckCircle2,
  CheckSquare,
  Clock,
  Landmark,
  Layers,
  Package,
  Plus,
  Sparkles,
  Users,
  Wrench,
} from 'lucide-react';
import { useApp } from '../../context/AppContext';
import { useMutation } from '../../hooks/useMutation';
import {
  canAccessAppView,
  canAssignMaintenanceAtLocation,
  canRecordStockMovementType,
  canReportMaintenanceAtLocation,
  canResolveMaintenance,
  canSelfAssignMaintenanceAtLocation,
  canSetSpaceHousekeepingStatus,
  canStartMaintenance,
  canWorkOnTask,
  type AppViewId,
} from '../../services/permissionService';
import { getStaffMobileMode } from '../../services/staffMobileMode';
import {
  canCompleteTask,
  canWorkTaskChecklist,
  taskCompletionBlocker,
} from '../../services/supabaseTaskService';
import { getActiveInventoryItems } from '../../services/inventoryAggregatePresentation';
import {
  formatOperationalDate,
  formatOperationalTime,
  isOpenMaintenanceIssue,
  isTaskDueByOperationalDay,
  isTaskOverdue,
} from '../../services/operationalPresentation';
import {
  effectiveHousekeepingStatus,
  getPendingBookingTurnoverForSpace,
} from '../../services/bookingTurnoverPresentation';
import { maintenanceIssueTitle, shortCode } from '../../services/displayCodes';
import { assertEditSnapshotCurrent } from '../../services/editSnapshotGuard';
import { Badge } from '../common/Badge';
import { EmptyState } from '../common/EmptyState';
import { Modal } from '../common/Modal';
import { Notice, type NoticeMessage } from '../common/Notice';
import { SearchableSelect } from '../common/SearchableSelect';
import { getLocalizedStatus, vi } from '../../locales/vi';
import type { IssueSeverity, MaintenanceIssue } from '../../types';

type Destination = {
  id: AppViewId;
  label: string;
  description: string;
  icon: React.ComponentType<{ className?: string }>;
};

const ISSUE_SEVERITIES: IssueSeverity[] = ['low', 'normal', 'high', 'critical'];

export const OperationalTodayView: React.FC<{ onNavigate: (tab: string) => void }> = ({ onNavigate }) => {
  const {
    organization,
    currentUser,
    currentLocationId,
    activeLocation,
    tasks,
    bookings = [],
    maintenanceIssues,
    spaces,
    assets = [],
    inventoryItems,
    people,
    locations,
    closedTasksSince,
    toggleChecklistItem,
    completeTask,
    updateSpaceStatuses,
    addIssue,
    updateIssueStatus,
  } = useApp();
  const { runMutation, requestOptions, mutationPending, mutationError, clearError } = useMutation();

  const [notice, setNotice] = useState<NoticeMessage | null>(null);
  const [selectedTaskId, setSelectedTaskId] = useState<string | null>(null);
  const [taskCompletionNote, setTaskCompletionNote] = useState('');
  const [isReportOpen, setIsReportOpen] = useState(false);
  const [reportForm, setReportForm] = useState<{
    locationId: string;
    spaceId: string;
    severity: IssueSeverity;
    description: string;
  }>({
    locationId: '',
    spaceId: '',
    severity: 'normal',
    description: '',
  });
  const [selectedIssueForResolve, setSelectedIssueForResolve] = useState<MaintenanceIssue | null>(null);
  const [resolutionText, setResolutionText] = useState('');

  const now = new Date();
  const timeZoneFor = (locationId: string) => locations.find((location) => location.id === locationId)?.timezone;

  const scopedTasks = currentLocationId ? tasks.filter((task) => task.locationId === currentLocationId) : tasks;
  const scopedIssues = currentLocationId
    ? maintenanceIssues.filter((issue) => issue.locationId === currentLocationId)
    : maintenanceIssues;
  const scopedSpaces = currentLocationId ? spaces.filter((space) => space.locationId === currentLocationId) : spaces;
  const scopedPeople = currentLocationId
    ? people.filter((person) =>
        person.roles.includes('owner') ||
        person.roles.includes('admin') ||
        person.assignedLocationIds.includes(currentLocationId)
      )
    : people;
  const activeItems = getActiveInventoryItems(inventoryItems);
  const openTasks = scopedTasks.filter((task) => task.status !== 'completed' && task.status !== 'cancelled');
  const openIssues = scopedIssues.filter(isOpenMaintenanceIssue);
  const dirtySpaces = scopedSpaces.filter(
    (space) =>
      effectiveHousekeepingStatus(
        space.housekeepingStatus,
        getPendingBookingTurnoverForSpace(space.id, bookings, tasks, closedTasksSince)
      ).status === 'dirty'
  );

  const scopeArg = currentLocationId ?? undefined;
  const tasksView: AppViewId = currentLocationId ? 'loc_tasks' : 'tasks';
  const spacesView: AppViewId = currentLocationId ? 'loc_spaces' : 'spaces';
  const maintenanceView: AppViewId = currentLocationId ? 'loc_maintenance' : 'maintenance';
  const inventoryView: AppViewId = currentLocationId ? 'loc_inventory' : 'inventory';
  const canSeeTasks = canAccessAppView(currentUser, tasksView, scopeArg);
  const canSeeSpaces = canAccessAppView(currentUser, spacesView, scopeArg);
  const dueToday = openTasks.filter((task) => isTaskDueByOperationalDay(task, now, timeZoneFor(task.locationId)));
  const myTasks = dueToday
    .filter((task) => task.assignedTo === currentUser.id)
    .sort((a, b) => a.dueAt.localeCompare(b.dueAt));
  const unassignedToday = dueToday.filter((task) => !task.assignedTo).length;

  const staffMode = getStaffMobileMode(currentUser);
  const isFieldBasic = staffMode === 'field_basic';
  const reportableLocations = locations.filter(
    (loc) => (!currentLocationId || loc.id === currentLocationId) && canReportMaintenanceAtLocation(currentUser, loc.id),
  );
  const canQuickReport = isFieldBasic && reportableLocations.length > 0 && Boolean(addIssue);
  const canQuickConsumption =
    isFieldBasic &&
    locations.some(
      (loc) => (!currentLocationId || loc.id === currentLocationId) && canRecordStockMovementType(currentUser, loc.id, 'consumption'),
    );
  const canInlineTaskWork = Boolean(toggleChecklistItem && completeTask);
  const isMaintenanceWorker =
    isFieldBasic &&
    currentUser.roles.includes('maintenance') &&
    canAccessAppView(currentUser, maintenanceView, scopeArg);
  const myAssignedIssues = isMaintenanceWorker
    ? openIssues.filter((issue) => issue.assignedTo === currentUser.id)
    : [];

  const selectedTask = selectedTaskId ? scopedTasks.find((task) => task.id === selectedTaskId) ?? null : null;
  const hasOpenModal = Boolean(selectedTask || isReportOpen || selectedIssueForResolve);
  const reportableSpaces = spaces.filter((space) => space.locationId === reportForm.locationId);

  const openTaskWorkModal = (taskId: string) => {
    clearError();
    setNotice(null);
    setTaskCompletionNote('');
    setSelectedTaskId(taskId);
  };

  const openQuickReportModal = () => {
    clearError();
    setNotice(null);
    const defaultLocId =
      currentLocationId && canReportMaintenanceAtLocation(currentUser, currentLocationId)
        ? currentLocationId
        : reportableLocations[0]?.id ?? '';
    setReportForm({
      locationId: defaultLocId,
      spaceId: '',
      severity: 'normal',
      description: '',
    });
    setIsReportOpen(true);
  };

  const handleMarkCleanQuick = (spaceId: string, spaceName: string) =>
    void (async () => {
      if (!updateSpaceStatuses) return;
      let cleaned = false;
      const ok = await runMutation(async () => {
        const space = spaces.find((candidate) => candidate.id === spaceId);
        if (!space || !canSetSpaceHousekeepingStatus(currentUser, space.locationId)) return;
        await updateSpaceStatuses(space.id, undefined, undefined, 'clean');
        cleaned = true;
      });
      if (ok && cleaned) {
        setNotice({ tone: 'success', text: vi.myWork.markedCleanSuccess(spaceName) });
      }
    })();

  const handleCompleteSelectedTask = () =>
    void (async () => {
      if (!selectedTask || !completeTask) return;
      let completed = false;
      const ok = await runMutation(async () => {
        if (!canCompleteTask(selectedTask, bookings) || !canWorkOnTask(currentUser, selectedTask)) return;
        await completeTask(selectedTask.id, taskCompletionNote);
        completed = true;
        setSelectedTaskId(null);
        setTaskCompletionNote('');
      });
      if (ok && completed) {
        setNotice({ tone: 'success', text: vi.myWork.taskCompletedSuccess });
      }
    })();

  const handleQuickReportSubmit = (event: React.FormEvent) => {
    event.preventDefault();
    void (async () => {
      if (!addIssue) return;
      let reported = false;
      const ok = await runMutation(async () => {
        const trimmedDesc = reportForm.description.trim();
        if (!trimmedDesc || !canReportMaintenanceAtLocation(currentUser, reportForm.locationId)) return;
        const manager = canAssignMaintenanceAtLocation(currentUser, reportForm.locationId);
        const selfAssign = !manager && canSelfAssignMaintenanceAtLocation(currentUser, reportForm.locationId);
        const issue = {
          organizationId: organization.id,
          locationId: reportForm.locationId,
          spaceId: reportForm.spaceId || undefined,
          reportedBy: currentUser.name,
          assignedTo: manager ? undefined : selfAssign ? currentUser.id : undefined,
          severity: reportForm.severity,
          description: trimmedDesc,
          status: 'reported' as const,
        };
        await addIssue(issue, requestOptions(issue));
        reported = true;
        setIsReportOpen(false);
        setReportForm((prev) => ({ ...prev, spaceId: '', description: '' }));
      });
      if (ok && reported) {
        setNotice({ tone: 'success', text: vi.screens.maintenance.daBaoCaoSuCo });
      }
    })();
  };

  const asVersionedIssue = (issue: MaintenanceIssue) => ({
    ...issue,
    updatedAt: issue.updatedAt ?? issue.reportedAt,
  });

  const handleStartIssue = (issue: MaintenanceIssue) =>
    void (async () => {
      if (!updateIssueStatus || !canStartMaintenance(currentUser, issue)) return;
      let started = false;
      const ok = await runMutation(async () => {
        await updateIssueStatus(issue.id, 'in_progress');
        started = true;
      });
      if (ok && started) {
        setNotice({ tone: 'success', text: vi.myWork.issueStartedSuccess });
      }
    })();

  const handleResolveIssueSubmit = () =>
    void (async () => {
      if (!selectedIssueForResolve || !updateIssueStatus) return;
      const trimmed = resolutionText.trim();
      if (!trimmed || !canResolveMaintenance(currentUser, selectedIssueForResolve)) return;
      let resolved = false;
      const ok = await runMutation(async () => {
        const current = maintenanceIssues.find((candidate) => candidate.id === selectedIssueForResolve.id);
        assertEditSnapshotCurrent(
          asVersionedIssue(selectedIssueForResolve),
          current ? asVersionedIssue(current) : undefined,
          vi.screens.maintenance.suCo,
        );
        await updateIssueStatus(selectedIssueForResolve.id, 'resolved', trimmed);
        resolved = true;
        setSelectedIssueForResolve(null);
        setResolutionText('');
      });
      if (ok && resolved) {
        setNotice({ tone: 'success', text: vi.myWork.issueResolvedSuccess });
      }
    })();

  const destinationCandidates: Destination[] = currentLocationId
    ? [
        { id: 'loc_spaces', label: vi.nav.spaces, description: vi.screens.operationalToday.khongGianCanVeSinh(dirtySpaces.length), icon: Layers },
        { id: 'loc_calendar', label: vi.nav.calendar, description: vi.myWork.calendarHint, icon: CalendarDays },
        { id: 'loc_tasks', label: vi.nav.tasks, description: vi.screens.operationalToday.nhiemVuDangMo(openTasks.length), icon: CheckSquare },
        { id: 'loc_maintenance', label: vi.nav.maintenance, description: vi.screens.operationalToday.suCoDangMo(openIssues.length), icon: Wrench },
        { id: 'loc_assets', label: vi.nav.assets, description: vi.screens.operationalToday.taiSanTrongPhamVi, icon: Box },
        { id: 'loc_inventory', label: vi.nav.inventory, description: vi.screens.operationalToday.matHangDuocPhepXem(activeItems.length), icon: Package },
        { id: 'loc_finance', label: vi.nav.finance, description: vi.screens.finance.subtitle, icon: Landmark },
        { id: 'loc_people', label: vi.nav.people, description: vi.screens.operationalToday.nguoiTrongDanhBaDuoc(scopedPeople.length), icon: Users },
      ]
    : [
        { id: 'spaces', label: vi.nav.spaces, description: vi.screens.operationalToday.khongGianCanVeSinh(dirtySpaces.length), icon: Layers },
        { id: 'calendar', label: vi.nav.calendar, description: vi.myWork.calendarHint, icon: CalendarDays },
        { id: 'tasks', label: vi.nav.tasks, description: vi.screens.operationalToday.nhiemVuDangMo(openTasks.length), icon: CheckSquare },
        { id: 'maintenance', label: vi.nav.maintenance, description: vi.screens.operationalToday.suCoDangMo(openIssues.length), icon: Wrench },
        { id: 'assets', label: vi.nav.assets, description: vi.screens.operationalToday.taiSanTrongPhamVi2, icon: Box },
        { id: 'inventory', label: vi.nav.inventory, description: vi.screens.operationalToday.matHangDuocPhepXem(activeItems.length), icon: Package },
        { id: 'finance', label: vi.nav.finance, description: vi.screens.finance.subtitle, icon: Landmark },
        { id: 'people', label: vi.nav.people, description: vi.screens.operationalToday.nguoiTrongDanhBaDuoc(scopedPeople.length), icon: Users },
      ];

  const destinations = destinationCandidates.filter((destination) =>
    canAccessAppView(currentUser, destination.id, currentLocationId ?? undefined)
  );

  return (
    <div className="space-y-6 pb-12">
      {mutationError && !hasOpenModal && (
        <p role="alert" className="break-words text-sm text-rose-700">{mutationError}</p>
      )}
      <Notice notice={notice} onDismiss={() => setNotice(null)} />

      <div className="rounded-xl border border-slate-200 bg-white p-4 shadow-2xs sm:p-6">
        <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-2">
              <h1 className="text-2xl font-bold tracking-tight text-slate-900">
                {currentLocationId && activeLocation ? activeLocation.name : vi.today.title}
              </h1>
              {isFieldBasic && (
                <span className="inline-flex items-center rounded-full border border-indigo-200 bg-indigo-50 px-2.5 py-0.5 text-xs font-semibold text-indigo-700">
                  {vi.shell.fieldModeBadge}
                </span>
              )}
            </div>
            <p className="mt-1 break-words text-xs text-slate-600">
              {currentLocationId && activeLocation
                ? vi.myWork.locationSubtitle(activeLocation.name)
                : vi.myWork.subtitle}
            </p>
            {currentLocationId && activeLocation?.address && (
              <p className="mt-2 break-words text-xs text-slate-600">{activeLocation.address}</p>
            )}
          </div>

          {(canQuickReport || canQuickConsumption) && (
            <div className="grid w-full grid-cols-1 gap-2 min-[430px]:grid-cols-2 sm:flex sm:w-auto sm:shrink-0 sm:items-center">
              {canQuickReport && (
                <button
                  type="button"
                  onClick={openQuickReportModal}
                  className="flex min-h-11 w-full items-center justify-center gap-1.5 rounded-lg bg-indigo-600 px-3 py-2 text-xs font-semibold text-white shadow-2xs transition-colors hover:bg-indigo-700 sm:w-auto cursor-pointer"
                >
                  <Plus aria-hidden="true" className="h-4 w-4" />
                  {vi.myWork.reportIssueQuick}
                </button>
              )}
              {canQuickConsumption && (
                <button
                  type="button"
                  onClick={() => onNavigate(inventoryView)}
                  className="flex min-h-11 w-full items-center justify-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs font-semibold text-slate-700 transition-colors hover:bg-slate-50 sm:w-auto cursor-pointer"
                >
                  <Package aria-hidden="true" className="h-4 w-4 text-indigo-600" />
                  {vi.myWork.recordConsumptionQuick}
                </button>
              )}
            </div>
          )}
        </div>
      </div>

      {(canSeeTasks || (canSeeSpaces && dirtySpaces.length > 0)) && (
        <div className="grid grid-cols-1 gap-4 lg:grid-cols-3">
          {canSeeTasks && (
            <section aria-labelledby="my-work-title" className="rounded-xl border border-slate-200 bg-white p-4 shadow-2xs lg:col-span-2">
              <div className="flex items-center justify-between gap-2">
                <h2 id="my-work-title" className="flex items-center gap-2 text-base font-semibold text-slate-900">
                  <CheckSquare className="h-4 w-4 text-indigo-600" aria-hidden="true" />
                  {vi.myWork.title} ({myTasks.length})
                </h2>
              </div>
              {myTasks.length === 0 ? (
                <div className="mt-3">
                  <EmptyState compact title={vi.myWork.empty} />
                </div>
              ) : (
                <ul className="mt-3 divide-y divide-slate-100">
                  {myTasks.slice(0, 8).map((task) => {
                    const space = spaces.find((candidate) => candidate.id === task.spaceId);
                    const done = task.checklist.filter((item) => item.completed).length;
                    const overdue = isTaskOverdue(task, now);
                    return (
                      <li key={task.id}>
                        <button
                          type="button"
                          onClick={() => (canInlineTaskWork ? openTaskWorkModal(task.id) : onNavigate(tasksView))}
                          className="flex min-h-14 w-full min-w-0 items-start gap-3 py-2.5 text-left hover:bg-slate-50 cursor-pointer"
                        >
                          <span className="min-w-0 flex-1">
                            <span className="block break-words text-sm font-semibold text-slate-900">{task.title}</span>
                            <span className="mt-0.5 flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-slate-600">
                              {space && <span>{space.name}</span>}
                              <span className={`inline-flex items-center gap-1 ${overdue ? 'font-semibold text-rose-700' : ''}`}>
                                <Clock className="h-3.5 w-3.5" aria-hidden="true" />
                                {overdue ? vi.myWork.overdue : vi.myWork.due(formatOperationalTime(task.dueAt, timeZoneFor(task.locationId)))}
                              </span>
                              {task.checklist.length > 0 && <span>{vi.myWork.checklist(done, task.checklist.length)}</span>}
                              {canInlineTaskWork && (
                                <span className="font-semibold text-indigo-700">{vi.myWork.tapToWork}</span>
                              )}
                            </span>
                          </span>
                          <Badge status={task.priority} size="sm" />
                        </button>
                      </li>
                    );
                  })}
                </ul>
              )}
              <div className="mt-3 flex flex-wrap items-center justify-between gap-2 border-t border-slate-100 pt-3">
                <span className="text-xs text-slate-600">{unassignedToday > 0 ? vi.myWork.unassigned(unassignedToday) : ''}</span>
                <button type="button" onClick={() => onNavigate(tasksView)} className="min-h-11 rounded-lg px-3 text-sm font-semibold text-indigo-700 hover:bg-indigo-50 cursor-pointer">
                  {vi.myWork.viewAll}
                </button>
              </div>
            </section>
          )}
          {canSeeSpaces && (
            <section aria-labelledby="rooms-title" className="rounded-xl border border-slate-200 bg-white p-4 shadow-2xs">
              <h2 id="rooms-title" className="flex items-center gap-2 text-base font-semibold text-slate-900">
                <Sparkles className="h-4 w-4 text-amber-700" aria-hidden="true" />
                {vi.myWork.roomsTitle} ({dirtySpaces.length})
              </h2>
              {dirtySpaces.length === 0 ? (
                <div className="mt-3">
                  <EmptyState compact title={vi.myWork.roomsEmpty} />
                </div>
              ) : (
                <ul className="mt-3 space-y-2">
                  {dirtySpaces.slice(0, 12).map((space) => {
                    const pendingTurnover = getPendingBookingTurnoverForSpace(space.id, bookings, tasks, closedTasksSince);
                    const turnoverTask = pendingTurnover?.task;
                    const mayClean = canSetSpaceHousekeepingStatus(currentUser, space.locationId);
                    const canOpenTurnover =
                      Boolean(turnoverTask && canWorkOnTask(currentUser, turnoverTask)) &&
                      canInlineTaskWork;
                    const canMarkCleanDirectly = !pendingTurnover && mayClean && Boolean(updateSpaceStatuses);

                    return (
                      <li
                        key={space.id}
                        className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-amber-200 bg-amber-50 px-3 py-2 text-sm text-amber-900"
                      >
                        <span className="inline-flex min-w-0 flex-1 items-center gap-1.5 font-medium">
                          <AlertTriangle className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                          <span className="min-w-0 break-words">{space.name}</span>
                          {pendingTurnover && (
                            <span className="shrink-0 rounded bg-white px-1.5 py-0.5 text-xs font-semibold text-amber-900 border border-amber-200">
                              {vi.spaces.awaitingTurnover}
                            </span>
                          )}
                        </span>
                        {canOpenTurnover && turnoverTask && (
                          <button
                            type="button"
                            onClick={() => openTaskWorkModal(turnoverTask.id)}
                            className="min-h-11 shrink-0 rounded-lg border border-indigo-200 bg-white px-2.5 py-1.5 text-xs font-semibold text-indigo-700 hover:bg-indigo-50 cursor-pointer"
                          >
                            {vi.myWork.openTurnoverTask}
                          </button>
                        )}
                        {canMarkCleanDirectly && (
                          <button
                            type="button"
                            disabled={mutationPending}
                            onClick={() => handleMarkCleanQuick(space.id, space.name)}
                            className="inline-flex min-h-11 shrink-0 items-center gap-1 rounded-lg bg-emerald-700 px-2.5 py-1.5 text-xs font-semibold text-white hover:bg-emerald-800 disabled:opacity-50 cursor-pointer"
                          >
                            <CheckCircle2 className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                            {vi.myWork.markCleanQuick}
                          </button>
                        )}
                      </li>
                    );
                  })}
                </ul>
              )}
              <button type="button" onClick={() => onNavigate(spacesView)} className="mt-3 min-h-11 rounded-lg px-3 text-sm font-semibold text-indigo-700 hover:bg-indigo-50 cursor-pointer">
                {vi.myWork.viewRooms}
              </button>
            </section>
          )}
        </div>
      )}

      {isMaintenanceWorker && (
        <section aria-labelledby="my-issues-title" className="rounded-xl border border-slate-200 bg-white p-4 shadow-2xs">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h2 id="my-issues-title" className="flex items-center gap-2 text-base font-semibold text-slate-900">
              <Wrench className="h-4 w-4 text-indigo-600" aria-hidden="true" />
              {vi.myWork.myIssuesTitle} ({myAssignedIssues.length})
            </h2>
            <button
              type="button"
              onClick={() => onNavigate(maintenanceView)}
              className="min-h-11 rounded-lg px-3 text-sm font-semibold text-indigo-700 hover:bg-indigo-50 cursor-pointer"
            >
              {vi.myWork.viewAllIssues}
            </button>
          </div>
          {myAssignedIssues.length === 0 ? (
            <div className="mt-3">
              <EmptyState compact title={vi.myWork.myIssuesEmpty} />
            </div>
          ) : (
            <ul className="mt-3 space-y-2.5">
              {myAssignedIssues.slice(0, 8).map((issue) => {
                const space = spaces.find((candidate) => candidate.id === issue.spaceId);
                return (
                  <li
                    key={issue.id}
                    className="flex flex-col gap-3 rounded-lg border border-slate-200 bg-slate-50/70 p-3 sm:flex-row sm:items-center sm:justify-between"
                  >
                    <div className="min-w-0 flex-1 space-y-1">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="min-w-0 break-words text-sm font-semibold text-slate-900">
                          {maintenanceIssueTitle(issue, spaces, assets)}{' '}
                          <span className="font-mono text-xs font-normal text-slate-600">#{shortCode(issue.id)}</span>
                        </span>
                        <Badge status={issue.severity} size="sm" />
                        <Badge status={issue.status} size="sm" />
                      </div>
                      <p className="break-words text-xs text-slate-700">{issue.description}</p>
                      <p className="text-xs text-slate-600">
                        {space ? `${space.name} • ` : ''}
                        {formatOperationalDate(issue.reportedAt, timeZoneFor(issue.locationId))}
                      </p>
                    </div>
                    {updateIssueStatus && (
                      <div className="flex shrink-0 flex-wrap gap-2">
                        {canStartMaintenance(currentUser, issue) && (
                          <button
                            type="button"
                            disabled={mutationPending}
                            onClick={() => handleStartIssue(issue)}
                            className="min-h-11 rounded-lg bg-indigo-600 px-3 py-2 text-xs font-semibold text-white hover:bg-indigo-700 disabled:opacity-50 cursor-pointer"
                          >
                            {vi.screens.maintenance.batDauXuLy}
                          </button>
                        )}
                        {canResolveMaintenance(currentUser, issue) && (
                          <button
                            type="button"
                            disabled={mutationPending}
                            onClick={() => {
                              clearError();
                              setResolutionText('');
                              setSelectedIssueForResolve(issue);
                            }}
                            className="min-h-11 rounded-lg bg-emerald-700 px-3 py-2 text-xs font-semibold text-white hover:bg-emerald-800 disabled:opacity-50 cursor-pointer"
                          >
                            {vi.screens.maintenance.danhDauDaGiaiQuyet}
                          </button>
                        )}
                      </div>
                    )}
                  </li>
                );
              })}
            </ul>
          )}
        </section>
      )}

      {destinations.length > 0 && (
        <h2 className="text-sm font-semibold uppercase tracking-wide text-slate-600">{vi.myWork.shortcuts}</h2>
      )}
      {destinations.length > 0 ? (
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3 2xl:grid-cols-4">
          {destinations.map((destination) => {
            const Icon = destination.icon;
            return (
              <button
                key={destination.id}
                type="button"
                onClick={() => onNavigate(destination.id)}
                className="group flex min-h-28 min-w-0 items-start gap-3 rounded-xl border border-slate-200 bg-white p-4 text-left shadow-2xs transition-colors hover:border-indigo-200 hover:bg-indigo-50/30 cursor-pointer"
              >
                <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-slate-100 text-slate-600 group-hover:bg-indigo-100 group-hover:text-indigo-700">
                  <Icon aria-hidden="true" className="h-4 w-4" />
                </span>
                <span className="min-w-0 flex-1">
                  <span className="flex min-w-0 items-center justify-between gap-2">
                    <span className="break-words text-sm font-bold text-slate-900">{destination.label}</span>
                    <ArrowRight aria-hidden="true" className="h-4 w-4 shrink-0 text-slate-600 group-hover:text-indigo-600" />
                  </span>
                  <span className="mt-1 block break-words text-xs leading-relaxed text-slate-600">
                    {destination.description}
                  </span>
                </span>
              </button>
            );
          })}
        </div>
      ) : (
        <EmptyState compact title={vi.myWork.noShortcuts} />
      )}

      {selectedTask && (
        <Modal
          isOpen={true}
          onClose={() => {
            clearError();
            setSelectedTaskId(null);
          }}
          title={selectedTask.title}
          subtitle={selectedTask.description}
          error={mutationError}
        >
          <div className="space-y-4">
            {selectedTask.checklist && selectedTask.checklist.length > 0 && (() => {
              const canCheck = canWorkOnTask(currentUser, selectedTask) && canWorkTaskChecklist(selectedTask, bookings);
              return (
                <div className="space-y-2">
                  <div className="text-xs font-semibold text-slate-700">{vi.myWork.checklistTitle}</div>
                  {selectedTask.checklist.map((item) => (
                    <label
                      key={item.id}
                      htmlFor={`op-today-chk-${item.id}`}
                      className="flex min-h-11 w-full min-w-0 cursor-pointer items-center gap-3 rounded-lg border border-slate-200 px-3 py-2 text-sm text-slate-800 hover:bg-slate-50"
                    >
                      <input
                        id={`op-today-chk-${item.id}`}
                        type="checkbox"
                        checked={item.completed}
                        disabled={mutationPending || !canCheck || !toggleChecklistItem}
                        onChange={() => {
                          if (!toggleChecklistItem) return;
                          void runMutation(() => toggleChecklistItem(selectedTask.id, item.id));
                        }}
                        className="h-6 w-6 shrink-0 rounded text-indigo-600 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-indigo-500"
                      />
                      <span className={`min-w-0 break-words ${item.completed ? 'line-through text-slate-500' : ''}`}>
                        {item.text}
                      </span>
                    </label>
                  ))}
                </div>
              );
            })()}

            {taskCompletionBlocker(selectedTask, bookings) && (
              <p className="rounded-lg border border-amber-200 bg-amber-50 px-3 py-2 text-sm text-amber-900">
                {taskCompletionBlocker(selectedTask, bookings)}
              </p>
            )}

            <div>
              <label htmlFor="op-today-task-note" className="mb-1 block text-xs font-semibold text-slate-700">
                {vi.tasks.completionNote}
              </label>
              <textarea
                id="op-today-task-note"
                rows={3}
                value={taskCompletionNote}
                onChange={(event) => setTaskCompletionNote(event.target.value)}
                placeholder={vi.myWork.completionNotePlaceholder}
                className="min-h-24 w-full rounded-lg border border-slate-200 px-3 py-2 text-base focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-indigo-500 sm:text-xs"
              />
            </div>

            <div className="flex flex-col-reverse gap-2 pt-2 min-[430px]:flex-row min-[430px]:items-center min-[430px]:justify-between">
              <button
                type="button"
                disabled={mutationPending}
                onClick={() => {
                  clearError();
                  setSelectedTaskId(null);
                  onNavigate(tasksView);
                }}
                className="min-h-11 w-full rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 text-xs font-semibold text-indigo-700 hover:bg-indigo-50 disabled:opacity-50 min-[430px]:w-auto cursor-pointer"
              >
                {vi.myWork.openTaskList}
              </button>
              <div className="flex flex-col-reverse gap-2 min-[430px]:flex-row">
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
                  disabled={
                    mutationPending ||
                    !completeTask ||
                    !canCompleteTask(selectedTask, bookings) ||
                    !canWorkOnTask(currentUser, selectedTask)
                  }
                  onClick={handleCompleteSelectedTask}
                  className="min-h-11 w-full rounded-lg bg-indigo-600 px-4 py-2 text-xs font-semibold text-white shadow-2xs hover:bg-indigo-700 disabled:opacity-50 min-[430px]:w-auto cursor-pointer"
                >
                  {mutationPending ? vi.common.saving : vi.tasks.finalize}
                </button>
              </div>
            </div>
          </div>
        </Modal>
      )}

      {isReportOpen && (
        <Modal
          isOpen={true}
          onClose={() => {
            clearError();
            setIsReportOpen(false);
          }}
          title={vi.myWork.reportIssueQuick}
          subtitle={vi.myWork.quickReportSubtitle}
          error={mutationError}
        >
          <form onSubmit={handleQuickReportSubmit} className="space-y-4">
            {reportableLocations.length > 1 && (
              <div>
                <label htmlFor="op-today-report-location" className="mb-1 block text-xs font-semibold text-slate-700">
                  {vi.myWork.selectLocationLabel}
                </label>
                <SearchableSelect
                  id="op-today-report-location"
                  value={reportForm.locationId}
                  onChange={(locationId) =>
                    setReportForm((prev) => ({ ...prev, locationId, spaceId: '' }))
                  }
                  options={reportableLocations.map((location) => ({
                    value: location.id,
                    label: location.name,
                    keywords: location.code,
                  }))}
                  className="min-h-11 w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-base focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-indigo-500 sm:text-xs"
                />
              </div>
            )}

            <div>
              <label htmlFor="op-today-report-space" className="mb-1 block text-xs font-semibold text-slate-700">
                {vi.myWork.selectSpaceOptional}
              </label>
              <SearchableSelect
                id="op-today-report-space"
                value={reportForm.spaceId}
                onChange={(spaceId) => setReportForm((prev) => ({ ...prev, spaceId }))}
                options={[
                  { value: '', label: vi.myWork.noSpaceSelected },
                  ...reportableSpaces.map((space) => ({
                    value: space.id,
                    label: space.name,
                    keywords: space.code,
                  })),
                ]}
                className="min-h-11 w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-base focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-indigo-500 sm:text-xs"
              />
            </div>

            <div>
              <label htmlFor="op-today-report-severity" className="mb-1 block text-xs font-semibold text-slate-700">
                {vi.myWork.severityLabel}
              </label>
              <SearchableSelect
                id="op-today-report-severity"
                value={reportForm.severity}
                onChange={(severity) => setReportForm((prev) => ({ ...prev, severity: severity as IssueSeverity }))}
                options={ISSUE_SEVERITIES.map((sev) => ({
                  value: sev,
                  label: getLocalizedStatus(sev),
                }))}
                className="min-h-11 w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-base focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-indigo-500 sm:text-xs"
              />
            </div>

            <div>
              <label htmlFor="op-today-report-description" className="mb-1 block text-xs font-semibold text-slate-700">
                {vi.myWork.descriptionLabel}
              </label>
              <textarea
                id="op-today-report-description"
                rows={3}
                required
                value={reportForm.description}
                onChange={(event) => setReportForm((prev) => ({ ...prev, description: event.target.value }))}
                placeholder={vi.myWork.descriptionPlaceholder}
                className="min-h-24 w-full rounded-lg border border-slate-200 px-3 py-2 text-base focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-indigo-500 sm:text-xs"
              />
            </div>

            <div className="flex flex-col-reverse gap-2 pt-2 min-[430px]:flex-row min-[430px]:justify-end">
              <button
                type="button"
                disabled={mutationPending}
                onClick={() => {
                  clearError();
                  setIsReportOpen(false);
                }}
                className="min-h-11 w-full rounded-lg border border-slate-300 px-4 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50 disabled:opacity-50 min-[430px]:w-auto"
              >
                {vi.common.cancel}
              </button>
              <button
                type="submit"
                disabled={mutationPending || !reportForm.description.trim()}
                className="min-h-11 w-full rounded-lg bg-indigo-600 px-4 py-2 text-xs font-semibold text-white shadow-2xs hover:bg-indigo-700 disabled:opacity-50 min-[430px]:w-auto cursor-pointer"
              >
                {mutationPending ? vi.common.saving : vi.myWork.reportSubmit}
              </button>
            </div>
          </form>
        </Modal>
      )}

      {selectedIssueForResolve && (
        <Modal
          isOpen={true}
          onClose={() => {
            clearError();
            setSelectedIssueForResolve(null);
          }}
          title={vi.screens.maintenance.giaiQuyetSuCo(
            maintenanceIssueTitle(selectedIssueForResolve, spaces, assets),
            shortCode(selectedIssueForResolve.id),
          )}
          error={mutationError}
        >
          <div className="space-y-4">
            <div>
              <label htmlFor="op-today-resolve-note" className="mb-1 block text-xs font-semibold text-slate-700">
                {vi.screens.maintenance.tomTatGiaiPhap}
              </label>
              <textarea
                id="op-today-resolve-note"
                rows={3}
                required
                value={resolutionText}
                onChange={(event) => setResolutionText(event.target.value)}
                placeholder={vi.screens.maintenance.viDuThayTheGioang}
                className="min-h-24 w-full rounded-lg border border-slate-200 px-3 py-2 text-base focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-indigo-500 sm:text-xs"
              />
            </div>
            <div className="flex flex-col-reverse gap-2 pt-2 min-[430px]:flex-row min-[430px]:justify-end">
              <button
                type="button"
                disabled={mutationPending}
                onClick={() => {
                  clearError();
                  setSelectedIssueForResolve(null);
                }}
                className="min-h-11 w-full rounded-lg border border-slate-300 px-4 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50 disabled:opacity-50 min-[430px]:w-auto"
              >
                {vi.common.cancel}
              </button>
              <button
                type="button"
                disabled={mutationPending || !resolutionText.trim()}
                onClick={handleResolveIssueSubmit}
                className="min-h-11 w-full rounded-lg bg-emerald-700 px-4 py-2 text-xs font-semibold text-white shadow-2xs hover:bg-emerald-800 disabled:opacity-50 min-[430px]:w-auto cursor-pointer"
              >
                {mutationPending ? vi.common.saving : vi.screens.maintenance.xacNhanGiaiQuyet}
              </button>
            </div>
          </div>
        </Modal>
      )}
    </div>
  );
};