import React, { useState } from 'react';
import { useApp } from '../../context/AppContext';
import { vi, getLocalizedStatus } from '../../locales/vi';
import { supabaseAuthService } from '../../services/supabaseAuthService';
import { UATGuideModal } from '../uat/UATGuideModal';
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
  Sparkles,
  LogOut,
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

  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [locationDropdownOpen, setLocationDropdownOpen] = useState(false);
  const [uatModalOpen, setUatModalOpen] = useState(false);
  const [signingOut, setSigningOut] = useState(false);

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
    onSelectTab(tab);
    setMobileMenuOpen(false);
  };

  const selectLocation = (locationId: string | null) => {
    setCurrentLocationId(locationId);
    onSelectTab(locationId ? 'loc_overview' : 'today');
    setLocationDropdownOpen(false);
    setMobileMenuOpen(false);
  };

  const signOut = async () => {
    if (signingOut) return;
    setSigningOut(true);
    try {
      await supabaseAuthService.signOut();
    } finally {
      setSigningOut(false);
    }
  };

  const UserIdentity = () => (
    <div className="flex items-center gap-2">
      <div className="flex items-center gap-2 px-2.5 py-1.5 rounded-lg border border-slate-200 bg-white text-xs text-slate-800">
        {currentUser.avatar ? (
          <img src={currentUser.avatar} alt={currentUser.name} className="w-5 h-5 rounded-full object-cover" />
        ) : (
          <div className="w-5 h-5 rounded-full bg-slate-200 text-slate-600 flex items-center justify-center text-[10px] font-bold">
            {currentUser.name[0] ?? 'U'}
          </div>
        )}
        <div className="text-left hidden lg:block">
          <span className="block leading-tight font-semibold text-slate-900">{currentUser.name}</span>
          <span className="block text-[10px] text-slate-500 capitalize">
            {currentUser.roles.map((role) => getLocalizedStatus(role)).join(', ')}
          </span>
        </div>
      </div>
      <button
        type="button"
        onClick={() => void signOut()}
        disabled={signingOut}
        className="flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg border border-slate-200 bg-white text-xs text-slate-600 hover:text-slate-900 hover:bg-slate-50 disabled:opacity-50"
        title="Đăng xuất"
      >
        <LogOut className="w-3.5 h-3.5" />
        <span className="hidden lg:inline">{signingOut ? 'Đang thoát…' : 'Đăng xuất'}</span>
      </button>
    </div>
  );

  return (
    <div className="min-h-screen bg-slate-50 text-slate-900 flex flex-col font-sans">
      <header className="sticky top-0 z-40 bg-white border-b border-slate-200 shadow-2xs">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 h-16 flex items-center justify-between gap-4">
          <div className="flex items-center gap-4 min-w-0">
            <button
              type="button"
              onClick={() => selectLocation(null)}
              className="flex items-center gap-2.5 group text-left shrink-0"
            >
              <div className="w-9 h-9 rounded-lg bg-blue-600 text-white flex items-center justify-center font-bold text-lg shadow-xs group-hover:bg-blue-700 transition-colors">
                T
              </div>
              <div className="hidden sm:block">
                <span className="font-bold text-slate-900 text-base tracking-tight block leading-tight">The 18th Place</span>
                <span className="text-[10px] text-slate-500 font-medium tracking-wide uppercase">{vi.app.title}</span>
              </div>
            </button>

            <div className="h-6 w-px bg-slate-200 hidden sm:block" />

            <div className="relative min-w-0">
              <button
                type="button"
                onClick={() => setLocationDropdownOpen((open) => !open)}
                className="flex items-center gap-2 px-3 py-1.5 rounded-lg border border-slate-200 bg-slate-50 hover:bg-slate-100 text-xs font-medium text-slate-800 transition-colors max-w-[230px]"
              >
                <Compass className="w-4 h-4 text-blue-600 shrink-0" />
                <span className="truncate">{activeLocation ? activeLocation.name : vi.app.allLocations}</span>
                <ChevronDown className="w-3.5 h-3.5 text-slate-400 shrink-0" />
              </button>

              {locationDropdownOpen && (
                <div className="absolute left-0 mt-1 w-64 bg-white rounded-xl shadow-xl border border-slate-200 py-1 z-50">
                  <div className="px-3 py-2 border-b border-slate-100 text-[11px] font-semibold text-slate-400 uppercase tracking-wider">
                    {vi.common.filter} {vi.common.location}
                  </div>
                  <button
                    type="button"
                    onClick={() => selectLocation(null)}
                    className={`w-full text-left px-3 py-2 text-xs flex items-center justify-between hover:bg-slate-50 ${currentLocationId === null ? 'font-semibold text-blue-600 bg-blue-50/50' : 'text-slate-700'}`}
                  >
                    <span>{vi.app.allLocations}</span>
                    <span className="text-[10px] bg-slate-100 px-1.5 py-0.5 rounded text-slate-500">{locations.length}</span>
                  </button>
                  {locations.map((location) => (
                    <button
                      key={location.id}
                      type="button"
                      onClick={() => selectLocation(location.id)}
                      className={`w-full text-left px-3 py-2 text-xs flex items-center justify-between hover:bg-slate-50 ${currentLocationId === location.id ? 'font-semibold text-blue-600 bg-blue-50/50' : 'text-slate-700'}`}
                    >
                      <span className="truncate">{location.name}</span>
                      <span className="text-[10px] text-slate-400">{location.code}</span>
                    </button>
                  ))}
                </div>
              )}
            </div>
          </div>

          <div className="hidden md:flex items-center gap-2.5">
            <button
              type="button"
              onClick={() => setUatModalOpen(true)}
              className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-gradient-to-r from-blue-600 to-indigo-600 hover:from-blue-700 hover:to-indigo-700 text-white text-xs font-bold shadow-2xs transition-all border border-blue-500/30"
              title="Mở bảng kiểm UAT"
            >
              <Sparkles className="w-3.5 h-3.5 text-amber-300" />
              <span>Hướng dẫn UAT</span>
            </button>
            <UserIdentity />
          </div>

          <button
            type="button"
            onClick={() => setMobileMenuOpen((open) => !open)}
            className="md:hidden p-2 text-slate-600 hover:text-slate-900 hover:bg-slate-100 rounded-lg"
            aria-label="Mở menu"
          >
            {mobileMenuOpen ? <X className="w-5 h-5" /> : <Menu className="w-5 h-5" />}
          </button>
        </div>

        {activeLocation && (
          <div className="bg-slate-900 text-white px-4 py-2 border-t border-slate-800 text-xs">
            <div className="max-w-7xl mx-auto flex items-center justify-between gap-3">
              <div className="flex items-center gap-2 min-w-0">
                <span className="font-semibold text-slate-300 hidden sm:inline">Không gian làm việc:</span>
                <span className="font-bold text-white truncate">{activeLocation.name}</span>
                <span className="bg-slate-800 text-blue-300 px-2 py-0.5 rounded text-[10px] font-mono border border-slate-700">{activeLocation.code}</span>
              </div>
              <button type="button" onClick={() => selectLocation(null)} className="flex items-center gap-1 text-slate-300 hover:text-white underline text-[11px] shrink-0">
                <ArrowLeft className="w-3 h-3" /> Quay lại
              </button>
            </div>
          </div>
        )}

        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 border-t border-slate-100 overflow-x-auto scrollbar-none">
          <nav className="flex space-x-1 py-1.5 min-w-max">
            {activeNavList.map((tab) => {
              const Icon = tab.icon;
              const isActive = currentTab === tab.id;
              return (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => selectTab(tab.id)}
                  className={`flex items-center gap-2 px-3 py-2 rounded-lg text-xs font-semibold transition-all ${isActive ? 'bg-blue-50 text-blue-700 shadow-2xs border border-blue-100/80' : 'text-slate-600 hover:text-slate-900 hover:bg-slate-100/80'}`}
                >
                  <Icon className={`w-4 h-4 ${isActive ? 'text-blue-600' : 'text-slate-400'}`} />
                  <span>{tab.label}</span>
                </button>
              );
            })}
          </nav>
        </div>

        {mobileMenuOpen && (
          <div className="md:hidden border-t border-slate-200 bg-white px-4 py-3 space-y-3">
            <div className="flex items-center justify-between gap-3">
              <button
                type="button"
                onClick={() => { setUatModalOpen(true); setMobileMenuOpen(false); }}
                className="flex items-center gap-1.5 text-xs font-semibold text-blue-700"
              >
                <Sparkles className="w-4 h-4" /> Hướng dẫn UAT
              </button>
              <button
                type="button"
                onClick={() => void signOut()}
                disabled={signingOut}
                className="flex items-center gap-1.5 text-xs text-slate-600 disabled:opacity-50"
              >
                <LogOut className="w-4 h-4" /> {signingOut ? 'Đang thoát…' : 'Đăng xuất'}
              </button>
            </div>
            <div className="text-xs text-slate-500">
              <span className="font-semibold text-slate-800">{currentUser.name}</span>
              <span> · {currentUser.roles.map((role) => getLocalizedStatus(role)).join(', ')}</span>
            </div>
          </div>
        )}
      </header>

      <main className="flex-1 max-w-7xl w-full mx-auto px-4 sm:px-6 lg:px-8 py-6">{children}</main>

      <footer className="bg-white border-t border-slate-200 py-4 mt-12 text-xs text-slate-500">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 flex flex-col sm:flex-row items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <span className="font-semibold text-slate-700">The 18th Place</span>
            <span>•</span>
            <span>Hệ thống Quản lý Vận hành Cơ sở Vật chất Đa chi nhánh</span>
          </div>
          <div className="flex items-center gap-4 text-slate-400">
            <span>Tổ chức: {organization.name}</span>
            <span>Người dùng: {currentUser.name}</span>
          </div>
        </div>
      </footer>

      <UATGuideModal isOpen={uatModalOpen} onClose={() => setUatModalOpen(false)} />
    </div>
  );
};
