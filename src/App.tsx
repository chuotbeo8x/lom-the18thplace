import React, { useState } from 'react';
import { useApp } from './context/AppContext';
import { SupabaseAppProvider } from './context/SupabaseAppProvider';
import { AppShell } from './components/layout/AppShell';
import { ErrorBoundary } from './components/common/ErrorBoundary';
import { PageSkeleton } from './components/common/Skeleton';
import { vi } from './locales/vi';
import { TodayView } from './components/views/TodayView';
import { OperationalTodayView } from './components/views/OperationalTodayView';
import { getLocationPresentationScope } from './services/locationPresentationScope';
import { shouldUseReceptionShiftOverview } from './services/staffMobileMode';
import {
  AppViewId,
  canAccessAppView,
  canManageInventoryCatalog,
  canManagePeopleAccess,
  canManageSpaceDefinition,
  canManageStockLocationsAtLocation,
  isAppViewId,
  resolveAuthorizedAppView,
} from './services/permissionService';
import { signOutSupabase } from './services/supabaseAuthService';
import { useMutation } from './hooks/useMutation';
import { setReportingUser } from './services/errorReporting';

// Today is the landing screen and stays in the main bundle; every other screen is a
// separate chunk. Once a chunk has loaded the screen renders synchronously (no
// Suspense flash), and all chunks are preloaded when the browser is idle.
type LazyView = React.FC<any> & { preload: () => Promise<unknown> };

function lazyView<K extends string>(load: () => Promise<Record<K, React.ComponentType<any>>>, name: K): LazyView {
  let Loaded: React.ComponentType<any> | null = null;
  let pending: Promise<React.ComponentType<any>> | null = null;
  const preload = () => (pending ??= load().then(
    (module) => (Loaded = module[name]),
    (err) => {
      pending = null;
      throw err;
    },
  ));
  const Suspending = React.lazy(() => preload().then((component) => ({ default: component })));
  const View = ((props: any) => (Loaded ? <Loaded {...props} /> : <Suspending {...props} />)) as LazyView;
  View.displayName = name;
  View.preload = preload;
  return View;
}

const LocationsView = lazyView(() => import('./components/views/LocationsView'), 'LocationsView');
const SpacesView = lazyView(() => import('./components/views/SpacesView'), 'SpacesView');
const OperationalSpacesView = lazyView(() => import('./components/views/OperationalSpacesView'), 'OperationalSpacesView');
const BookingsView = lazyView(() => import('./components/views/BookingsView'), 'BookingsView');
const CalendarView = lazyView(() => import('./components/views/CalendarView'), 'CalendarView');
const TasksView = lazyView(() => import('./components/views/TasksView'), 'TasksView');
const MaintenanceView = lazyView(() => import('./components/views/MaintenanceView'), 'MaintenanceView');
const AssetsView = lazyView(() => import('./components/views/AssetsView'), 'AssetsView');
const InventoryView = lazyView(() => import('./components/views/InventoryView'), 'InventoryView');
const OperationalInventoryView = lazyView(() => import('./components/views/OperationalInventoryView'), 'OperationalInventoryView');
const PeopleView = lazyView(() => import('./components/views/PeopleView'), 'PeopleView');
const PeopleDirectoryView = lazyView(() => import('./components/views/PeopleDirectoryView'), 'PeopleDirectoryView');
const FinanceReportsView = lazyView(() => import('./components/views/FinanceReportsView'), 'FinanceReportsView');
const ActivityView = lazyView(() => import('./components/views/ActivityView'), 'ActivityView');
const LocationOverview = lazyView(() => import('./components/views/LocationOverview'), 'LocationOverview');

const LAZY_VIEWS = [LocationsView, SpacesView, OperationalSpacesView, BookingsView, CalendarView, TasksView, MaintenanceView, AssetsView, InventoryView, OperationalInventoryView, FinanceReportsView, PeopleView, PeopleDirectoryView, ActivityView, LocationOverview];

/** Load every screen chunk (used on idle in the browser and by tests). */
export function preloadViews(): Promise<unknown> {
  return Promise.all(LAZY_VIEWS.map((view) => view.preload()));
}

function ViewLoading() {
  return <PageSkeleton />;
}

function NoLocationAccess() {
  const { runMutation, mutationPending, mutationError } = useMutation();

  return (
    <div className="min-h-dvh grid place-items-center bg-slate-50 p-6 text-center">
      <div className="max-w-md rounded-2xl border border-slate-200 bg-white p-6 shadow-sm">
        <h1 className="text-lg font-bold text-slate-900">{vi.common.noLocationAccessTitle}</h1>
        <p className="mt-2 text-sm text-slate-600">
          {vi.common.noLocationAccessBody}
        </p>
        {mutationError && <p role="alert" className="mt-3 text-xs text-rose-700">{mutationError}</p>}
        <button
          type="button"
          disabled={mutationPending}
          onClick={() => void runMutation(signOutSupabase)}
          className="mt-5 min-h-11 rounded-lg border border-slate-300 px-4 py-2 text-sm font-semibold text-slate-700 hover:bg-slate-50 disabled:opacity-50"
        >
          {mutationPending ? vi.common.signingOut : vi.shell.logout}
        </button>
      </div>
    </div>
  );
}

const GLOBAL_TO_LOCATION_VIEW: Partial<Record<AppViewId, AppViewId>> = {
  today: 'loc_overview', locations: 'loc_overview', spaces: 'loc_spaces', bookings: 'loc_bookings', calendar: 'loc_calendar', tasks: 'loc_tasks',
  maintenance: 'loc_maintenance', assets: 'loc_assets', inventory: 'loc_inventory', finance: 'loc_finance', people: 'loc_people', activity: 'loc_activity',
};

function resolveInitialTab(explicitInitialTab?: AppViewId): AppViewId {
  if (explicitInitialTab) return explicitInitialTab;
  if (typeof window !== 'undefined' && typeof window.location?.search === 'string') {
    const requested = new URLSearchParams(window.location.search).get('tab');
    if (requested && isAppViewId(requested)) {
      return requested;
    }
  }
  return 'today';
}

export function MainRouter({ initialTab }: { initialTab?: AppViewId } = {}) {
  const [currentTab, setCurrentTab] = useState<AppViewId>(() => resolveInitialTab(initialTab));
  const { setCurrentLocationId, currentLocationId, currentUser, organization, locations } = useApp();

  const locationPresentationScope = getLocationPresentationScope(currentUser, locations);

  // Error reports carry the person's internal id and roles only (no name or e-mail).
  React.useEffect(() => {
    setReportingUser(currentUser);
    return () => setReportingUser(null);
  }, [currentUser]);

  // `locations` is the backend/RLS-authorized snapshot. Fail closed synchronously
  // if a stale selected Location survives for one render while authorization is
  // revalidating, so old Location tabs/content never flash before provider state
  // finishes converging.
  const autoSelectedForRef = React.useRef<string | null>(null);

  const authorizedLocationId = currentLocationId && locations.some((location) => location.id === currentLocationId)
    ? currentLocationId
    : null;
  const isInitialSingleLocationAuto = locations.length === 1 && autoSelectedForRef.current !== currentUser.id && !authorizedLocationId;
  const effectiveLocationId = authorizedLocationId ?? (isInitialSingleLocationAuto ? locations[0].id : null);
  const requestedOrLocationTab = isInitialSingleLocationAuto ? (GLOBAL_TO_LOCATION_VIEW[currentTab] ?? currentTab) : currentTab;
  const effectiveTab = resolveAuthorizedAppView(currentUser, requestedOrLocationTab, effectiveLocationId);
  const canAdministerSpaces = locations.some((location) => canManageSpaceDefinition(currentUser, location.id));
  const canAdministerInventory = canManageInventoryCatalog(currentUser) || locations.some(
    (location) => canManageStockLocationsAtLocation(currentUser, location.id)
  );
  const hasBookingWorkspace = canAccessAppView(currentUser, 'bookings');
  const isReceptionShift = shouldUseReceptionShiftOverview(currentUser);

  // Discard entity/editor state only when the caller's organization, identity, roles,
  // assigned locations, or selected workspace change — never on org-wide location adds.
  const authorizationScopeKey = JSON.stringify([
    organization.id,
    currentUser.id,
    currentUser.status,
    [...currentUser.roles].sort(),
    [...(currentUser.assignedLocationIds ?? [])].sort(),
    effectiveLocationId,
  ]);

  React.useEffect(() => {
    if (currentLocationId && !authorizedLocationId) {
      setCurrentLocationId(null);
    }
    if (currentTab !== effectiveTab) {
      setCurrentTab(effectiveTab);
    }
  }, [authorizedLocationId, currentLocationId, currentTab, effectiveTab, setCurrentLocationId]);

  React.useEffect(() => {
    if (locations.length !== 1 || autoSelectedForRef.current === currentUser.id) return;
    autoSelectedForRef.current = currentUser.id;
    if (currentLocationId) return;
    setCurrentLocationId(locations[0].id);
    setCurrentTab((tab) => GLOBAL_TO_LOCATION_VIEW[tab] ?? tab);
  }, [locations, currentUser.id, currentLocationId, setCurrentLocationId]);

  // Keep the provider mounted so membership/location additions can revalidate,
  // but never render an operational empty-state as if a restricted user still had
  // a valid workspace. Hooks stay unconditional so assignment revocation is safe.
  if (locationPresentationScope === 'none') {
    return <NoLocationAccess />;
  }

  const selectAuthorizedTab = (requested: string) => {
    setCurrentTab(resolveAuthorizedAppView(currentUser, requested, effectiveLocationId));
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
      case 'loc_calendar':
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
      case 'finance':
      case 'loc_finance':
        return <FinanceReportsView />;
      case 'people':
      case 'loc_people':
        return canManagePeopleAccess(currentUser) ? <PeopleView /> : <PeopleDirectoryView />;
      case 'activity':
      case 'loc_activity':
        return <ActivityView />;
      case 'loc_overview':
        return isReceptionShift
          ? <TodayView onNavigate={selectAuthorizedTab} />
          : hasBookingWorkspace
            ? <LocationOverview onNavigate={selectAuthorizedTab} />
            : <OperationalTodayView onNavigate={selectAuthorizedTab} />;
      default:
        return <OperationalTodayView onNavigate={selectAuthorizedTab} />;
    }
  };

  return (
    <AppShell currentTab={effectiveTab} onSelectTab={selectAuthorizedTab}>
      <ErrorBoundary scope="view" resetKey={`${effectiveTab}|${authorizationScopeKey}`}>
        <React.Suspense fallback={<ViewLoading />}>
          <React.Fragment key={authorizationScopeKey}>{renderContent()}</React.Fragment>
        </React.Suspense>
      </ErrorBoundary>
    </AppShell>
  );
}

export default function App() {
  React.useEffect(() => {
    // Warm every screen chunk after first paint so later navigation is instant.
    const idle = (globalThis as any).requestIdleCallback as ((callback: () => void) => number) | undefined;
    const start = () => void preloadViews().catch(() => {});
    const handle = idle ? idle(start) : setTimeout(start, 2000);
    return () => {
      const cancelIdle = (globalThis as any).cancelIdleCallback as ((handle: number) => void) | undefined;
      if (idle && cancelIdle) cancelIdle(handle as number); else clearTimeout(handle as ReturnType<typeof setTimeout>);
    };
  }, []);

  return (
    <SupabaseAppProvider>
      <MainRouter />
    </SupabaseAppProvider>
  );
}
