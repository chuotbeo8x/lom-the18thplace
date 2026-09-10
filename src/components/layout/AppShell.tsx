import { signOutSupabase } from '../../services/supabaseAuthService';
import { useMutation } from '../../hooks/useMutation';
import React, { useEffect, useState } from 'react';
import { useApp } from '../../context/AppContext';
import { vi, getLocalizedStatus } from '../../locales/vi';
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
  ArrowLeft,
  BookOpen,
} from 'lucide-react';

interface AppShellProps {
  currentTab: string;
  onSelectTab: (tab: string) => void;
  children: React.ReactNode;
}

export const AppShell: React.FC<AppShellProps> = ({ currentTab, onSelectTab, children }) => {
  const {
    organization,
    locations,
    currentLocationId,
    setCurrentLocationId,
    activeLocation,
    currentUser,
  } = useApp();
  const { runMutation, mutationPending, mutationError } = useMutation();

  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [locationDropdownOpen, setLocationDropdownOpen] = useState(false);

  const mainTabs = [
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

  const locationTabs = [
    { id: 'loc_overview', label: vi.nav.locationOverview, icon: LayoutDashboard },
    { id: 'loc_spaces', label: vi.nav.spaces, icon: Layers },
    { id: 'loc_bookings', label: vi.nav.bookings, icon: BookOpen },
    { id: 'loc_tasks', label: vi.nav.tasks, icon: CheckSquare },
    { id: 'loc_maintenance', label: vi.nav.maintenance, icon: Wrench },
    { id: 'loc_assets', label: vi.nav.assets, icon: Box },
    { id: 'loc_inventory', label: vi.nav.inventory, icon: Package },
    { id: 'loc_people', label: vi.nav.people, icon: Users },
    { id: 'loc_activity', label: vi.nav.activity, icon: History },
  ];

  const activeNavList = currentLocationId ? locationTabs : mainTabs;
  const selectTab = (tab: string) => {
    setMobileMenuOpen(false);
    onSelectTab(tab);
  };

  useEffect(() => {
    if (!mobileMenuOpen) return;

    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';

    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') setMobileMenuOpen(false);
    };
    window.addEventListener('keydown', handleKeyDown);

    return () => {
      document.body.style.overflow = previousOverflow;
      window.removeEventListener('keydown', handleKeyDown);
    };
  }, [mobileMenuOpen]);

  return (
    <div className="min-h-dvh bg-slate-50 text-slate-900 flex flex-col font-sans overflow-x-clip">
      <header className="sticky top-0 z-40 bg-white border-b border-slate-200 shadow-2xs">
        <div className="w-full flex min-h-16 items-center gap-2 px-3 py-2 sm:px-6 sm:py-0 lg:px-8">
          <div className="flex min-w-0 flex-1 items-center gap-2 sm:gap-4">
            <button
              type="button"
              onClick={() => {
                setCurrentLocationId(null);
                selectTab('today');
              }}
              className="flex shrink-0 items-center gap-2.5 rounded-lg text-left group"
            >
              <div className="w-9 h-9 rounded-lg bg-blue-600 text-white flex items-center justify-center font-bold text-lg shadow-xs group-hover:bg-blue-700 transition-colors">
                T
              </div>
              <div className="hidden min-[390px]:block">
                <span className="font-bold text-slate-900 text-base tracking-tight block leading-tight">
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
                  {activeLocation ? activeLocation.name : vi.app.allLocations}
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
                      currentLocationId === null ? 'font-semibold text-blue-600 bg-blue-50/50' : 'text-slate-700'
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
                        currentLocationId === location.id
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
            type="button"
            aria-label={mobileMenuOpen ? 'Đóng menu chính' : 'Mở menu chính'}
            aria-expanded={mobileMenuOpen}
            aria-controls="mobile-main-menu"
            onClick={() => setMobileMenuOpen(!mobileMenuOpen)}
            className="md:hidden flex min-h-11 min-w-11 shrink-0 items-center justify-center p-2 text-slate-600 hover:text-slate-900 hover:bg-slate-100 rounded-lg"
          >
            {mobileMenuOpen ? <X className="w-5 h-5" /> : <Menu className="w-5 h-5" />}
          </button>
        </div>

        {mutationError && (
          <div role="alert" className="w-full px-3 pb-2 text-xs text-red-600 sm:px-6 lg:px-8">
            {mutationError}
          </div>
        )}

        {activeLocation && (
          <div className="bg-slate-900 text-white px-3 py-2 border-t border-slate-800 text-xs sm:px-6 lg:px-8">
            <div className="w-full flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
              <div className="min-w-0 flex flex-wrap items-center gap-x-2 gap-y-1">
                <span className="font-semibold text-slate-300">Không gian làm việc:</span>
                <span className="min-w-0 break-words font-bold text-white">{activeLocation.name}</span>
                <span className="shrink-0 bg-slate-800 text-blue-300 px-2 py-0.5 rounded text-[10px] font-mono border border-slate-700">
                  {activeLocation.code}
                </span>
              </div>
              <button
                type="button"
                onClick={() => {
                  setCurrentLocationId(null);
                  selectTab('today');
                }}
                className="flex min-h-9 items-center gap-1 self-start text-left text-[11px] text-slate-300 underline hover:text-white sm:min-h-0 sm:self-auto"
              >
                <ArrowLeft className="w-3 h-3 shrink-0" /> Quay lại xem toàn hệ thống
              </button>
            </div>
          </div>
        )}

        <div className="hidden w-full border-t border-slate-100 px-3 sm:px-6 lg:px-8 md:block overflow-x-auto overscroll-x-contain scrollbar-none">
          <nav className="flex min-w-max space-x-1 py-1.5" aria-label="Điều hướng chính">
            {activeNavList.map((tab) => {
              const Icon = tab.icon;
              const isActive = currentTab === tab.id;
              return (
                <button
                  type="button"
                  key={tab.id}
                  onClick={() => selectTab(tab.id)}
                  className={`flex min-h-10 items-center gap-2 px-3 py-2 rounded-lg text-xs font-semibold transition-all ${
                    isActive
                      ? 'bg-blue-50 text-blue-700 shadow-2xs border border-blue-100/80'
                      : 'text-slate-600 hover:text-slate-900 hover:bg-slate-100/80'
                  }`}
                >
                  <Icon className={`w-4 h-4 ${isActive ? 'text-blue-600' : 'text-slate-400'}`} />
                  <span>{tab.label}</span>
                </button>
              );
            })}
          </nav>
        </div>
      </header>

      {mobileMenuOpen && (
        <div className="fixed inset-0 z-50 md:hidden" role="presentation">
          <button
            type="button"
            aria-label="Đóng menu chính"
            className="absolute inset-0 bg-slate-950/40 backdrop-blur-[1px]"
            onClick={() => setMobileMenuOpen(false)}
          />
          <aside
            id="mobile-main-menu"
            role="dialog"
            aria-modal="true"
            aria-label="Menu chính"
            className="absolute inset-y-0 left-0 flex w-[86vw] max-w-sm flex-col bg-white shadow-2xl animate-in slide-in-from-left duration-200"
          >
            <div className="flex min-h-16 items-center justify-between gap-3 border-b border-slate-200 px-4 pt-[max(env(safe-area-inset-top),0px)]">
              <div className="min-w-0">
                <div className="truncate text-sm font-bold text-slate-900">The 18th Place</div>
                <div className="truncate text-[11px] text-slate-500">
                  {activeLocation ? activeLocation.name : vi.app.allLocations}
                </div>
              </div>
              <button
                type="button"
                aria-label="Đóng menu chính"
                onClick={() => setMobileMenuOpen(false)}
                className="flex min-h-11 min-w-11 shrink-0 items-center justify-center rounded-lg text-slate-600 hover:bg-slate-100 hover:text-slate-900"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            <nav className="flex-1 overflow-y-auto px-3 py-3" aria-label="Điều hướng chính trên di động">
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
                Đăng xuất
              </button>
            </div>
          </aside>
        </div>
      )}

      <main className="flex-1 min-w-0 w-full px-3 py-4 sm:px-6 sm:py-6 lg:px-8">{children}</main>

      <footer className="bg-white border-t border-slate-200 py-4 mt-12 text-xs text-slate-500">
        <div className="w-full px-3 sm:px-6 lg:px-8 flex flex-col sm:flex-row items-center justify-between gap-2 text-center sm:text-left">
          <div className="min-w-0 flex flex-wrap items-center justify-center gap-x-2 gap-y-1 sm:justify-start">
            <span className="font-semibold text-slate-700">The 18th Place</span>
            <span>•</span>
            <span>Hệ thống Quản lý Vận hành Cơ sở Vật chất Đa chi nhánh</span>
          </div>
          <div className="min-w-0 flex flex-wrap items-center justify-center gap-x-4 gap-y-1 text-slate-400 sm:justify-end">
            <span className="break-words">Tổ chức: {organization.name}</span>
            <span className="break-words">Người dùng: {currentUser.name}</span>
          </div>
        </div>
      </footer>
    </div>
  );
};
