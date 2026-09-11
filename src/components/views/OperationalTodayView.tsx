import React from 'react';
import { ArrowRight, Box, CalendarDays, CheckSquare, Layers, Package, Users, Wrench } from 'lucide-react';
import { useApp } from '../../context/AppContext';
import { canAccessAppView, type AppViewId } from '../../services/permissionService';
import { isOpenMaintenanceIssue } from '../../services/operationalPresentation';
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
    maintenanceIssues,
    spaces,
    inventoryItems,
    people,
  } = useApp();

  const scopedTasks = currentLocationId ? tasks.filter((task) => task.locationId === currentLocationId) : tasks;
  const scopedIssues = currentLocationId
    ? maintenanceIssues.filter((issue) => issue.locationId === currentLocationId)
    : maintenanceIssues;
  const scopedSpaces = currentLocationId ? spaces.filter((space) => space.locationId === currentLocationId) : spaces;
  const openTasks = scopedTasks.filter((task) => task.status !== 'completed' && task.status !== 'cancelled');
  const openIssues = scopedIssues.filter(isOpenMaintenanceIssue);
  const dirtySpaces = scopedSpaces.filter((space) => space.housekeepingStatus === 'dirty');

  const destinationCandidates: Destination[] = currentLocationId
    ? [
        { id: 'loc_spaces', label: vi.nav.spaces, description: `${dirtySpaces.length} không gian cần vệ sinh`, icon: Layers },
        { id: 'loc_tasks', label: vi.nav.tasks, description: `${openTasks.length} nhiệm vụ đang mở`, icon: CheckSquare },
        { id: 'loc_maintenance', label: vi.nav.maintenance, description: `${openIssues.length} sự cố đang mở`, icon: Wrench },
        { id: 'loc_assets', label: vi.nav.assets, description: 'Tài sản trong phạm vi cơ sở', icon: Box },
        { id: 'loc_inventory', label: vi.nav.inventory, description: `${inventoryItems.length} mặt hàng được phép xem`, icon: Package },
        { id: 'loc_people', label: vi.nav.people, description: `${people.length} người trong danh bạ được phép xem`, icon: Users },
      ]
    : [
        { id: 'calendar', label: vi.nav.calendar, description: 'Lịch vận hành đã được tối thiểu hóa theo vai trò', icon: CalendarDays },
        { id: 'tasks', label: vi.nav.tasks, description: `${openTasks.length} nhiệm vụ đang mở`, icon: CheckSquare },
        { id: 'maintenance', label: vi.nav.maintenance, description: `${openIssues.length} sự cố đang mở`, icon: Wrench },
        { id: 'assets', label: vi.nav.assets, description: 'Tài sản trong phạm vi được phân công', icon: Box },
        { id: 'inventory', label: vi.nav.inventory, description: `${inventoryItems.length} mặt hàng được phép xem`, icon: Package },
        { id: 'people', label: vi.nav.people, description: `${people.length} người trong danh bạ được phép xem`, icon: Users },
      ];

  const destinations = destinationCandidates.filter((destination) =>
    canAccessAppView(currentUser, destination.id, currentLocationId ?? undefined)
  );

  return (
    <div className="space-y-6 animate-in fade-in duration-200">
      <div className="rounded-xl border border-slate-200 bg-white p-4 shadow-2xs sm:p-6">
        <div className="min-w-0">
          <h1 className="text-2xl font-bold tracking-tight text-slate-900">
            {currentLocationId && activeLocation ? activeLocation.name : vi.today.title}
          </h1>
          <p className="mt-1 break-words text-xs text-slate-500">
            {currentLocationId && activeLocation
              ? `Không gian vận hành được phép cho ${activeLocation.name}`
              : 'Tổng quan các workflow được phép theo vai trò và phạm vi cơ sở hiện tại'}
          </p>
          {currentLocationId && activeLocation?.address && (
            <p className="mt-2 break-words text-xs text-slate-400">{activeLocation.address}</p>
          )}
        </div>
      </div>

      {destinations.length > 0 ? (
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {destinations.map((destination) => {
            const Icon = destination.icon;
            return (
              <button
                key={destination.id}
                type="button"
                onClick={() => onNavigate(destination.id)}
                className="group flex min-h-28 min-w-0 items-start gap-3 rounded-xl border border-slate-200 bg-white p-4 text-left shadow-2xs transition-colors hover:border-indigo-200 hover:bg-indigo-50/30"
              >
                <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-slate-100 text-slate-600 group-hover:bg-indigo-100 group-hover:text-indigo-700">
                  <Icon className="h-4 w-4" />
                </span>
                <span className="min-w-0 flex-1">
                  <span className="flex min-w-0 items-center justify-between gap-2">
                    <span className="break-words text-sm font-bold text-slate-900">{destination.label}</span>
                    <ArrowRight className="h-4 w-4 shrink-0 text-slate-300 group-hover:text-indigo-500" />
                  </span>
                  <span className="mt-1 block break-words text-xs leading-relaxed text-slate-500">
                    {destination.description}
                  </span>
                </span>
              </button>
            );
          })}
        </div>
      ) : (
        <div className="rounded-xl border border-dashed border-slate-300 bg-white p-8 text-center text-sm text-slate-500">
          Không có workflow vận hành bổ sung trong phạm vi quyền hiện tại.
        </div>
      )}
    </div>
  );
};