import React, { useState } from 'react';
import { useApp } from '../../context/AppContext';
import { vi, getLocalizedStatus } from '../../locales/vi';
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
  RotateCcw,
  Menu,
  X,
  Compass,
  ArrowLeft,
  BookOpen,
  Sparkles,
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
    setCurrentUserId,
    people,
    resetToDemoData,
  } = useApp();

  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [userDropdownOpen, setUserDropdownOpen] = useState(false);
  const [locationDropdownOpen, setLocationDropdownOpen] = useState(false);
  const [uatModalOpen, setUatModalOpen] = useState(false);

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

  return (
    <div className="min-h-screen bg-slate-50 text-slate-900 flex flex-col font-sans">
      {/* Top Bar Navigation */}
      <header className="sticky top-0 z-40 bg-white border-b border-slate-200 shadow-2xs">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 h-16 flex items-center justify-between gap-4">
          {/* Logo & Location Selector */}
          <div className="flex items-center gap-4">
            <div
              onClick={() => {
                setCurrentLocationId(null);
                onSelectTab('today');
              }}
              className="flex items-center gap-2.5 cursor-pointer group"
            >
              <div className="w-9 h-9 rounded-lg bg-blue-600 text-white flex items-center justify-center font-bold text-lg shadow-xs group-hover:bg-blue-700 transition-colors">
                T
              </div>
              <div>
                <span className="font-bold text-slate-900 text-base tracking-tight block leading-tight">
                  The 18th Place
                </span>
                <span className="text-[10px] text-slate-500 font-medium tracking-wide uppercase">
                  {vi.app.title}
                </span>
              </div>
            </div>

            <div className="h-6 w-px bg-slate-200 hidden sm:block" />

            {/* Location Switcher Dropdown */}
            <div className="relative">
              <button
                onClick={() => setLocationDropdownOpen(!locationDropdownOpen)}
                className="flex items-center gap-2 px-3 py-1.5 rounded-lg border border-slate-200 bg-slate-50 hover:bg-slate-100 text-xs font-medium text-slate-800 transition-colors"
              >
                <Compass className="w-4 h-4 text-blue-600" />
                <span className="max-w-[140px] sm:max-w-[180px] truncate">
                  {activeLocation ? activeLocation.name : vi.app.allLocations}
                </span>
                <ChevronDown className="w-3.5 h-3.5 text-slate-400" />
              </button>

              {locationDropdownOpen && (
                <div
                  className="absolute left-0 mt-1 w-64 bg-white rounded-xl shadow-xl border border-slate-200 py-1 z-50 animate-in fade-in zoom-in-95 duration-100"
                  onClick={() => setLocationDropdownOpen(false)}
                >
                  <div className="px-3 py-2 border-b border-slate-100 text-[11px] font-semibold text-slate-400 uppercase tracking-wider">
                    {vi.common.filter} {vi.common.location}
                  </div>
                  <button
                    onClick={() => {
                      setCurrentLocationId(null);
                      onSelectTab('today');
                    }}
                    className={`w-full text-left px-3 py-2 text-xs flex items-center justify-between hover:bg-slate-50 ${
                      currentLocationId === null ? 'font-semibold text-blue-600 bg-blue-50/50' : 'text-slate-700'
                    }`}
                  >
                    <span>{vi.app.allLocations}</span>
                    <span className="text-[10px] bg-slate-100 px-1.5 py-0.5 rounded text-slate-500">
                      {locations.length} {vi.common.location.toLowerCase()}
                    </span>
                  </button>
                  <div className="border-t border-slate-100 my-1" />
                  <div className="px-3 py-1 text-[11px] font-semibold text-slate-400 uppercase tracking-wider">
                    {vi.nav.locations}
                  </div>
                  {locations.map((loc) => (
                    <button
                      key={loc.id}
                      onClick={() => {
                        setCurrentLocationId(loc.id);
                        onSelectTab('loc_overview');
                      }}
                      className={`w-full text-left px-3 py-2 text-xs flex items-center justify-between hover:bg-slate-50 ${
                        currentLocationId === loc.id
                          ? 'font-semibold text-blue-600 bg-blue-50/50'
                          : 'text-slate-700'
                      }`}
                    >
                      <span className="truncate">{loc.name}</span>
                      <span className="text-[10px] text-slate-400">{loc.code}</span>
                    </button>
                  ))}
                </div>
              )}
            </div>
          </div>

          {/* Right Header Actions: UAT Guide, User Persona Switcher & Demo Data Reset */}
          <div className="hidden md:flex items-center gap-2.5">
            {/* UAT Checklist Button */}
            <button
              onClick={() => setUatModalOpen(true)}
              className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-gradient-to-r from-blue-600 to-indigo-600 hover:from-blue-700 hover:to-indigo-700 text-white text-xs font-bold shadow-2xs transition-all border border-blue-500/30"
              title="Mở Bảng kiểm & Hướng dẫn Kịch bản UAT Round 1"
            >
              <Sparkles className="w-3.5 h-3.5 text-amber-300 animate-pulse" />
              <span>Hướng dẫn UAT (17 Kịch bản)</span>
            </button>

            <button
              onClick={() => {
                if (window.confirm(vi.app.resetConfirm)) {
                  resetToDemoData();
                  onSelectTab('today');
                }
              }}
              className="flex items-center gap-1.5 px-2.5 py-1.5 text-xs text-slate-500 hover:text-slate-800 hover:bg-slate-100 rounded-lg transition-colors"
              title={vi.app.resetDemo}
            >
              <RotateCcw className="w-3.5 h-3.5" />
              <span>{vi.app.resetDemo}</span>
            </button>

            {/* Persona Switcher */}
            <div className="relative">
              <button
                onClick={() => setUserDropdownOpen(!userDropdownOpen)}
                className="flex items-center gap-2 px-2.5 py-1.5 rounded-lg border border-slate-200 bg-white hover:bg-slate-50 text-xs font-medium text-slate-800 transition-colors"
              >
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
                <div className="text-left hidden lg:block">
                  <span className="block leading-tight font-semibold text-slate-900">{currentUser.name}</span>
                  <span className="block text-[10px] text-slate-500 capitalize">
                    {currentUser.roles.map((r) => getLocalizedStatus(r)).join(', ')}
                  </span>
                </div>
                <ChevronDown className="w-3.5 h-3.5 text-slate-400" />
              </button>

              {userDropdownOpen && (
                <div
                  className="absolute right-0 mt-1 w-64 bg-white rounded-xl shadow-xl border border-slate-200 py-1 z-50 animate-in fade-in zoom-in-95 duration-100"
                  onClick={() => setUserDropdownOpen(false)}
                >
                  <div className="px-3 py-2 border-b border-slate-100">
                    <p className="text-xs font-semibold text-slate-900">{vi.app.switchUser}</p>
                    <p className="text-[11px] text-slate-500">Kiểm tra phân quyền & vai trò vận hành</p>
                  </div>
                  {people.map((p) => (
                    <button
                      key={p.id}
                      onClick={() => setCurrentUserId(p.id)}
                      className={`w-full text-left px-3 py-2 text-xs flex items-center gap-2 hover:bg-slate-50 ${
                        currentUser.id === p.id ? 'bg-blue-50/60 font-semibold text-blue-700' : 'text-slate-700'
                      }`}
                    >
                      {p.avatar ? (
                        <img src={p.avatar} className="w-6 h-6 rounded-full object-cover" />
                      ) : (
                        <div className="w-6 h-6 rounded-full bg-slate-200 flex items-center justify-center text-[10px]">
                          {p.name[0]}
                        </div>
                      )}
                      <div className="flex-1 truncate">
                        <span className="block font-medium leading-tight">{p.name}</span>
                        <span className="block text-[10px] text-slate-500 capitalize">
                          {p.roles.map((r) => getLocalizedStatus(r)).join(', ')}
                        </span>
                      </div>
                    </button>
                  ))}
                </div>
              )}
            </div>
          </div>

          {/* Mobile Menu Toggle */}
          <button
            onClick={() => setMobileMenuOpen(!mobileMenuOpen)}
            className="md:hidden p-2 text-slate-600 hover:text-slate-900 hover:bg-slate-100 rounded-lg"
          >
            {mobileMenuOpen ? <X className="w-5 h-5" /> : <Menu className="w-5 h-5" />}
          </button>
        </div>

        {/* Workspace Mode Subheader Banner */}
        {activeLocation && (
          <div className="bg-slate-900 text-white px-4 py-2 border-t border-slate-800 flex items-center justify-between text-xs">
            <div className="max-w-7xl mx-auto w-full flex items-center justify-between">
              <div className="flex items-center gap-2">
                <span className="font-semibold text-slate-300">Không gian làm việc:</span>
                <span className="font-bold text-white">{activeLocation.name}</span>
                <span className="bg-slate-800 text-blue-300 px-2 py-0.5 rounded text-[10px] font-mono border border-slate-700">
                  {activeLocation.code}
                </span>
              </div>
              <button
                onClick={() => {
                  setCurrentLocationId(null);
                  onSelectTab('today');
                }}
                className="flex items-center gap-1 text-slate-300 hover:text-white underline text-[11px]"
              >
                <ArrowLeft className="w-3 h-3" /> Quay lại xem toàn hệ thống
              </button>
            </div>
          </div>
        )}

        {/* Secondary Navigation Tabs */}
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 border-t border-slate-100 overflow-x-auto scrollbar-none">
          <nav className="flex space-x-1 py-1.5 min-w-max">
            {activeNavList.map((tab) => {
              const Icon = tab.icon;
              const isActive = currentTab === tab.id;
              return (
                <button
                  key={tab.id}
                  onClick={() => onSelectTab(tab.id)}
                  className={`flex items-center gap-2 px-3 py-2 rounded-lg text-xs font-semibold transition-all ${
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

      {/* Main Content Area */}
      <main className="flex-1 max-w-7xl w-full mx-auto px-4 sm:px-6 lg:px-8 py-6">{children}</main>

      {/* Footer */}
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

      {/* UAT Guide & Findings Modal */}
      <UATGuideModal isOpen={uatModalOpen} onClose={() => setUatModalOpen(false)} />
    </div>
  );
};

