import React from 'react';
import { useApp } from '../../context/AppContext';
import { StatCard } from '../common/StatCard';
import { Badge } from '../common/Badge';
import { EmptyState } from '../common/EmptyState';
import { vi, getLocalizedStatus } from '../../locales/vi';
import {
  formatOperationalDate,
  isBookingArrivalForOperationalDay,
  isBookingDepartureForOperationalDay,
  isOpenMaintenanceIssue,
} from '../../services/operationalPresentation';
import {
  effectiveHousekeepingStatus,
  getPendingBookingTurnoverForSpace,
} from '../../services/bookingTurnoverPresentation';
import { sanitizeImageUrl } from '../../services/imageUrl';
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
  const { activeLocation, spaces, bookings, tasks, maintenanceIssues, people, closedTasksSince } = useApp();

  if (!activeLocation) return null;

  const locSpaces = spaces.filter((s) => s.locationId === activeLocation.id);
  const locBookings = bookings.filter((b) => b.locationId === activeLocation.id);
  const locTasks = tasks.filter((t) => t.locationId === activeLocation.id);
  const locIssues = maintenanceIssues.filter((i) => i.locationId === activeLocation.id);
  const locManagers = people.filter((p) => activeLocation.managerIds.includes(p.id));
  const now = new Date();

  const arrivals = locBookings.filter((booking) =>
    isBookingArrivalForOperationalDay(booking, now, activeLocation.timezone)
  );
  const departures = locBookings.filter((booking) =>
    isBookingDepartureForOperationalDay(booking, now, activeLocation.timezone)
  );

  const effectiveSpaceHousekeeping = (space: (typeof locSpaces)[number]) =>
    effectiveHousekeepingStatus(
      space.housekeepingStatus,
      getPendingBookingTurnoverForSpace(space.id, bookings, tasks, closedTasksSince)
    );
  const dirtySpaces = locSpaces.filter((s) => effectiveSpaceHousekeeping(s).status === 'dirty');
  const openTasks = locTasks.filter((t) => t.status !== 'completed' && t.status !== 'cancelled');
  const activeIssues = locIssues.filter(isOpenMaintenanceIssue);

  return (
    <div className="space-y-6 pb-12">
      {/* Banner */}
      <div className="relative overflow-hidden rounded-2xl bg-slate-900 text-white shadow-md">
        {sanitizeImageUrl(activeLocation.coverImage) && (
          <img
            src={sanitizeImageUrl(activeLocation.coverImage)}
            alt={activeLocation.name}
            referrerPolicy="no-referrer"
            className="absolute inset-0 h-full w-full object-cover opacity-35"
          />
        )}
        <div className="absolute inset-0 bg-gradient-to-t from-slate-950 via-slate-900/60 to-transparent" />

        <div className="relative flex min-h-52 flex-col justify-end gap-4 p-4 sm:p-6 md:flex-row md:items-end md:justify-between">
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-2">
              <span className="max-w-full break-all rounded bg-indigo-500/80 px-2 py-0.5 font-mono text-xs font-bold uppercase">
                {activeLocation.code}
              </span>
              <Badge status={activeLocation.status} />
            </div>
            <h1 className="mt-1 break-words text-2xl font-extrabold leading-tight text-white">
              {activeLocation.name}
            </h1>
            <p className="mt-1 flex min-w-0 items-start gap-1.5 text-xs text-slate-200">
              <MapPin className="mt-px h-3.5 w-3.5 shrink-0 text-indigo-400" />
              <span className="min-w-0 break-words">{activeLocation.address}</span>
            </p>
          </div>

          <div className="flex min-w-0 flex-wrap items-center gap-2 rounded-xl border border-white/10 bg-black/40 px-3 py-2 text-xs backdrop-blur-xs md:max-w-[45%]">
            <Users className="h-4 w-4 shrink-0 text-indigo-400" />
            <span className="shrink-0">{vi.locations.managers}:</span>
            <span className="min-w-0 break-words font-semibold text-white">
              {locManagers.length > 0 ? locManagers.map((m) => m.name).join(', ') : vi.locations.noManager}
            </span>
          </div>
        </div>
      </div>

      {/* Metrics Row */}
      <div className="grid grid-cols-2 gap-4 min-[430px]:grid-cols-3 lg:grid-cols-5">
        <StatCard
          title={vi.locationOverview.spacesCount}
          value={locSpaces.length}
          subtitle={vi.locationOverview.usableArea}
          icon={Layers}
          color="indigo"
          onClick={() => onNavigate('loc_spaces')}
        />
        <StatCard
          title={vi.locationOverview.arrivalsToday}
          value={arrivals.length}
          subtitle={vi.locationOverview.pendingArrival}
          icon={LogIn}
          color="amber"
          onClick={() => onNavigate('loc_bookings')}
        />
        <StatCard
          title={vi.locationOverview.departuresToday}
          value={departures.length}
          subtitle={vi.locationOverview.inHouse}
          icon={LogOut}
          color="slate"
          onClick={() => onNavigate('loc_bookings')}
        />
        <StatCard
          title={vi.locationOverview.uncleanedSpaces}
          value={dirtySpaces.length}
          subtitle={vi.locationOverview.needCleaning}
          icon={AlertTriangle}
          color="rose"
          onClick={() => onNavigate('loc_spaces')}
        />
        <StatCard
          title={vi.locationOverview.activeIssues}
          value={activeIssues.length}
          subtitle={vi.locationOverview.inProgress}
          icon={Wrench}
          color="purple"
          onClick={() => onNavigate('loc_maintenance')}
        />
      </div>

      {/* Main Grid */}
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
        {/* Spaces Matrix */}
        <div className="space-y-4 rounded-xl border border-slate-200 bg-white p-4 shadow-2xs sm:p-5">
          <div className="flex flex-col gap-2 border-b border-slate-100 pb-3 min-[430px]:flex-row min-[430px]:items-center min-[430px]:justify-between">
            <h2 className="min-w-0 break-words text-base font-semibold text-slate-900">{vi.locationOverview.spacesTitle}{vi.screens.locationOverview.tai}{activeLocation.name}</h2>
            <button
              onClick={() => onNavigate('loc_spaces')}
              className="flex min-h-10 shrink-0 items-center gap-1 self-start text-xs font-semibold text-indigo-600 hover:text-indigo-800 min-[430px]:self-auto"
            >
              {vi.locationOverview.allSpaces} <ArrowRight className="h-3.5 w-3.5" />
            </button>
          </div>

          <div className="space-y-2">
            {locSpaces.length === 0 ? (
              <EmptyState compact title={vi.empty.noSpaces} />
            ) : locSpaces.map((sp) => (
              <div
                key={sp.id}
                className="flex min-w-0 flex-col gap-2 rounded-lg border border-slate-200 bg-slate-50/80 p-3 min-[430px]:flex-row min-[430px]:items-center min-[430px]:justify-between"
              >
                <div className="min-w-0">
                  <div className="break-words text-xs font-bold text-slate-900">{sp.name}</div>
                  <div className="break-words text-xs tabular-nums text-slate-600">{getLocalizedStatus(sp.type)} • {vi.spaces.capacity}: {sp.capacity}</div>
                </div>

                <div className="flex flex-wrap items-center gap-1 min-[430px]:shrink-0 min-[430px]:justify-end">
                  <Badge status={sp.operationalStatus} size="sm" />
                  <Badge status={sp.occupancyStatus} size="sm" />
                  {(() => {
                    const hk = effectiveSpaceHousekeeping(sp);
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
            ))}
          </div>
        </div>

        {/* Tasks & Maintenance */}
        <div className="space-y-4 rounded-xl border border-slate-200 bg-white p-4 shadow-2xs sm:p-5">
          <div className="flex flex-col gap-2 border-b border-slate-100 pb-3 min-[430px]:flex-row min-[430px]:items-center min-[430px]:justify-between">
            <h2 className="min-w-0 break-words text-base font-semibold text-slate-900">{vi.locationOverview.openTasksTitle} ({openTasks.length})</h2>
            <button
              onClick={() => onNavigate('loc_tasks')}
              className="flex min-h-10 shrink-0 items-center gap-1 self-start text-xs font-semibold text-indigo-600 hover:text-indigo-800 min-[430px]:self-auto"
            >
              {vi.locationOverview.taskBoard} <ArrowRight className="h-3.5 w-3.5" />
            </button>
          </div>

          <div className="space-y-2">
            {openTasks.length === 0 ? (
              <EmptyState compact title={vi.dashboard.noOpenTasks} />
            ) : openTasks.slice(0, 5).map((t) => (
              <div
                key={t.id}
                className="flex min-w-0 flex-col gap-2 rounded-lg border border-slate-200 bg-white p-3 min-[430px]:flex-row min-[430px]:items-center min-[430px]:justify-between"
              >
                <div className="min-w-0">
                  <div className="break-words text-xs font-semibold text-slate-900">{t.title}</div>
                  <div className="text-xs tabular-nums text-slate-600">{vi.tasks.dueAt}: {formatOperationalDate(t.dueAt, activeLocation.timezone)}</div>
                </div>
                <div className="self-start min-[430px]:shrink-0 min-[430px]:self-auto"><Badge status={t.priority} size="sm" /></div>
              </div>
            ))}
          </div>
        </div>
      </div>
    </div>
  );
};
