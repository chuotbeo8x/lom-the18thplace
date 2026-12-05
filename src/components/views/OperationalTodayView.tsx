import React from 'react';
import { AlertTriangle, ArrowRight, Box, CalendarDays, CheckSquare, Clock, Landmark, Layers, Package, Sparkles, Users, Wrench } from 'lucide-react';
import { useApp } from '../../context/AppContext';
import { canAccessAppView, type AppViewId } from '../../services/permissionService';
import { getActiveInventoryItems } from '../../services/inventoryAggregatePresentation';
import {
  formatOperationalTime,
  isOpenMaintenanceIssue,
  isTaskDueByOperationalDay,
  isTaskOverdue,
} from '../../services/operationalPresentation';
import {
  effectiveHousekeepingStatus,
  getPendingBookingTurnoverForSpace,
} from '../../services/bookingTurnoverPresentation';
import { Badge } from '../common/Badge';
import { EmptyState } from '../common/EmptyState';
import { vi } from '../../locales/vi';

type Destination = {
  id: AppViewId;
  label: string;
  description: string;
  icon: React.ComponentType<{ className?: string }>;
};

export const OperationalTodayView: React.FC<{ onNavigate: (tab: string) => void }> = ({ onNavigate }) => {
  const {
    currentUser,
    currentLocationId,
    activeLocation,
    tasks,
    bookings,
    maintenanceIssues,
    spaces,
    inventoryItems,
    people,
    locations,
    closedTasksSince,
  } = useApp();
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
  const canSeeTasks = canAccessAppView(currentUser, tasksView, scopeArg);
  const canSeeSpaces = canAccessAppView(currentUser, spacesView, scopeArg);
  const dueToday = openTasks.filter((task) => isTaskDueByOperationalDay(task, now, timeZoneFor(task.locationId)));
  const myTasks = dueToday
    .filter((task) => task.assignedTo === currentUser.id)
    .sort((a, b) => a.dueAt.localeCompare(b.dueAt));
  const unassignedToday = dueToday.filter((task) => !task.assignedTo).length;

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
      <div className="rounded-xl border border-slate-200 bg-white p-4 shadow-2xs sm:p-6">
        <div className="min-w-0">
          <h1 className="text-2xl font-bold tracking-tight text-slate-900">
            {currentLocationId && activeLocation ? activeLocation.name : vi.today.title}
          </h1>
          <p className="mt-1 break-words text-xs text-slate-600">
            {currentLocationId && activeLocation
              ? vi.myWork.locationSubtitle(activeLocation.name)
              : vi.myWork.subtitle}
          </p>
          {currentLocationId && activeLocation?.address && (
            <p className="mt-2 break-words text-xs text-slate-600">{activeLocation.address}</p>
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
                          onClick={() => onNavigate(tasksView)}
                          className="flex min-h-14 w-full min-w-0 items-start gap-3 py-2.5 text-left hover:bg-slate-50"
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
                <button type="button" onClick={() => onNavigate(tasksView)} className="min-h-10 rounded-lg px-3 text-sm font-semibold text-indigo-700 hover:bg-indigo-50">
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
                <ul className="mt-3 flex flex-wrap gap-2">
                  {dirtySpaces.slice(0, 12).map((space) => (
                    <li key={space.id} className="inline-flex items-center gap-1 rounded-lg bg-amber-50 px-2.5 py-1.5 text-sm font-medium text-amber-900">
                      <AlertTriangle className="h-3.5 w-3.5" aria-hidden="true" />
                      {space.name}
                    </li>
                  ))}
                </ul>
              )}
              <button type="button" onClick={() => onNavigate(spacesView)} className="mt-3 min-h-10 rounded-lg px-3 text-sm font-semibold text-indigo-700 hover:bg-indigo-50">
                {vi.myWork.viewRooms}
              </button>
            </section>
          )}
        </div>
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
    </div>
  );
};