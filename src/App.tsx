import React, { useState } from 'react';
import { useApp } from './context/AppContext';
import { SupabaseAppProvider } from './context/SupabaseAppProvider';
import { AppShell } from './components/layout/AppShell';
import { ErrorBoundary } from './components/common/ErrorBoundary';
import { TodayView } from './components/views/TodayView';
import { OperationalTodayView } from './components/views/OperationalTodayView';
import { LocationsView } from './components/views/LocationsView';
import { SpacesView } from './components/views/SpacesView';
import { OperationalSpacesView } from './components/views/OperationalSpacesView';
import { BookingsView } from './components/views/BookingsView';
import { CalendarView } from './components/views/CalendarView';
import { TasksView } from './components/views/TasksView';
import { MaintenanceView } from './components/views/MaintenanceView';
import { AssetsView } from './components/views/AssetsView';
import { InventoryView } from './components/views/InventoryView';
import { OperationalInventoryView } from './components/views/OperationalInventoryView';
import { PeopleView } from './components/views/PeopleView';
import { PeopleDirectoryView } from './components/views/PeopleDirectoryView';
import { ActivityView } from './components/views/ActivityView';
import { LocationOverview } from './components/views/LocationOverview';
import { getLocationPresentationScope } from './services/locationPresentationScope';
import {
  AppViewId,
  canAccessAppView,
  canManageInventoryCatalog,
  canManagePeopleAccess,
  canManageSpaceDefinition,
  canManageStockLocationsAtLocation,
  resolveAuthorizedAppView,
} from './services/permissionService';
import { signOutSupabase } from './services/supabaseAuthService';
import { useMutation } from './hooks/useMutation';

function NoLocationAccess() {
  const { runMutation, mutationPending, mutationError } = useMutation();

  return (
    <div className="min-h-screen grid place-items-center bg-slate-50 p-6 text-center">
      <div className="max-w-md rounded-2xl border border-slate-200 bg-white p-6 shadow-sm">
        <h1 className="text-lg font-bold text-slate-900">Tài khoản chưa được phân quyền cơ sở</h1>
        <p className="mt-2 text-sm text-slate-500">
          Phiên đăng nhập vẫn hợp lệ nhưng hiện không có cơ sở nào được cấp quyền cho tài khoản này.
        </p>
        {mutationError && <p role="alert" className="mt-3 text-xs text-red-600">{mutationError}</p>}
        <button
          type="button"
          disabled={mutationPending}
          onClick={() => void runMutation(signOutSupabase)}
          className="mt-5 rounded-lg border border-slate-300 px-4 py-2 text-sm font-semibold text-slate-700 disabled:opacity-50"
        >
          Đăng xuất
        </button>
      </div>
    </div>
  );
}

export function MainRouter() {
  const [currentTab, setCurrentTab] = useState<AppViewId>('today');
  const { setCurrentLocationId, currentLocationId, currentUser, organization, locations } = useApp();

  const locationPresentationScope = getLocationPresentationScope(currentUser, locations);

  // `locations` is the backend/RLS-authorized snapshot. Fail closed synchronously
  // if a stale selected Location survives for one render while authorization is
  // revalidating, so old Location tabs/content never flash before provider state
  // finishes converging.
  const authorizedLocationId = currentLocationId && locations.some((location) => location.id === currentLocationId)
    ? currentLocationId
    : null;
  const effectiveTab = resolveAuthorizedAppView(currentUser, currentTab, authorizedLocationId);
  const canAdministerSpaces = locations.some((location) => canManageSpaceDefinition(currentUser, location.id));
  const canAdministerInventory = canManageInventoryCatalog(currentUser) || locations.some(
    (location) => canManageStockLocationsAtLocation(currentUser, location.id)
  );
  const hasBookingWorkspace = canAccessAppView(currentUser, 'bookings');

  // A Realtime bootstrap can change authority while the same view stays mounted.
  // Discard entity/editor state from the previous authority, including in the
  // global workspace. Stable sets preserve unsaved work on ordinary refreshes.
  const authorizationScopeKey = JSON.stringify([
    organization.id,
    currentUser.id,
    currentUser.status,
    [...currentUser.roles].sort(),
    [...(currentUser.assignedLocationIds ?? [])].sort(),
    locations.map((location) => location.id).sort(),
    authorizedLocationId,
  ]);

  React.useEffect(() => {
    if (currentLocationId && !authorizedLocationId) {
      setCurrentLocationId(null);
    }
    if (currentTab !== effectiveTab) {
      setCurrentTab(effectiveTab);
    }
  }, [authorizedLocationId, currentLocationId, currentTab, effectiveTab, setCurrentLocationId]);

  // Keep the provider mounted so membership/location additions can revalidate,
  // but never render an operational empty-state as if a restricted user still had
  // a valid workspace. Hooks stay unconditional so assignment revocation is safe.
  if (locationPresentationScope === 'none') {
    return <NoLocationAccess />;
  }

  const selectAuthorizedTab = (requested: string) => {
    setCurrentTab(resolveAuthorizedAppView(currentUser, requested, authorizedLocationId));
  };

  const handleOpenWorkspace = (locId: string) => {
    if (!locations.some((location) => location.id === locId)) return;
    setCurrentLocationId(locId);
    setCurrentTab('loc_overview');
  };

  const renderContent = () => {
    switch (effectiveTab) {
      case 'today':
        return hasBookingWorkspace
          ? <TodayView onNavigate={selectAuthorizedTab} />
          : <OperationalTodayView onNavigate={selectAuthorizedTab} />;
      case 'locations':
        return <LocationsView onOpenWorkspace={handleOpenWorkspace} />;
      case 'spaces':
      case 'loc_spaces':
        return canAdministerSpaces ? <SpacesView /> : <OperationalSpacesView />;
      case 'bookings':
      case 'loc_bookings':
        return <BookingsView />;
      case 'calendar':
        return <CalendarView />;
      case 'tasks':
      case 'loc_tasks':
        return <TasksView />;
      case 'maintenance':
      case 'loc_maintenance':
        return <MaintenanceView />;
      case 'assets':
      case 'loc_assets':
        return <AssetsView />;
      case 'inventory':
      case 'loc_inventory':
        return canAdministerInventory ? <InventoryView /> : <OperationalInventoryView />;
      case 'people':
      case 'loc_people':
        return canManagePeopleAccess(currentUser) ? <PeopleView /> : <PeopleDirectoryView />;
      case 'activity':
      case 'loc_activity':
        return <ActivityView />;
      case 'loc_overview':
        return hasBookingWorkspace
          ? <LocationOverview onNavigate={selectAuthorizedTab} />
          : <OperationalTodayView onNavigate={selectAuthorizedTab} />;
      default:
        return <OperationalTodayView onNavigate={selectAuthorizedTab} />;
    }
  };

  return (
    <AppShell currentTab={effectiveTab} onSelectTab={selectAuthorizedTab}>
      <ErrorBoundary scope="view" resetKey={`${effectiveTab}|${authorizationScopeKey}`}>
        <React.Fragment key={authorizationScopeKey}>{renderContent()}</React.Fragment>
      </ErrorBoundary>
    </AppShell>
  );
}

export default function App() {
  return (
    <SupabaseAppProvider>
      <MainRouter />
    </SupabaseAppProvider>
  );
}
