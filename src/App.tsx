import React, { useState } from 'react';
import { useApp } from './context/AppContext';
import { SupabaseAppProvider } from './context/SupabaseAppProvider';
import { AppShell } from './components/layout/AppShell';
import { TodayView } from './components/views/TodayView';
import { LocationsView } from './components/views/LocationsView';
import { SpacesView } from './components/views/SpacesView';
import { BookingsView } from './components/views/BookingsView';
import { CalendarView } from './components/views/CalendarView';
import { TasksView } from './components/views/TasksView';
import { MaintenanceView } from './components/views/MaintenanceView';
import { AssetsView } from './components/views/AssetsView';
import { InventoryView } from './components/views/InventoryView';
import { PeopleView } from './components/views/PeopleView';
import { ActivityView } from './components/views/ActivityView';
import { LocationOverview } from './components/views/LocationOverview';
import { getLocationPresentationScope } from './services/locationPresentationScope';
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

function MainRouter() {
  const [currentTab, setCurrentTab] = useState<string>('today');
  const { setCurrentLocationId, currentLocationId, currentUser, locations } = useApp();

  // `locations` is already the backend/RLS-authorized snapshot. Keep the provider
  // mounted so membership/location additions can revalidate, but never render an
  // operational empty-state as if a restricted user still had a valid workspace.
  if (getLocationPresentationScope(currentUser, locations) === 'none') {
    return <NoLocationAccess />;
  }

  const handleOpenWorkspace = (locId: string) => {
    setCurrentLocationId(locId);
    setCurrentTab('loc_overview');
  };

  const renderContent = () => {
    switch (currentTab) {
      case 'today':
        return <TodayView onNavigate={(tab) => setCurrentTab(tab)} />;
      case 'locations':
        return <LocationsView onOpenWorkspace={handleOpenWorkspace} />;
      case 'spaces':
      case 'loc_spaces':
        return <SpacesView />;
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
        return <InventoryView />;
      case 'people':
      case 'loc_people':
        return <PeopleView />;
      case 'activity':
      case 'loc_activity':
        return <ActivityView />;
      case 'loc_overview':
        return <LocationOverview onNavigate={(tab) => setCurrentTab(tab)} />;
      default:
        return <TodayView onNavigate={(tab) => setCurrentTab(tab)} />;
    }
  };

  return (
    <AppShell currentTab={currentTab} onSelectTab={(tab) => setCurrentTab(tab)}>
      <React.Fragment key={currentLocationId ?? 'all'}>{renderContent()}</React.Fragment>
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
