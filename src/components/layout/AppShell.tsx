import { signOutSupabase } from '../../services/supabaseAuthService';
import { useMutation } from '../../hooks/useMutation';
import React, { useEffect, useRef, useState } from 'react';
import { useApp } from '../../context/AppContext';
import { vi, getLocalizedStatus } from '../../locales/vi';
import { AppViewId, canAccessAppView } from '../../services/permissionService';
import { getStaffBottomNavItems } from '../../services/staffMobileMode';
import { useOnlineStatus } from '../../hooks/useOnlineStatus';
import { useAppUpdate } from '../../hooks/useAppUpdate';
import { sanitizeImageUrl } from '../../services/imageUrl';
import { NotificationSettingsModal } from '../common/NotificationSettingsModal';
import { normalizeSearchText } from '../common/SearchableSelect';
import {
  Bell,
  LayoutDashboard,
  Building2,
  Calendar,
  CheckSquare,
  Wrench,
  Users,
  Box,
  Package,
  History,
  ChevronDown,
  ChevronRight,
  Layers,
  Menu,
  PanelLeftClose,
  PanelLeftOpen,
  Search,
  X,
  Compass,
  BookOpen,
  Wallet,
  MoreHorizontal,
  WifiOff,
  RefreshCw,
} from 'lucide-react';

interface AppShellProps {
  currentTab: AppViewId;
  onSelectTab: (tab: AppViewId) => void;
  children: React.ReactNode;
}

type NavIconComponent = React.ComponentType<{ className?: string; 'aria-hidden'?: boolean | 'true' | 'false' }>;

interface NavTabItem {
  id: AppViewId;
  label: string;
  icon: NavIconComponent;
}

interface NavSection {
  key: 'overview' | 'operations' | 'resources' | 'management';
  label?: string;
  items: NavTabItem[];
}

const SIDEBAR_COLLAPSE_STORAGE_KEY = 'lom.desktopSidebarCollapsed';
const OVERVIEW_VIEW_IDS = new Set<AppViewId>(['today', 'loc_overview']);
const OPERATIONS_VIEW_IDS = new Set<AppViewId>([
  'spaces', 'loc_spaces',
  'calendar', 'loc_calendar',
  'bookings', 'loc_bookings',
  'tasks', 'loc_tasks',
  'maintenance', 'loc_maintenance',
]);
const RESOURCES_VIEW_IDS = new Set<AppViewId>([
  'locations',
  'assets', 'loc_assets',
  'inventory', 'loc_inventory',
]);
const MANAGEMENT_VIEW_IDS = new Set<AppViewId>([
  'finance', 'loc_finance',
  'people', 'loc_people',
  'activity', 'loc_activity',
]);

export const AppShell: React.FC<AppShellProps> = ({ currentTab, onSelectTab, children }) => {
  const {
    organization,
    locations,
    currentLocationId,
    setCurrentLocationId,
    currentUser,
    syncError,
    retrySync,
    clearSyncError,
  } = useApp();
  const { runMutation, mutationPending, mutationError } = useMutation();
  const isOnline = useOnlineStatus();
  const updateAvailable = useAppUpdate();

  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [notificationsOpen, setNotificationsOpen] = useState(false);
  const [locationDropdownSource, setLocationDropdownSource] = useState<'sidebar' | 'topbar' | null>(null);
  const [locationQuery, setLocationQuery] = useState('');
  const [syncRetrying, setSyncRetrying] = useState(false);
  const [sidebarCollapsed, setSidebarCollapsed] = useState<boolean>(() => {
    try {
      return typeof window !== 'undefined' && window.localStorage?.getItem(SIDEBAR_COLLAPSE_STORAGE_KEY) === 'true';
    } catch {
      return false;
    }
  });
  const menuButtonRef = useRef<HTMLButtonElement>(null);
  const drawerRef = useRef<HTMLElement>(null);
  const drawerCloseRef = useRef<HTMLButtonElement>(null);
  const sidebarLocationDropdownRef = useRef<HTMLDivElement>(null);
  const topbarLocationDropdownRef = useRef<HTMLDivElement>(null);

  const locationDropdownOpen = locationDropdownSource !== null;

  const mainTabs: NavTabItem[] = [
    { id: 'today', label: vi.nav.today, icon: LayoutDashboard },
    { id: 'locations', label: vi.nav.locations, icon: Building2 },
    { id: 'spaces', label: vi.nav.spaces, icon: Layers },
    { id: 'calendar', label: vi.nav.calendar, icon: Calendar },
    { id: 'bookings', label: vi.nav.bookings, icon: BookOpen },
    { id: 'tasks', label: vi.nav.tasks, icon: CheckSquare },
    { id: 'maintenance', label: vi.nav.maintenance, icon: Wrench },
    { id: 'assets', label: vi.nav.assets, icon: Box },
    { id: 'inventory', label: vi.nav.inventory, icon: Package },
    { id: 'finance', label: vi.nav.finance, icon: Wallet },
    { id: 'people', label: vi.nav.people, icon: Users },
    { id: 'activity', label: vi.nav.activity, icon: History },
  ];

  const locationTabs: NavTabItem[] = [
    { id: 'loc_overview', label: vi.nav.locationOverview, icon: LayoutDashboard },
    { id: 'loc_spaces', label: vi.nav.spaces, icon: Layers },
    { id: 'loc_bookings', label: vi.nav.bookings, icon: BookOpen },
    { id: 'loc_calendar', label: vi.nav.calendar, icon: Calendar },
    { id: 'loc_tasks', label: vi.nav.tasks, icon: CheckSquare },
    { id: 'loc_maintenance', label: vi.nav.maintenance, icon: Wrench },
    { id: 'loc_assets', label: vi.nav.assets, icon: Box },
    { id: 'loc_inventory', label: vi.nav.inventory, icon: Package },
    { id: 'loc_finance', label: vi.nav.finance, icon: Wallet },
    { id: 'loc_people', label: vi.nav.people, icon: Users },
    { id: 'loc_activity', label: vi.nav.activity, icon: History },
  ];

  // Provider snapshots are already RLS-scoped. Still fail closed in the shell if a
  // stale Location id survives for a render while a revocation refresh converges.
  const authorizedCurrentLocationId = currentLocationId && locations.some((location) => location.id === currentLocationId)
    ? currentLocationId
    : null;
  const authorizedActiveLocation = authorizedCurrentLocationId
    ? locations.find((location) => location.id === authorizedCurrentLocationId) ?? null
    : null;
  const activeNavList = (authorizedCurrentLocationId ? locationTabs : mainTabs).filter((tab) =>
    canAccessAppView(currentUser, tab.id, authorizedCurrentLocationId ?? undefined)
  );
  const staffNav = getStaffBottomNavItems(currentUser, authorizedCurrentLocationId);
  const isStaffMobile = staffNav.mode !== 'none' && staffNav.tabs.length > 0;
  const tabIconMap = Object.fromEntries(
    [...mainTabs, ...locationTabs].map((tab) => [tab.id, tab.icon]),
  ) as Partial<Record<AppViewId, NavIconComponent>>;
  const mobileTabLabel = (id: AppViewId): string =>
    (vi.mobileTabs as Record<string, string>)[id] ?? activeNavList.find((tab) => tab.id === id)?.label ?? id;

  const rawNavSections: NavSection[] = [
    { key: 'overview', items: activeNavList.filter((tab) => OVERVIEW_VIEW_IDS.has(tab.id)) },
    { key: 'operations', label: vi.shell.navGroupOperations, items: activeNavList.filter((tab) => OPERATIONS_VIEW_IDS.has(tab.id)) },
    { key: 'resources', label: vi.shell.navGroupResources, items: activeNavList.filter((tab) => RESOURCES_VIEW_IDS.has(tab.id)) },
    { key: 'management', label: vi.shell.navGroupManagement, items: activeNavList.filter((tab) => MANAGEMENT_VIEW_IDS.has(tab.id)) },
  ];
  const navSections = rawNavSections.filter((section) => section.items.length > 0);
  const showSectionHeaders = activeNavList.length > 5;
  const activeTabMeta = activeNavList.find((tab) => tab.id === currentTab)
    ?? [...mainTabs, ...locationTabs].find((tab) => tab.id === currentTab);

  const toggleSidebarCollapsed = () => {
    setSidebarCollapsed((prev) => {
      const next = !prev;
      try {
        if (typeof window !== 'undefined') {
          window.localStorage?.setItem(SIDEBAR_COLLAPSE_STORAGE_KEY, next ? 'true' : 'false');
        }
      } catch {
        /* ignore storage write failures */
      }
      return next;
    });
  };

  const selectTab = (tab: AppViewId) => {
    setMobileMenuOpen(false);
    onSelectTab(tab);
  };

  useEffect(() => {
    if (!mobileMenuOpen) return;

    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';

    const menuButton = menuButtonRef.current;
    // Move focus into the dialog so keyboard and screen-reader users land in the menu.
    drawerCloseRef.current?.focus();

    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        setMobileMenuOpen(false);
        return;
      }
      if (event.key !== 'Tab' || !drawerRef.current) return;
      // Never trap focus inside a drawer that is not rendered (e.g. hidden by lg:hidden).
      if (drawerRef.current.getClientRects().length === 0) return;

      // Keep Tab focus inside the modal drawer.
      const focusable = Array.from(
        drawerRef.current.querySelectorAll<HTMLElement>('button:not([disabled]), a[href], [tabindex]:not([tabindex="-1"])'),
      );
      if (focusable.length === 0) return;
      const first = focusable[0];
      const last = focusable[focusable.length - 1];
      const active = document.activeElement;
      if (event.shiftKey && (active === first || !drawerRef.current.contains(active))) {
        event.preventDefault();
        last.focus();
      } else if (!event.shiftKey && (active === last || !drawerRef.current.contains(active))) {
        event.preventDefault();
        first.focus();
      }
    };
    if (typeof window?.addEventListener === 'function') window.addEventListener('keydown', handleKeyDown);

    // The drawer only exists below the lg breakpoint. If the viewport widens while it
    // is open (tablet rotation, window resize), close it so the desktop UI is usable.
    const desktop = typeof window?.matchMedia === 'function' ? window.matchMedia('(min-width: 1024px)') : null;
    const closeOnDesktop = (event: { matches: boolean }) => {
      if (event.matches) setMobileMenuOpen(false);
    };
    if (desktop?.matches) setMobileMenuOpen(false);
    desktop?.addEventListener('change', closeOnDesktop);

    return () => {
      document.body.style.overflow = previousOverflow;
      if (typeof window?.removeEventListener === 'function') window.removeEventListener('keydown', handleKeyDown);
      desktop?.removeEventListener('change', closeOnDesktop);
      // Return focus to the control that opened the drawer.
      menuButton?.focus();
    };
  }, [mobileMenuOpen]);

  useEffect(() => {
    if (!locationDropdownOpen) return;
    const handleKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape') setLocationDropdownSource(null);
    };
    const handlePointerDown = (event: MouseEvent) => {
      const target = event.target as Node | null;
      if (!target) return;
      const inSidebar = sidebarLocationDropdownRef.current?.contains(target) ?? false;
      const inTopbar = topbarLocationDropdownRef.current?.contains(target) ?? false;
      if (!inSidebar && !inTopbar) {
        setLocationDropdownSource(null);
      }
    };
    const desktop = typeof window?.matchMedia === 'function' ? window.matchMedia('(min-width: 1024px)') : null;
    const closeOnBreakpointCross = (event: { matches: boolean }) => {
      setLocationDropdownSource((prev) => {
        if (event.matches && prev === 'topbar') return null;
        if (!event.matches && prev === 'sidebar') return null;
        return prev;
      });
    };
    if (typeof window?.addEventListener === 'function') window.addEventListener('keydown', handleKey);
    if (typeof document?.addEventListener === 'function') document.addEventListener('mousedown', handlePointerDown);
    desktop?.addEventListener('change', closeOnBreakpointCross);
    return () => {
      if (typeof window?.removeEventListener === 'function') window.removeEventListener('keydown', handleKey);
      if (typeof document?.removeEventListener === 'function') document.removeEventListener('mousedown', handlePointerDown);
      desktop?.removeEventListener('change', closeOnBreakpointCross);
    };
  }, [locationDropdownOpen]);

  const locationScopeLabel = authorizedActiveLocation ? authorizedActiveLocation.name : vi.app.allLocations;

  const renderLocationSwitcherMenu = (positionClass: string) => {
    const normalizedLocQuery = normalizeSearchText(locationQuery);
    const locTokens = normalizedLocQuery.split(/\s+/).filter(Boolean);
    const visibleLocations = locTokens.length === 0
      ? locations
      : locations.filter((loc) => {
          const haystack = normalizeSearchText(`${loc.name} ${loc.code}`);
          return locTokens.every((token) => haystack.includes(token));
        });

    return (
      <div
        id="location-switcher-menu"
        className={`absolute w-64 max-w-[calc(100vw-1.5rem)] bg-white rounded-xl shadow-xl border border-slate-200 py-1 z-50 transition-opacity duration-100 ${positionClass}`}
      >
        <div className="px-3 py-2 border-b border-slate-100 text-xs font-semibold text-slate-600 uppercase tracking-wider">
          {vi.common.filter} {vi.common.location}
        </div>
        {locations.length > 0 && (
          <div
            className="flex items-center gap-1.5 border-b border-slate-100 bg-slate-50 px-2.5 py-1.5"
            onClick={(e) => e.stopPropagation()}
          >
            <Search aria-hidden="true" className="h-3.5 w-3.5 shrink-0 text-slate-500" />
            <input
              type="text"
              value={locationQuery}
              onChange={(e) => setLocationQuery(e.target.value)}
              placeholder={vi.common.searchSelectPlaceholder}
              aria-label={vi.common.searchSelectPlaceholder}
              className="min-h-11 lg:min-h-8 min-w-0 flex-1 border-transparent bg-transparent px-1 text-base sm:text-xs text-slate-900 placeholder:text-slate-500 focus:outline-none"
            />
          </div>
        )}
        <div role="menu" aria-label={vi.nav.locations} className="max-h-72 overflow-y-auto overscroll-contain">
          <button
            type="button"
            role="menuitem"
            aria-current={authorizedCurrentLocationId === null ? 'true' : undefined}
            onClick={() => {
              setCurrentLocationId(null);
              setLocationDropdownSource(null);
              setLocationQuery('');
              selectTab('today');
            }}
            className={`min-h-11 w-full text-left px-3 py-2 text-xs flex items-center justify-between gap-2 hover:bg-slate-50 lg:min-h-10 ${
              authorizedCurrentLocationId === null ? 'font-semibold text-indigo-700 bg-indigo-50/60' : 'text-slate-700'
            }`}
          >
            <span className="min-w-0 break-words">{vi.app.allLocations}</span>
            <span className="shrink-0 text-xs bg-slate-100 px-1.5 py-0.5 rounded text-slate-600 tabular-nums">
              {locations.length} {vi.common.location.toLowerCase()}
            </span>
          </button>
          <div role="separator" className="border-t border-slate-100 my-1" />
          <div role="presentation" className="px-3 py-1 text-xs font-semibold text-slate-600 uppercase tracking-wider">
            {vi.nav.locations}
          </div>
          {visibleLocations.length === 0 ? (
            <div role="presentation" className="px-3 py-3 text-center text-xs text-slate-600">
              {vi.common.noMatchingOptions}
            </div>
          ) : (
            visibleLocations.map((location) => (
              <button
                type="button"
                role="menuitem"
                aria-current={authorizedCurrentLocationId === location.id ? 'true' : undefined}
                key={location.id}
                onClick={() => {
                  setCurrentLocationId(location.id);
                  setLocationDropdownSource(null);
                  setLocationQuery('');
                  selectTab('loc_overview');
                }}
                className={`min-h-11 w-full text-left px-3 py-2 text-xs flex items-center justify-between gap-2 hover:bg-slate-50 lg:min-h-10 ${
                  authorizedCurrentLocationId === location.id
                    ? 'font-semibold text-indigo-700 bg-indigo-50/60'
                    : 'text-slate-700'
                }`}
              >
                <span className="min-w-0 truncate">{location.name}</span>
                <span className="shrink-0 text-xs text-slate-600">{location.code}</span>
              </button>
            ))
          )}
        </div>
      </div>
    );
  };

  return (
    <div className="min-h-dvh bg-slate-50 text-slate-900 flex font-sans overflow-x-clip">
      <a
        href="#main-content"
        className="sr-only focus:not-sr-only focus:fixed focus:left-3 focus:top-3 focus:z-[60] focus:rounded-lg focus:bg-white focus:px-4 focus:py-2 focus:text-sm focus:font-semibold focus:text-indigo-700 focus:shadow-lg focus:ring-2 focus:ring-indigo-500"
      >{vi.screens.appShell.boQuaToiNoiDung}</a>

      <aside
        aria-label={vi.shell.sidebarLandmark}
        className={`hidden lg:flex lg:flex-col lg:shrink-0 sticky top-0 h-dvh border-r border-slate-200 bg-white z-30 transition-[width] duration-200 ${
          sidebarCollapsed ? 'w-[68px]' : 'w-60'
        }`}
      >
        <div className={`flex h-16 shrink-0 items-center border-b border-slate-200 ${sidebarCollapsed ? 'justify-center px-2' : 'px-3'}`}>
          <button
            type="button"
            onClick={() => {
              setCurrentLocationId(null);
              selectTab('today');
            }}
            aria-label={vi.screens.appShell.veTongQuanHomNay}
            title="The 18th Place"
            className={`flex min-h-10 items-center rounded-lg text-left transition-colors hover:bg-slate-50 focus-visible:outline-hidden focus-visible:ring-2 focus-visible:ring-indigo-500 ${
              sidebarCollapsed ? 'w-full justify-center px-1' : 'w-full gap-2.5 px-1.5 py-1'
            }`}
          >
            <img
              src="/logo.svg"
              alt=""
              aria-hidden="true"
              className="h-9 w-9 shrink-0 object-contain"
            />
            {!sidebarCollapsed && (
              <div className="min-w-0 flex-1">
                <span className="block truncate font-bold text-slate-900 text-sm leading-tight">
                  The 18th Place
                </span>
                <span className="block truncate text-xs text-slate-600 font-medium">
                  {vi.app.title}
                </span>
              </div>
            )}
          </button>
        </div>

        <div ref={sidebarLocationDropdownRef} className="relative shrink-0 border-b border-slate-100 p-2.5">
          {!sidebarCollapsed && (
            <div className="mb-1.5 px-1 text-xs font-semibold uppercase tracking-wider text-slate-600">
              {vi.shell.workspaceScope}
            </div>
          )}
          <button
            type="button"
            aria-haspopup="menu"
            aria-label={sidebarCollapsed ? locationScopeLabel : undefined}
            title={locationScopeLabel}
            aria-controls={locationDropdownSource === 'sidebar' ? 'location-switcher-menu' : undefined}
            aria-expanded={locationDropdownSource === 'sidebar'}
            onClick={() => {
              setLocationQuery('');
              setLocationDropdownSource((prev) => (prev === 'sidebar' ? null : 'sidebar'));
            }}
            className={`flex min-h-10 w-full min-w-0 items-center rounded-lg border text-xs font-semibold transition-colors focus-visible:outline-hidden focus-visible:ring-2 focus-visible:ring-indigo-500 ${
              sidebarCollapsed ? 'justify-center px-2 py-1.5' : 'justify-between gap-2 px-2.5 py-1.5'
            } ${
              authorizedActiveLocation
                ? 'border-indigo-200 bg-indigo-50/70 text-indigo-900 hover:bg-indigo-50'
                : 'border-slate-200 bg-slate-50 text-slate-800 hover:bg-slate-100'
            }`}
          >
            <span className={`flex min-w-0 items-center ${sidebarCollapsed ? '' : 'flex-1 gap-2 text-left'}`}>
              <Compass aria-hidden="true" className="h-4 w-4 shrink-0 text-indigo-600" />
              {!sidebarCollapsed && (
                <span className="min-w-0 flex-1 truncate">{locationScopeLabel}</span>
              )}
            </span>
            {!sidebarCollapsed && (
              <span className="flex shrink-0 items-center gap-1">
                {authorizedActiveLocation && (
                  <span className="rounded bg-white/90 px-1.5 py-0.5 text-xs font-semibold text-indigo-700 border border-indigo-200/80">
                    {authorizedActiveLocation.code}
                  </span>
                )}
                <ChevronDown aria-hidden="true" className="h-3.5 w-3.5 shrink-0 text-slate-600" />
              </span>
            )}
          </button>

          {locationDropdownSource === 'sidebar' && renderLocationSwitcherMenu(
            sidebarCollapsed ? 'left-full top-0 ml-2' : 'left-2.5 right-auto top-full mt-1',
          )}
        </div>

        <nav
          className="flex-1 overflow-y-auto overscroll-contain px-2.5 py-3 space-y-3"
          aria-label={vi.shell.mainNav}
        >
          {navSections.map((section, sectionIndex) => (
            <div key={section.key} className="space-y-1">
              {section.label && showSectionHeaders && !sidebarCollapsed && (
                <div className="px-2.5 pt-2 pb-1 text-xs font-semibold uppercase tracking-wider text-slate-600">
                  {section.label}
                </div>
              )}
              {sidebarCollapsed && sectionIndex > 0 && (
                <div role="presentation" className="mx-1.5 my-2 border-t border-slate-200" />
              )}
              {section.items.map((tab) => {
                const Icon = tab.icon;
                const isActive = currentTab === tab.id;
                return (
                  <button
                    type="button"
                    key={tab.id}
                    title={tab.label}
                    aria-current={isActive ? 'page' : undefined}
                    onClick={() => selectTab(tab.id)}
                    className={`relative flex min-h-10 w-full items-center rounded-lg font-semibold transition-colors focus-visible:outline-hidden focus-visible:ring-2 focus-visible:ring-indigo-500 ${
                      sidebarCollapsed
                        ? 'justify-center px-2 py-2 text-xs'
                        : 'gap-2.5 px-2.5 py-2 text-left text-[13px]'
                    } ${
                      isActive
                        ? sidebarCollapsed
                          ? 'bg-indigo-50 text-indigo-700 border border-indigo-200/80'
                          : 'bg-indigo-50 text-indigo-700'
                        : 'text-slate-700 hover:bg-slate-100 hover:text-slate-900'
                    }`}
                  >
                    {isActive && !sidebarCollapsed && (
                      <span aria-hidden="true" className="absolute left-0 top-1.5 bottom-1.5 w-1 rounded-r-full bg-indigo-600" />
                    )}
                    <Icon aria-hidden="true" className={`h-4 w-4 shrink-0 ${isActive ? 'text-indigo-600' : 'text-slate-500'}`} />
                    <span className={sidebarCollapsed ? 'sr-only' : 'min-w-0 truncate'}>{tab.label}</span>
                  </button>
                );
              })}
            </div>
          ))}
        </nav>

        <div className="shrink-0 border-t border-slate-200 p-2.5">
          <button
            type="button"
            onClick={toggleSidebarCollapsed}
            aria-expanded={!sidebarCollapsed}
            aria-label={sidebarCollapsed ? vi.shell.expandSidebar : vi.shell.collapseSidebar}
            title={sidebarCollapsed ? vi.shell.expandSidebar : vi.shell.collapseSidebar}
            className={`flex min-h-10 w-full items-center rounded-lg px-2.5 py-2 text-xs font-semibold text-slate-700 transition-colors hover:bg-slate-100 hover:text-slate-900 focus-visible:outline-hidden focus-visible:ring-2 focus-visible:ring-indigo-500 ${
              sidebarCollapsed ? 'justify-center' : 'justify-start gap-2.5'
            }`}
          >
            {sidebarCollapsed ? (
              <PanelLeftOpen aria-hidden="true" className="h-4 w-4 shrink-0 text-slate-600" />
            ) : (
              <>
                <PanelLeftClose aria-hidden="true" className="h-4 w-4 shrink-0 text-slate-600" />
                <span className="truncate">{vi.shell.collapseSidebar}</span>
              </>
            )}
          </button>
        </div>
      </aside>

      <div className="flex min-w-0 flex-1 flex-col">
        <header className="sticky top-0 z-40 bg-white border-b border-slate-200 shadow-2xs">
          <div className="w-full max-w-[1920px] mx-auto flex min-h-16 items-center gap-2 px-3 py-2 sm:px-6 sm:py-0 lg:px-6">
            <div className="flex min-w-0 flex-1 items-center gap-2 sm:gap-3">
              <button
                type="button"
                onClick={() => {
                  setCurrentLocationId(null);
                  selectTab('today');
                }}
                aria-label={vi.screens.appShell.veTongQuanHomNay}
                className="lg:hidden flex min-h-11 min-w-11 shrink-0 items-center gap-2.5 rounded-lg px-1 text-left group"
              >
                <img
                  src="/logo.svg"
                  alt=""
                  aria-hidden="true"
                  className="h-9 w-9 shrink-0 object-contain"
                />
                <div className="hidden min-[390px]:block">
                  <span className="hidden sm:block font-bold text-slate-900 text-base tracking-tight leading-tight">
                    The 18th Place
                  </span>
                  <span className="hidden sm:block text-xs text-slate-500 font-medium tracking-wide uppercase">
                    {vi.app.title}
                  </span>
                </div>
              </button>

              <div className="h-6 w-px bg-slate-200 hidden sm:block lg:hidden" />

              {isStaffMobile && locations.length === 1 && authorizedActiveLocation && (
                <div className="flex min-w-0 flex-1 items-center gap-1.5 rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-2 text-xs font-medium text-slate-800 md:hidden">
                  <Compass aria-hidden="true" className="h-4 w-4 shrink-0 text-indigo-600" />
                  <span className="min-w-0 truncate">{authorizedActiveLocation.name}</span>
                </div>
              )}

              <div
                ref={topbarLocationDropdownRef}
                className={`relative min-w-0 flex-1 sm:flex-none lg:hidden ${
                  isStaffMobile && locations.length === 1 && authorizedActiveLocation ? 'hidden md:block lg:hidden' : ''
                }`}
              >
                <button
                  type="button"
                  aria-haspopup="menu"
                  aria-controls={locationDropdownSource === 'topbar' ? 'location-switcher-menu' : undefined}
                  aria-expanded={locationDropdownSource === 'topbar'}
                  onClick={() => {
                    setLocationQuery('');
                    setLocationDropdownSource((prev) => (prev === 'topbar' ? null : 'topbar'));
                  }}
                  className="flex min-h-11 w-full min-w-0 items-center gap-1.5 rounded-lg border border-slate-300 bg-slate-50 px-2.5 py-1.5 text-xs font-medium text-slate-800 transition-colors hover:bg-slate-100 sm:w-auto sm:gap-2 sm:px-3"
                >
                  <Compass aria-hidden="true" className="w-4 h-4 shrink-0 text-indigo-600" />
                  <span className="min-w-0 flex-1 truncate sm:max-w-[200px]">
                    {locationScopeLabel}
                  </span>
                  <ChevronDown aria-hidden="true" className="w-3.5 h-3.5 shrink-0 text-slate-600" />
                </button>

                {locationDropdownSource === 'topbar' && renderLocationSwitcherMenu('right-0 mt-1 sm:left-0 sm:right-auto')}
              </div>

              <div className="hidden lg:flex lg:min-w-0 lg:items-center lg:gap-2">
                {authorizedActiveLocation ? (
                  <span className="inline-flex max-w-64 items-center gap-1.5 truncate rounded-md border border-indigo-200 bg-indigo-50 px-2.5 py-1 text-xs font-semibold text-indigo-700">
                    <Compass aria-hidden="true" className="h-3.5 w-3.5 shrink-0 text-indigo-600" />
                    <span className="truncate">{authorizedActiveLocation.name}</span>
                  </span>
                ) : (
                  <span className="truncate text-xs font-medium text-slate-600">{vi.shell.allLocations}</span>
                )}
                <ChevronRight aria-hidden="true" className="h-3.5 w-3.5 shrink-0 text-slate-500" />
                <span className="truncate text-sm font-semibold text-slate-900">
                  {activeTabMeta?.label ?? ''}
                </span>
              </div>
            </div>

            <button
              type="button"
              aria-label={vi.notifications.openSettings}
              title={vi.notifications.openSettings}
              onClick={() => setNotificationsOpen(true)}
              className="flex min-h-11 min-w-11 shrink-0 items-center justify-center rounded-lg border border-slate-200 bg-white text-slate-700 transition-colors hover:bg-slate-50 hover:text-slate-900 focus:outline-hidden focus:ring-2 focus:ring-indigo-500 lg:min-h-10 lg:min-w-10"
            >
              <Bell aria-hidden="true" className="h-5 w-5" />
            </button>

            <div className="hidden md:flex shrink-0 items-center gap-2.5">
              <div className="flex items-center gap-2 px-2.5 py-1.5 rounded-lg border border-slate-200 bg-white text-xs font-medium text-slate-800">
                {sanitizeImageUrl(currentUser.avatar) ? (
                  <img
                    src={sanitizeImageUrl(currentUser.avatar)}
                    alt={currentUser.name}
                    referrerPolicy="no-referrer"
                    className="w-5 h-5 rounded-full object-cover"
                  />
                ) : (
                  <div className="w-5 h-5 rounded-full bg-slate-200 text-slate-600 flex items-center justify-center text-xs font-bold">
                    {currentUser.name[0]}
                  </div>
                )}
                <div className="text-left hidden lg:block max-w-48">
                  <span className="block truncate leading-tight font-semibold text-slate-900">{currentUser.name}</span>
                  <span className="block truncate text-xs text-slate-500 capitalize">
                    {currentUser.roles.map((role) => getLocalizedStatus(role)).join(', ')}
                  </span>
                </div>
              </div>
              <button
                type="button"
                disabled={mutationPending}
                onClick={() => void runMutation(signOutSupabase)}
                className="min-h-11 px-3 py-2 text-xs font-medium text-slate-700 rounded-lg hover:bg-slate-100 disabled:opacity-50 lg:min-h-10"
              >{mutationPending ? vi.common.signingOut : vi.shell.logout}</button>
            </div>

            <button
              ref={menuButtonRef}
              type="button"
              aria-label={mobileMenuOpen ? vi.shell.closeMainMenu : vi.shell.openMainMenu}
              aria-expanded={mobileMenuOpen}
              aria-controls="mobile-main-menu"
              onClick={() => setMobileMenuOpen(!mobileMenuOpen)}
              className="lg:hidden -mr-2 flex min-h-11 min-w-11 shrink-0 items-center justify-center p-2 text-slate-600 hover:text-slate-900 hover:bg-slate-100 rounded-lg"
            >
              {mobileMenuOpen ? <X className="w-5 h-5" /> : <Menu className="w-5 h-5" />}
            </button>
          </div>

          {mutationError && (
            <div role="alert" className="w-full max-w-[1920px] mx-auto px-3 pb-2 text-xs text-rose-700 sm:px-6 lg:px-6">
              {mutationError}
            </div>
          )}
        </header>

        {mobileMenuOpen && (
          <div className="fixed inset-0 z-50 lg:hidden" role="presentation">
            <button
              type="button"
              aria-label={vi.shell.closeMainMenu}
              className="absolute inset-0 bg-slate-950/40 backdrop-blur-[1px]"
              onClick={() => setMobileMenuOpen(false)}
            />
            <aside
              ref={drawerRef}
              id="mobile-main-menu"
              role="dialog"
              aria-modal="true"
              aria-label={vi.shell.mainMenu}
              className="absolute inset-y-0 right-0 flex w-[86vw] max-w-sm flex-col bg-white shadow-2xl transition-transform duration-200"
            >
              <div className="flex min-h-16 items-center justify-between gap-3 border-b border-slate-200 px-4 pt-[max(env(safe-area-inset-top),0px)]">
                <div className="flex min-w-0 items-center gap-3">
                  <img
                    src="/logo.svg"
                    alt=""
                    aria-hidden="true"
                    className="h-10 w-10 shrink-0 object-contain"
                  />
                  <div className="min-w-0">
                    <div className="truncate text-sm font-bold text-slate-900">The 18th Place</div>
                    <div className="truncate text-xs text-slate-600">
                      {locationScopeLabel}
                    </div>
                  </div>
                </div>
                <button
                  ref={drawerCloseRef}
                  type="button"
                  aria-label={vi.shell.closeMainMenu}
                  onClick={() => setMobileMenuOpen(false)}
                  className="flex min-h-11 min-w-11 shrink-0 items-center justify-center rounded-lg text-slate-600 hover:bg-slate-100 hover:text-slate-900"
                >
                  <X className="h-5 w-5" />
                </button>
              </div>

              <nav className="flex-1 overflow-y-auto px-3 py-3 space-y-3" aria-label={vi.shell.mobileNav}>
                {navSections.map((section) => (
                  <div key={section.key} className="space-y-1">
                    {section.label && showSectionHeaders && (
                      <div className="px-3 pt-2 pb-1 text-xs font-semibold uppercase tracking-wider text-slate-600">
                        {section.label}
                      </div>
                    )}
                    {section.items.map((tab) => {
                      const Icon = tab.icon;
                      const isActive = currentTab === tab.id;
                      return (
                        <button
                          type="button"
                          key={tab.id}
                          aria-current={isActive ? 'page' : undefined}
                          onClick={() => selectTab(tab.id)}
                          className={`flex min-h-11 w-full items-center gap-3 rounded-lg px-3 py-2.5 text-left text-sm font-semibold transition-colors ${
                            isActive
                              ? 'bg-indigo-50 text-indigo-700'
                              : 'text-slate-700 hover:bg-slate-100 hover:text-slate-900'
                          }`}
                        >
                          <Icon aria-hidden="true" className={`h-4 w-4 shrink-0 ${isActive ? 'text-indigo-600' : 'text-slate-500'}`} />
                          <span className="min-w-0 break-words">{tab.label}</span>
                        </button>
                      );
                    })}
                  </div>
                ))}
              </nav>

              <div className="border-t border-slate-200 px-4 py-3 pb-[max(env(safe-area-inset-bottom),0.75rem)]">
                <div className="flex items-center gap-3">
                  {sanitizeImageUrl(currentUser.avatar) ? (
                    <img src={sanitizeImageUrl(currentUser.avatar)} alt={currentUser.name} referrerPolicy="no-referrer" className="h-9 w-9 shrink-0 rounded-full object-cover" />
                  ) : (
                    <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-slate-200 text-xs font-bold text-slate-600">
                      {currentUser.name[0]}
                    </div>
                  )}
                  <div className="min-w-0 flex-1">
                    <div className="truncate text-sm font-semibold text-slate-900">{currentUser.name}</div>
                    <div className="truncate text-xs text-slate-600">
                      {currentUser.roles.map((role) => getLocalizedStatus(role)).join(', ')}
                    </div>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => {
                    setMobileMenuOpen(false);
                    setNotificationsOpen(true);
                  }}
                  className="mt-3 flex min-h-11 w-full items-center justify-center gap-2 rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm font-semibold text-slate-700 hover:bg-slate-50"
                >
                  <Bell aria-hidden="true" className="h-4 w-4 shrink-0" />
                  <span>{vi.notifications.drawerButton}</span>
                </button>
                <button
                  type="button"
                  disabled={mutationPending}
                  onClick={() => void runMutation(async () => {
                    await signOutSupabase();
                    setMobileMenuOpen(false);
                  })}
                  className="mt-2 min-h-11 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm font-semibold text-slate-700 hover:bg-slate-50 disabled:opacity-50"
                >
                  {mutationPending ? vi.common.signingOut : vi.shell.logout}
                </button>
              </div>
            </aside>
          </div>
        )}

        {!isOnline && (
          <div role="status" className="border-b border-amber-200 bg-amber-50">
            <div className="mx-auto flex w-full max-w-[1920px] items-center gap-2 px-3 py-2 text-xs font-medium text-amber-900 sm:px-6 lg:px-6">
              <WifiOff aria-hidden="true" className="h-4 w-4 shrink-0 text-amber-800" />
              <span className="min-w-0 break-words">{vi.shell.offlineBanner}</span>
            </div>
          </div>
        )}

        {updateAvailable && (
          <div role="status" className="border-b border-indigo-200 bg-indigo-50">
            <div className="mx-auto flex w-full max-w-[1920px] flex-wrap items-center justify-between gap-2 px-3 py-2 text-xs font-medium text-indigo-900 sm:px-6 lg:px-6">
              <span className="flex min-w-0 flex-1 items-center gap-2 break-words">
                <RefreshCw aria-hidden="true" className="h-4 w-4 shrink-0 text-indigo-800" />
                {vi.shell.updateBanner}
              </span>
              <button
                type="button"
                onClick={() => window.location.reload()}
                className="min-h-11 shrink-0 rounded-lg bg-indigo-600 px-3 py-2 text-xs font-semibold text-white hover:bg-indigo-700"
              >
                {vi.shell.updateReload}
              </button>
            </div>
          </div>
        )}

        {syncError && (
          <div role="alert" className="border-b border-amber-200 bg-amber-50">
            <div className="mx-auto flex w-full max-w-[1920px] flex-wrap items-center justify-between gap-2 px-3 py-2 text-xs text-amber-900 sm:px-6 lg:px-6">
              <span className="min-w-0 flex-1 break-words">{syncError}</span>
              <div className="flex shrink-0 items-center gap-2">
                {retrySync && (
                  <button
                    type="button"
                    disabled={syncRetrying}
                    onClick={() => {
                      setSyncRetrying(true);
                      void retrySync().finally(() => setSyncRetrying(false));
                    }}
                    className="min-h-11 lg:min-h-8 rounded-lg border border-amber-300 bg-white px-3 py-1 font-semibold text-amber-900 hover:bg-amber-100 disabled:opacity-50"
                  >
                    {syncRetrying ? vi.common.retrying : vi.messages.retryNow}
                  </button>
                )}
                {clearSyncError && (
                  <button
                    type="button"
                    onClick={clearSyncError}
                    className="min-h-11 lg:min-h-8 rounded-lg px-2 py-1 font-medium text-amber-900 hover:bg-amber-100"
                  >
                    {vi.common.close}
                  </button>
                )}
              </div>
            </div>
          </div>
        )}

        <main
          id="main-content"
          tabIndex={-1}
          className={`focus:outline-hidden flex-1 min-w-0 w-full max-w-[1920px] mx-auto px-3 pt-4 sm:px-6 sm:pt-6 lg:px-6 ${
            isStaffMobile ? 'pb-24 md:pb-6' : 'pb-4 sm:pb-6'
          }`}
        >
          {children}
        </main>

        <footer className={`bg-white border-t border-slate-200 pt-4 mt-12 text-xs text-slate-500 ${isStaffMobile ? 'pb-20 md:pb-4' : 'pb-4'}`}>
          <div className="w-full max-w-[1920px] mx-auto px-3 sm:px-6 lg:px-6 flex flex-col sm:flex-row items-center justify-between gap-2 text-center sm:text-left">
            <div className="min-w-0 flex flex-wrap items-center justify-center gap-x-2 gap-y-1 sm:justify-start">
              {vi.shell.copyright}
            </div>
            <div className="min-w-0 flex flex-wrap items-center justify-center gap-x-4 gap-y-1 text-slate-500 sm:justify-end">
              <span className="break-words">{vi.shell.organizationLabel} {organization.name}</span>
              <span className="break-words">{vi.common.assignee}: {currentUser.name}</span>
            </div>
          </div>
        </footer>
      </div>

      {isStaffMobile && (
        <nav
          aria-label={vi.shell.mobileBottomNav}
          className="fixed bottom-0 inset-x-0 z-40 border-t border-slate-200 bg-white pb-[max(env(safe-area-inset-bottom),0px)] shadow-[0_-2px_10px_rgba(15,23,42,0.06)] md:hidden"
        >
          <div className="mx-auto flex w-full max-w-lg items-stretch">
            {staffNav.tabs.map((tabId) => {
              const Icon = tabIconMap[tabId] ?? LayoutDashboard;
              const isActive = currentTab === tabId;
              const label = mobileTabLabel(tabId);
              return (
                <button
                  key={tabId}
                  type="button"
                  aria-current={isActive ? 'page' : undefined}
                  onClick={() => selectTab(tabId)}
                  className={`flex min-h-14 flex-1 min-w-0 flex-col items-center justify-center gap-0.5 border-t-2 px-1 py-1.5 text-xs font-semibold transition-colors ${
                    isActive
                      ? 'border-indigo-600 bg-indigo-50 text-indigo-700'
                      : 'border-transparent text-slate-600 hover:bg-slate-50 hover:text-slate-900'
                  }`}
                >
                  <Icon aria-hidden="true" className={`h-5 w-5 shrink-0 ${isActive ? 'text-indigo-700' : 'text-slate-600'}`} />
                  <span className="max-w-full truncate">{label}</span>
                </button>
              );
            })}
            {staffNav.hasMoreDrawer && (
              <button
                type="button"
                onClick={() => setMobileMenuOpen(true)}
                className="flex min-h-14 flex-1 min-w-0 flex-col items-center justify-center gap-0.5 border-t-2 border-transparent px-1 py-1.5 text-xs font-semibold text-slate-600 transition-colors hover:bg-slate-50 hover:text-slate-900"
              >
                <MoreHorizontal aria-hidden="true" className="h-5 w-5 shrink-0 text-slate-600" />
                <span className="max-w-full truncate">{vi.shell.moreMenu}</span>
              </button>
            )}
          </div>
        </nav>
      )}

      {notificationsOpen && (
        <NotificationSettingsModal
          isOpen={notificationsOpen}
          onClose={() => setNotificationsOpen(false)}
        />
      )}
    </div>
  );
};