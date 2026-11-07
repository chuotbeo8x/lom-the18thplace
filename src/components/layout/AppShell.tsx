import { signOutSupabase } from '../../services/supabaseAuthService';
import { useMutation } from '../../hooks/useMutation';
import React, { useEffect, useRef, useState } from 'react';
import { useApp } from '../../context/AppContext';
import { vi, getLocalizedStatus } from '../../locales/vi';
import { AppViewId, canAccessAppView } from '../../services/permissionService';
import {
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
  Layers,
  Menu,
  X,
  Compass,
  BookOpen,
} from 'lucide-react';

interface AppShellProps {
  currentTab: AppViewId;
  onSelectTab: (tab: AppViewId) => void;
  children: React.ReactNode;
}

export const AppShell: React.FC<AppShellProps> = ({ currentTab, onSelectTab, children }) => {
  const {
    organization,
    locations,
    currentLocationId,
    setCurrentLocationId,
    currentUser,
  } = useApp();
  const { runMutation, mutationPending, mutationError } = useMutation();

  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [locationDropdownOpen, setLocationDropdownOpen] = useState(false);
  const menuButtonRef = useRef<HTMLButtonElement>(null);
  const drawerRef = useRef<HTMLElement>(null);
  const drawerCloseRef = useRef<HTMLButtonElement>(null);

  const mainTabs: Array<{ id: AppViewId; label: string; icon: React.ComponentType<{ className?: string }> }> = [
    { id: 'today', label: vi.nav.today, icon: LayoutDashboard },
    { id: 'locations', label: vi.nav.locations, icon: Building2 },
    { id: 'calendar', label: vi.nav.calendar, icon: Calendar },
    { id: 'bookings', label: vi.nav.bookings, icon: BookOpen },
    { id: 'tasks', label: vi.nav.tasks, icon: CheckSquare },
    { id: 'maintenance', label: vi.nav.maintenance, icon: Wrench },
    { id: 'assets', label: vi.nav.assets, icon: Box },
    { id: 'inventory', label: vi.nav.inventory, icon: Package },
    { id: 'people', label: vi.nav.people, icon: Users },
    { id: 'activity', label: vi.nav.activity, icon: History },
  ];

  const locationTabs: Array<{ id: AppViewId; label: string; icon: React.ComponentType<{ className?: string }> }> = [
    { id: 'loc_overview', label: vi.nav.locationOverview, icon: LayoutDashboard },
    { id: 'loc_spaces', label: vi.nav.spaces, icon: Layers },
    { id: 'loc_bookings', label: vi.nav.bookings, icon: BookOpen },
    { id: 'loc_calendar', label: vi.nav.calendar, icon: Calendar },
    { id: 'loc_tasks', label: vi.nav.tasks, icon: CheckSquare },
    { id: 'loc_maintenance', label: vi.nav.maintenance, icon: Wrench },
    { id: 'loc_assets', label: vi.nav.assets, icon: Box },
    { id: 'loc_inventory', label: vi.nav.inventory, icon: Package },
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

  const isLargeNav = activeNavList.length > 6;
  const splitIndex = isLargeNav ? Math.ceil(activeNavList.length / 2) : activeNavList.length;
  const navRow1 = activeNavList.slice(0, splitIndex);
  const navRow2 = activeNavList.slice(splitIndex);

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
      // Never trap focus inside a drawer that is not rendered (e.g. hidden by md:hidden).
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
    window.addEventListener('keydown', handleKeyDown);

    // The drawer only exists below the md breakpoint. If the viewport widens while it
    // is open (tablet rotation, window resize), close it so the desktop UI is usable.
    const desktop = typeof window.matchMedia === 'function' ? window.matchMedia('(min-width: 768px)') : null;
    const closeOnDesktop = (event: { matches: boolean }) => {
      if (event.matches) setMobileMenuOpen(false);
    };
    if (desktop?.matches) setMobileMenuOpen(false);
    desktop?.addEventListener('change', closeOnDesktop);

    return () => {
      document.body.style.overflow = previousOverflow;
      window.removeEventListener('keydown', handleKeyDown);
      desktop?.removeEventListener('change', closeOnDesktop);
      // Return focus to the control that opened the drawer.
      menuButton?.focus();
    };
  }, [mobileMenuOpen]);

  return (
    <div className="min-h-dvh bg-slate-50 text-slate-900 flex flex-col font-sans overflow-x-clip">
      <a
        href="#main-content"
        className="sr-only focus:not-sr-only focus:fixed focus:left-3 focus:top-3 focus:z-[60] focus:rounded-lg focus:bg-white focus:px-4 focus:py-2 focus:text-sm focus:font-semibold focus:text-indigo-700 focus:shadow-lg focus:ring-2 focus:ring-indigo-500"
      >
        Bỏ qua tới nội dung
      </a>
      <header className="sticky top-0 z-40 bg-white border-b border-slate-200 shadow-2xs">
        <div className="w-full flex min-h-16 items-center gap-2 px-3 py-2 sm:px-6 sm:py-0 lg:px-8">
          <div className="flex min-w-0 flex-1 items-center gap-2 sm:gap-4">
            <button
              type="button"
              onClick={() => {
                setCurrentLocationId(null);
                selectTab('today');
              }}
              aria-label="Về Tổng quan hôm nay"
              className="flex shrink-0 items-center gap-2.5 rounded-lg text-left group"
            >
              <img
                src="/logo.svg"
                alt=""
                aria-hidden="true"
                className="h-9 w-9 shrink-0 object-contain"
              />
              <div className="hidden min-[390px]:block">
                <span className="hidden sm:block font-bold text-slate-900 text-base tracking-tight block leading-tight">
                  The 18th Place
                </span>
                <span className="hidden sm:block text-[10px] text-slate-500 font-medium tracking-wide uppercase">
                  {vi.app.title}
                </span>
              </div>
            </button>

            <div className="h-6 w-px bg-slate-200 hidden sm:block" />

            <div className="relative min-w-0 flex-1 sm:flex-none">
              <button
                type="button"
                aria-expanded={locationDropdownOpen}
                onClick={() => setLocationDropdownOpen(!locationDropdownOpen)}
                className="flex min-h-10 w-full min-w-0 items-center gap-1.5 rounded-lg border border-slate-200 bg-slate-50 px-2 py-1.5 text-xs font-medium text-slate-800 transition-colors hover:bg-slate-100 sm:min-h-0 sm:w-auto sm:gap-2 sm:px-3"
              >
                <Compass className="w-4 h-4 shrink-0 text-blue-600" />
                <span className="min-w-0 flex-1 truncate sm:max-w-[180px]">
                  {authorizedActiveLocation ? authorizedActiveLocation.name : vi.app.allLocations}
                </span>
                <ChevronDown className="w-3.5 h-3.5 shrink-0 text-slate-400" />
              </button>

              {locationDropdownOpen && (
                <div
                  className="absolute right-0 mt-1 w-64 max-w-[calc(100vw-1.5rem)] bg-white rounded-xl shadow-xl border border-slate-200 py-1 z-50 animate-in fade-in zoom-in-95 duration-100 sm:left-0 sm:right-auto"
                  onClick={() => setLocationDropdownOpen(false)}
                >
                  <div className="px-3 py-2 border-b border-slate-100 text-[11px] font-semibold text-slate-400 uppercase tracking-wider">
                    {vi.common.filter} {vi.common.location}
                  </div>
                  <button
                    type="button"
                    onClick={() => {
                      setCurrentLocationId(null);
                      selectTab('today');
                    }}
                    className={`min-h-10 w-full text-left px-3 py-2 text-xs flex items-center justify-between gap-2 hover:bg-slate-50 ${
                      authorizedCurrentLocationId === null ? 'font-semibold text-blue-600 bg-blue-50/50' : 'text-slate-700'
                    }`}
                  >
                    <span className="min-w-0 break-words">{vi.app.allLocations}</span>
                    <span className="shrink-0 text-[10px] bg-slate-100 px-1.5 py-0.5 rounded text-slate-500">
                      {locations.length} {vi.common.location.toLowerCase()}
                    </span>
                  </button>
                  <div className="border-t border-slate-100 my-1" />
                  <div className="px-3 py-1 text-[11px] font-semibold text-slate-400 uppercase tracking-wider">
                    {vi.nav.locations}
                  </div>
                  {locations.map((location) => (
                    <button
                      type="button"
                      key={location.id}
                      onClick={() => {
                        setCurrentLocationId(location.id);
                        selectTab('loc_overview');
                      }}
                      className={`min-h-10 w-full text-left px-3 py-2 text-xs flex items-center justify-between gap-2 hover:bg-slate-50 ${
                        authorizedCurrentLocationId === location.id
                          ? 'font-semibold text-blue-600 bg-blue-50/50'
                          : 'text-slate-700'
                      }`}
                    >
                      <span className="min-w-0 truncate">{location.name}</span>
                      <span className="shrink-0 text-[10px] text-slate-400">{location.code}</span>
                    </button>
                  ))}
                </div>
              )}
            </div>
          </div>

          <div className="hidden md:flex shrink-0 items-center gap-2.5">
            <div className="flex items-center gap-2 px-2.5 py-1.5 rounded-lg border border-slate-200 bg-white text-xs font-medium text-slate-800">
              {currentUser.avatar ? (
                <img
                  src={currentUser.avatar}
                  alt={currentUser.name}
                  className="w-5 h-5 rounded-full object-cover"
                />
              ) : (
                <div className="w-5 h-5 rounded-full bg-slate-200 text-slate-600 flex items-center justify-center text-[10px] font-bold">
                  {currentUser.name[0]}
                </div>
              )}
              <div className="text-left hidden lg:block max-w-48">
                <span className="block truncate leading-tight font-semibold text-slate-900">{currentUser.name}</span>
                <span className="block truncate text-[10px] text-slate-500 capitalize">
                  {currentUser.roles.map((role) => getLocalizedStatus(role)).join(', ')}
                </span>
              </div>
            </div>
            <button
              type="button"
              disabled={mutationPending}
              onClick={() => void runMutation(signOutSupabase)}
              className="px-2 py-2 text-xs text-slate-600 rounded-lg hover:bg-slate-100 disabled:opacity-50"
            >
              Đăng xuất
            </button>
          </div>

          <button
            ref={menuButtonRef}
            type="button"
            aria-label={mobileMenuOpen ? vi.shell.closeMainMenu : vi.shell.openMainMenu}
            aria-expanded={mobileMenuOpen}
            aria-controls="mobile-main-menu"
            onClick={() => setMobileMenuOpen(!mobileMenuOpen)}
            className="md:hidden -mr-2 flex min-h-11 min-w-11 shrink-0 items-center justify-center p-2 text-slate-600 hover:text-slate-900 hover:bg-slate-100 rounded-lg"
          >
            {mobileMenuOpen ? <X className="w-5 h-5" /> : <Menu className="w-5 h-5" />}
          </button>

        </div>

        {mutationError && (
          <div role="alert" className="w-full px-3 pb-2 text-xs text-red-600 sm:px-6 lg:px-8">
            {mutationError}
          </div>
        )}

        <div className="hidden w-full border-t border-slate-100 px-3 sm:px-6 lg:px-8 md:block">
          <nav className="flex w-full flex-col 2xl:flex-row gap-1.5 py-1.5" aria-label="Điều hướng chính">
            <div className="flex w-full gap-1.5 flex-1" style={{ flex: navRow1.length }}>
              {navRow1.map((tab) => {
                const Icon = tab.icon;
                const isActive = currentTab === tab.id;
                return (
                  <button
                    type="button"
                    key={tab.id}
                    onClick={() => selectTab(tab.id)}
                    className={`flex min-h-10 flex-1 min-w-0 items-center justify-center gap-1.5 sm:gap-2 px-2.5 sm:px-3 py-2 rounded-lg text-xs font-semibold transition-all ${
                      isActive
                        ? 'bg-blue-50 text-blue-700 shadow-2xs border border-blue-100/80'
                        : 'text-slate-600 hover:text-slate-900 hover:bg-slate-100/80'
                    }`}
                  >
                    <Icon className={`w-4 h-4 shrink-0 ${isActive ? 'text-blue-600' : 'text-slate-400'}`} />
                    <span className="truncate">{tab.label}</span>
                  </button>
                );
              })}
            </div>
            {navRow2.length > 0 && (
              <div className="flex w-full gap-1.5 flex-1" style={{ flex: navRow2.length }}>
                {navRow2.map((tab) => {
                  const Icon = tab.icon;
                  const isActive = currentTab === tab.id;
                  return (
                    <button
                      type="button"
                      key={tab.id}
                      onClick={() => selectTab(tab.id)}
                      className={`flex min-h-10 flex-1 min-w-0 items-center justify-center gap-1.5 sm:gap-2 px-2.5 sm:px-3 py-2 rounded-lg text-xs font-semibold transition-all ${
                        isActive
                          ? 'bg-blue-50 text-blue-700 shadow-2xs border border-blue-100/80'
                          : 'text-slate-600 hover:text-slate-900 hover:bg-slate-100/80'
                      }`}
                    >
                      <Icon className={`w-4 h-4 shrink-0 ${isActive ? 'text-blue-600' : 'text-slate-400'}`} />
                      <span className="truncate">{tab.label}</span>
                    </button>
                  );
                })}
              </div>
            )}
          </nav>
        </div>
      </header>

      {mobileMenuOpen && (
        <div className="fixed inset-0 z-50 md:hidden" role="presentation">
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
            className="absolute inset-y-0 right-0 flex w-[86vw] max-w-sm flex-col bg-white shadow-2xl animate-in slide-in-from-right duration-200"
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
                  <div className="truncate text-[11px] text-slate-500">
                    {authorizedActiveLocation ? authorizedActiveLocation.name : vi.app.allLocations}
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

            <nav className="flex-1 overflow-y-auto px-3 py-3" aria-label={vi.shell.mobileNav}>
              <div className="space-y-1">
                {activeNavList.map((tab) => {
                  const Icon = tab.icon;
                  const isActive = currentTab === tab.id;
                  return (
                    <button
                      type="button"
                      key={tab.id}
                      onClick={() => selectTab(tab.id)}
                      className={`flex min-h-11 w-full items-center gap-3 rounded-lg px-3 py-2.5 text-left text-sm font-semibold transition-colors ${
                        isActive
                          ? 'bg-blue-50 text-blue-700'
                          : 'text-slate-700 hover:bg-slate-100 hover:text-slate-900'
                      }`}
                    >
                      <Icon className={`h-4 w-4 shrink-0 ${isActive ? 'text-blue-600' : 'text-slate-400'}`} />
                      <span className="min-w-0 break-words">{tab.label}</span>
                    </button>
                  );
                })}
              </div>
            </nav>

            <div className="border-t border-slate-200 px-4 py-3 pb-[max(env(safe-area-inset-bottom),0.75rem)]">
              <div className="flex items-center gap-3">
                {currentUser.avatar ? (
                  <img src={currentUser.avatar} alt={currentUser.name} className="h-9 w-9 shrink-0 rounded-full object-cover" />
                ) : (
                  <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-slate-200 text-xs font-bold text-slate-600">
                    {currentUser.name[0]}
                  </div>
                )}
                <div className="min-w-0 flex-1">
                  <div className="truncate text-sm font-semibold text-slate-900">{currentUser.name}</div>
                  <div className="truncate text-xs text-slate-500">
                    {currentUser.roles.map((role) => getLocalizedStatus(role)).join(', ')}
                  </div>
                </div>
              </div>
              <button
                type="button"
                disabled={mutationPending}
                onClick={() => void runMutation(async () => {
                  await signOutSupabase();
                  setMobileMenuOpen(false);
                })}
                className="mt-3 min-h-11 w-full rounded-lg border border-slate-200 px-3 py-2 text-sm font-semibold text-slate-700 hover:bg-slate-50 disabled:opacity-50"
              >
                {vi.shell.logout}
              </button>
            </div>
          </aside>
        </div>
      )}

      <main id="main-content" tabIndex={-1} className="focus:outline-hidden flex-1 min-w-0 w-full px-3 py-4 sm:px-6 sm:py-6 lg:px-8">{children}</main>

      <footer className="bg-white border-t border-slate-200 py-4 mt-12 text-xs text-slate-500">
        <div className="w-full px-3 sm:px-6 lg:px-8 flex flex-col sm:flex-row items-center justify-between gap-2 text-center sm:text-left">
          <div className="min-w-0 flex flex-wrap items-center justify-center gap-x-2 gap-y-1 sm:justify-start">
            {vi.shell.copyright}
          </div>
          <div className="min-w-0 flex flex-wrap items-center justify-center gap-x-4 gap-y-1 text-slate-400 sm:justify-end">
            <span className="break-words">{vi.shell.organizationLabel} {organization.name}</span>
            <span className="break-words">{vi.common.assignee}: {currentUser.name}</span>
          </div>
        </div>
      </footer>
    </div>
  );
};