import React, { useState } from 'react';
import { AppProvider, useApp } from './context/AppContext';
import { RuntimeGate } from './components/auth/RuntimeGate';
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

function MainRouter() {
  const [currentTab, setCurrentTab] = useState<string>('today');
  const { setCurrentLocationId } = useApp();

  const handleOpenWorkspace = (locId: string) => {
    setCurrentLocationId(locId);
    setCurrentTab('loc_overview');
  };

  const renderContent = () => {
    switch (currentTab) {
      case 'today': return <TodayView onNavigate={(tab) => setCurrentTab(tab)} />;
      case 'locations': return <LocationsView onOpenWorkspace={handleOpenWorkspace} />;
      case 'spaces':
      case 'loc_spaces': return <SpacesView />;
      case 'bookings':
      case 'loc_bookings': return <BookingsView />;
      case 'calendar': return <CalendarView />;
      case 'tasks':
      case 'loc_tasks': return <TasksView />;
      case 'maintenance':
      case 'loc_maintenance': return <MaintenanceView />;
      case 'assets':
      case 'loc_assets': return <AssetsView />;
      case 'inventory':
      case 'loc_inventory': return <InventoryView />;
      case 'people':
      case 'loc_people': return <PeopleView />;
      case 'activity':
      case 'loc_activity': return <ActivityView />;
      case 'loc_overview': return <LocationOverview onNavigate={(tab) => setCurrentTab(tab)} />;
      default: return <TodayView onNavigate={(tab) => setCurrentTab(tab)} />;
    }
  };

  return <AppShell currentTab={currentTab} onSelectTab={(tab) => setCurrentTab(tab)}>{renderContent()}</AppShell>;
}

export default function App() {
  return (
    <RuntimeGate>
      {(identity) => (
        <AppProvider
          organizationId={identity.organizationId}
          personId={identity.personId}
          roles={identity.roles}
          capabilities={identity.capabilities}
          assignedLocationIds={identity.assignedLocationIds}
        >
          <MainRouter />
        </AppProvider>
      )}
    </RuntimeGate>
  );
}
