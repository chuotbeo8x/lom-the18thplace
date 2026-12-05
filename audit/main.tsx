// UI audit harness (development only; not part of the production build).
// Renders the real MainRouter/AppShell or an AccessGate state with deterministic
// fixtures, selected by URL parameters:
//   ?role=reception&tab=bookings&location=l1   one role, one screen, optional Location
//   ?gate=signed_out|password_change_required|no_access|needs_organization|error|loading
// Mutations update in-memory state so task walkthroughs behave plausibly.
import React, { useMemo, useState } from 'react';
import { createRoot } from 'react-dom/client';
import '../src/index.css';
import { AppContext, type AppContextType } from '../src/context/AppContext';
import { MainRouter, preloadViews } from '../src/App';
import { AccessGate } from '../src/context/SupabaseAppProvider';
import { ErrorBoundary } from '../src/components/common/ErrorBoundary';
import { READ_DEFAULTS } from '../src/services/dataSlices';
import { localizeTaskCompletionError } from '../src/services/supabaseTaskService';
import type { AppViewId } from '../src/services/permissionService';
import * as fx from './fixtures';
import { installVietnameseValidation } from '../src/services/formValidation';

installVietnameseValidation();

const params = new URLSearchParams(window.location.search);
const role = (params.get('role') ?? 'owner') as fx.AuditRole;
const initialTab = (params.get('tab') ?? 'today') as AppViewId;
const initialLocation = params.get('location');
const gate = params.get('gate');

function AuditApp() {
  const [currentLocationId, setCurrentLocationId] = useState<string | null>(initialLocation);
  const [bookings, setBookings] = useState(fx.bookings);
  const [bookingPayments, setBookingPayments] = useState(fx.bookingPayments);
  const [tasks, setTasks] = useState(fx.tasks);
  const [spaces, setSpaces] = useState(fx.spaces);
  const [issues, setIssues] = useState(fx.maintenanceIssues);
  const currentUser = fx.people.find((p) => p.id === fx.AUDIT_ROLES[role]) ?? fx.people[0];
  // Mirror RLS: non-admins only receive rows of their assigned Locations.
  const isAdmin = currentUser.roles.some((r) => r === 'owner' || r === 'admin');
  const allowed = (locationId?: string) => isAdmin || (!!locationId && currentUser.assignedLocationIds.includes(locationId));
  const locations = fx.locations.filter((l) => allowed(l.id));

  const value = useMemo<AppContextType>(() => {
    const ok = async () => {};
    const success = async () => ({ success: true });
    return {
      organization: fx.organization, locations,
      spaces: spaces.filter((x) => allowed(x.locationId)), bookings: bookings.filter((x) => allowed(x.locationId)),
      bookingPayments: bookingPayments.filter((x) => allowed(x.locationId)),
      tasks: tasks.filter((x) => allowed(x.locationId)), people: fx.people, assets: fx.assets.filter((x) => allowed(x.locationId)),
      maintenanceIssues: issues.filter((x) => allowed(x.locationId)),
      activityLogs: fx.activityLogs.filter((x) => isAdmin || allowed(x.locationId)).slice(0, READ_DEFAULTS.activityPageSize),
      inventoryCategories: fx.inventoryCategories, inventoryItems: fx.inventoryItems,
      stockLocations: fx.stockLocations.filter((x) => allowed(x.locationId)),
      stockBalances: fx.stockBalances.filter((x) => allowed(x.locationId)),
      stockMovements: fx.stockMovements.filter((x) => allowed(x.locationId)),
      locationInventorySettings: fx.locationInventorySettings.filter((x) => allowed(x.locationId)),
      currentLocationId, currentUser, activeLocation: locations.find((l) => l.id === currentLocationId) ?? null,
      setCurrentLocationId,
      addLocation: ok, updateLocation: ok, addSpace: ok, updateSpace: ok,
      updateSpaceStatuses: async (id, operational, occupancy, housekeeping) => setSpaces((all) => all.map((s) => s.id !== id ? s : {
        ...s, operationalStatus: operational ?? s.operationalStatus, occupancyStatus: occupancy ?? s.occupancyStatus,
        housekeepingStatus: housekeeping ?? s.housekeepingStatus,
      })),
      createBooking: success, updateBooking: success,
      updateBookingStatus: async (id, status) => { setBookings((all) => all.map((b) => b.id === id ? { ...b, bookingStatus: status } : b)); return { success: true }; },
      recordBookingPayment: async (params) => {
        const booking = bookings.find((b) => b.id === params.bookingId);
        const nowIso = new Date().toISOString();
        const paymentId = `bp-${Date.now()}`;
        setBookingPayments((all) => [{
          id: paymentId,
          organizationId: fx.organization.id,
          bookingId: params.bookingId,
          locationId: booking?.locationId ?? 'l1',
          type: params.type,
          amount: params.amount,
          currency: booking?.pricing.currency ?? 'VND',
          method: params.method,
          referenceNo: params.referenceNo,
          note: params.note,
          receivedAt: params.receivedAt ?? nowIso,
          recordedByPersonId: currentUser.id,
          recordedByName: currentUser.name,
          createdAt: nowIso,
        }, ...all]);
        return paymentId;
      },
      addTask: ok, updateTask: async (task) => setTasks((all) => all.map((t) => t.id === task.id ? task : t)),
      toggleChecklistItem: async (taskId, itemId) => setTasks((all) => all.map((t) => t.id !== taskId ? t : {
        ...t, checklist: t.checklist.map((c) => c.id === itemId ? { ...c, completed: !c.completed } : c),
      })),
      // Mirror complete_task_with_operations: booking-originated tasks need a complete
      // checklist, and the provider surfaces the server message as-is.
      completeTask: async (taskId, note) => {
        const task = tasks.find((t) => t.id === taskId);
        const incomplete = task?.checklist.some((c) => !c.completed);
        if (task?.systemKey === 'booking_pre_arrival' && incomplete) throw new Error(localizeTaskCompletionError('pre-arrival preparation checklist is incomplete'));
        if (task?.systemKey === 'booking_post_checkout' && incomplete) throw new Error(localizeTaskCompletionError('booking turnover checklist is incomplete'));
        setTasks((all) => all.map((t) => t.id === taskId ? { ...t, status: 'completed', completionNote: note } : t));
      },
      addIssue: ok, updateIssueStatus: async (id, status) => setIssues((all) => all.map((i) => i.id === id ? { ...i, status } : i)),
      updateMaintenanceCost: async (id, cost) => setIssues((all) => all.map((i) => i.id === id ? { ...i, cost } : i)),
      addAsset: ok, updateAsset: ok, addPerson: ok, updatePerson: ok, provisionStaff: ok, resetStaffPassword: ok, deactivateStaff: ok,
      addInventoryCategory: ok, addInventoryItem: ok, updateInventoryItem: ok, addStockLocation: ok, updateStockLocation: ok,
      recordStockMovement: success, updateLocationInventorySetting: ok, logActivity: ok,
      bookingRange: { from: new Date(Date.now() - 30 * 86_400_000).toISOString(), to: new Date(Date.now() + 180 * 86_400_000).toISOString() },
      ensureBookingRange: ok, closedTaskDays: READ_DEFAULTS.closedTaskDays,
      closedTasksSince: new Date(Date.now() - 30 * 86_400_000).toISOString(),
      hasMoreActivity: true, loadMoreActivity: ok, hasMoreStockMovements: true, loadMoreStockMovements: ok,
      realtimeStatus: 'connected',
    };
  }, [bookings, bookingPayments, tasks, spaces, issues, currentLocationId, currentUser, locations]);

  return (
    <AppContext.Provider value={value}>
      <MainRouter initialTab={initialTab} />
    </AppContext.Provider>
  );
}

// Load every lazy screen chunk before the first render so screenshots never catch a loader.
void preloadViews().then(() => {
  createRoot(document.getElementById('root')!).render(
    <ErrorBoundary scope="app">
      {gate
        ? <AccessGate state={gate as never} error={gate === 'error' ? 'Không thể kết nối tới máy chủ.' : undefined} onRetry={async () => {}} />
        : <AuditApp />}
    </ErrorBoundary>,
  );
  document.documentElement.dataset.auditReady = 'true';
});
