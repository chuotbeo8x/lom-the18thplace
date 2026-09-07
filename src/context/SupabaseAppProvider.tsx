import React, { useCallback, useEffect, useMemo, useState } from 'react';
import type {
  ActivityLog,
  Asset,
  Booking,
  BookingStatus,
  InventoryCategory,
  InventoryItem,
  IssueStatus,
  Location,
  LocationInventorySetting,
  MaintenanceIssue,
  PaymentStatus,
  Person,
  Space,
  SpaceHousekeepingStatus,
  SpaceOccupancyStatus,
  SpaceOperationalStatus,
  StockLocation,
  Task,
} from '../types';
import type { RecordStockMovementParams } from '../repositories/types';
import { AppContext, type AppContextType } from './AppContext';
import { SupabaseBookingRepository } from '../repositories/supabase/SupabaseBookingRepository';
import { SupabaseLocationActions } from '../repositories/supabase/SupabaseLocationActions';
import { SupabaseSpaceActions } from '../repositories/supabase/SupabaseSpaceActions';
import { requireSupabase } from '../lib/supabase';
import {
  bootstrapFirstOrganization,
  loadSupabaseBootstrap,
  type SupabaseBootstrapData,
  type SupabaseBootstrapResult,
} from '../services/supabaseBootstrapService';
import { signInWithPassword, signOutSupabase, subscribeSupabaseAuth } from '../services/supabaseAuthService';
import { completeTaskWithOperations } from '../services/supabaseTaskService';
import { SupabaseInventoryService } from '../services/supabaseInventoryService';
import {
  createAsset,
  createInventoryCategory,
  createInventoryItem,
  createMaintenanceIssue,
  createPerson,
  createStockLocation,
  createTask,
  logActivity as logSupabaseActivity,
  setChecklistItemCompleted,
  setMaintenanceIssueStatus,
  updateAsset,
  updateInventoryItem,
  updatePerson,
  updateStockLocation,
  updateTask,
  upsertLocationInventorySetting,
} from '../services/supabaseOperationalActions';
import { hasCapabilityWithLocation } from '../services/permissionService';
import { validateBookingConflict, validateCheckInReadiness } from '../services/bookingService';

const bookingRepo = new SupabaseBookingRepository();
const locationActions = new SupabaseLocationActions();
const spaceActions = new SupabaseSpaceActions();

const REALTIME_TABLES = [
  'organizations',
  'organization_memberships',
  'membership_locations',
  'locations',
  'spaces',
  'people',
  'bookings',
  'space_reservations',
  'tasks',
  'task_checklist_items',
  'assets',
  'maintenance_issues',
  'inventory_categories',
  'inventory_items',
  'stock_locations',
  'location_inventory_settings',
  'stock_balances',
  'stock_movements',
  'activity_logs',
] as const;

type GateState = SupabaseBootstrapResult['state'] | 'loading' | 'error';

function AccessGate(props: {
  state: GateState;
  error?: string;
  onRetry: () => Promise<void>;
}) {
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [organizationName, setOrganizationName] = useState('The 18th Place');
  const [organizationCode, setOrganizationCode] = useState('the-18th-place');
  const [personName, setPersonName] = useState('');
  const [busy, setBusy] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);

  if (props.state === 'loading') {
    return <div className="min-h-screen grid place-items-center bg-slate-50 text-sm text-slate-500">Đang tải dữ liệu vận hành…</div>;
  }

  const run = async (action: () => Promise<void>) => {
    setBusy(true);
    setFormError(null);
    try {
      await action();
      await props.onRetry();
    } catch (error) {
      setFormError(error instanceof Error ? error.message : 'Thao tác thất bại.');
    } finally {
      setBusy(false);
    }
  };

  if (props.state === 'signed_out') {
    return (
      <div className="min-h-screen grid place-items-center bg-slate-50 p-6">
        <form
          className="w-full max-w-sm rounded-2xl border border-slate-200 bg-white p-6 shadow-sm"
          onSubmit={(event) => {
            event.preventDefault();
            void run(() => signInWithPassword(email, password));
          }}
        >
          <h1 className="text-lg font-bold text-slate-900">The 18th Place</h1>
          <p className="mt-1 text-sm text-slate-500">Đăng nhập để truy cập dữ liệu vận hành.</p>
          <label className="mt-5 block text-xs font-semibold text-slate-600">Email</label>
          <input className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm" type="email" value={email} onChange={(event) => setEmail(event.target.value)} required />
          <label className="mt-4 block text-xs font-semibold text-slate-600">Mật khẩu</label>
          <input className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm" type="password" value={password} onChange={(event) => setPassword(event.target.value)} required />
          {(formError || props.error) && <p className="mt-3 text-xs text-red-600">{formError || props.error}</p>}
          <button className="mt-5 w-full rounded-lg bg-blue-600 px-4 py-2 text-sm font-semibold text-white disabled:opacity-50" disabled={busy} type="submit">{busy ? 'Đang đăng nhập…' : 'Đăng nhập'}</button>
        </form>
      </div>
    );
  }

  if (props.state === 'needs_organization') {
    return (
      <div className="min-h-screen grid place-items-center bg-slate-50 p-6">
        <form
          className="w-full max-w-md rounded-2xl border border-slate-200 bg-white p-6 shadow-sm"
          onSubmit={(event) => {
            event.preventDefault();
            void run(() => bootstrapFirstOrganization({ organizationName, organizationCode, personName, personEmail: email || undefined }));
          }}
        >
          <h1 className="text-lg font-bold text-slate-900">Khởi tạo tổ chức đầu tiên</h1>
          <p className="mt-1 text-sm text-slate-500">Chỉ xuất hiện khi database chưa có Organization.</p>
          <label className="mt-5 block text-xs font-semibold text-slate-600">Tên tổ chức</label>
          <input className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm" value={organizationName} onChange={(event) => setOrganizationName(event.target.value)} required />
          <label className="mt-4 block text-xs font-semibold text-slate-600">Mã tổ chức</label>
          <input className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm" value={organizationCode} onChange={(event) => setOrganizationCode(event.target.value)} required />
          <label className="mt-4 block text-xs font-semibold text-slate-600">Tên của bạn</label>
          <input className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm" value={personName} onChange={(event) => setPersonName(event.target.value)} required />
          <label className="mt-4 block text-xs font-semibold text-slate-600">Email hồ sơ (tuỳ chọn)</label>
          <input className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm" type="email" value={email} onChange={(event) => setEmail(event.target.value)} />
          {(formError || props.error) && <p className="mt-3 text-xs text-red-600">{formError || props.error}</p>}
          <button className="mt-5 w-full rounded-lg bg-blue-600 px-4 py-2 text-sm font-semibold text-white disabled:opacity-50" disabled={busy} type="submit">{busy ? 'Đang khởi tạo…' : 'Khởi tạo'}</button>
        </form>
      </div>
    );
  }

  if (props.state === 'no_access') {
    return (
      <div className="min-h-screen grid place-items-center bg-slate-50 p-6 text-center">
        <div className="max-w-md rounded-2xl border border-slate-200 bg-white p-6 shadow-sm">
          <h1 className="text-lg font-bold text-slate-900">Tài khoản chưa có quyền truy cập</h1>
          <p className="mt-2 text-sm text-slate-500">Tài khoản đã đăng nhập nhưng chưa có membership hợp lệ hoặc lời mời phù hợp.</p>
          {(formError || props.error) && <p className="mt-3 text-xs text-red-600">{formError || props.error}</p>}
          <button className="mt-5 rounded-lg border border-slate-300 px-4 py-2 text-sm font-semibold text-slate-700" disabled={busy} onClick={() => void run(signOutSupabase)}>Đăng xuất</button>
        </div>
      </div>
    );
  }

  return (
    <div className="min-h-screen grid place-items-center bg-slate-50 p-6 text-center">
      <div className="max-w-md rounded-2xl border border-red-200 bg-white p-6 shadow-sm">
        <h1 className="text-lg font-bold text-slate-900">Không thể tải dữ liệu</h1>
        <p className="mt-2 text-sm text-red-600">{props.error || 'Lỗi không xác định.'}</p>
        <button className="mt-5 rounded-lg bg-slate-900 px-4 py-2 text-sm font-semibold text-white" onClick={() => void props.onRetry()}>Thử lại</button>
      </div>
    </div>
  );
}

export const SupabaseAppProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [gateState, setGateState] = useState<GateState>('loading');
  const [error, setError] = useState<string>();
  const [data, setData] = useState<SupabaseBootstrapData | null>(null);
  const [currentLocationId, setCurrentLocationId] = useState<string | null>(null);

  const refresh = useCallback(async () => {
    try {
      const result = await loadSupabaseBootstrap();
      setGateState(result.state);
      setError(undefined);
      if (result.state === 'ready' && result.data) {
        setData(result.data);
        setCurrentLocationId((current) => current && result.data!.locations.some((location) => location.id === current) ? current : null);
      } else {
        setData(null);
      }
    } catch (refreshError) {
      setData(null);
      setGateState('error');
      setError(refreshError instanceof Error ? refreshError.message : 'Không thể tải dữ liệu Supabase.');
    }
  }, []);

  useEffect(() => {
    void refresh();
    return subscribeSupabaseAuth(() => {
      void refresh();
    });
  }, [refresh]);

  useEffect(() => {
    if (gateState !== 'ready' || !data) return;
    const client = requireSupabase();
    let refreshTimer: ReturnType<typeof setTimeout> | undefined;
    const scheduleRefresh = () => {
      if (refreshTimer) clearTimeout(refreshTimer);
      refreshTimer = setTimeout(() => void refresh(), 80);
    };

    let channel = client.channel(`lom-operational-${data.organization.id}`);
    for (const table of REALTIME_TABLES) {
      channel = channel.on('postgres_changes', { event: '*', schema: 'public', table }, scheduleRefresh);
    }
    channel.subscribe();

    return () => {
      if (refreshTimer) clearTimeout(refreshTimer);
      void client.removeChannel(channel);
    };
  }, [data?.organization.id, gateState, refresh]);

  const currentUser = useMemo<Person | null>(() => {
    if (!data) return null;
    const canonical = data.person ?? data.people.find((person) => person.id === data.membership.personId);
    if (canonical) return canonical;
    return {
      id: data.membership.personId || data.userId,
      organizationId: data.organization.id,
      name: 'Current user',
      phone: '',
      email: '',
      status: 'active',
      assignedLocationIds: data.membership.assignedLocationIds,
      roles: data.membership.roles,
      capabilities: data.membership.capabilities,
      createdAt: data.membership.createdAt,
      updatedAt: data.membership.updatedAt,
    };
  }, [data]);

  if (gateState !== 'ready' || !data || !currentUser) {
    return <AccessGate state={gateState} error={error} onRetry={refresh} />;
  }

  const activeLocation = data.locations.find((location) => location.id === currentLocationId) ?? null;

  const logActivity: AppContextType['logActivity'] = async (entityType, entityId, action, description, locationId) => {
    await logSupabaseActivity({
      organizationId: data.organization.id,
      locationId: locationId || currentLocationId || undefined,
      entityType,
      entityId,
      action,
      description,
    });
  };

  const addLocation: AppContextType['addLocation'] = async (location) => {
    const created = await locationActions.create({ ...location, organizationId: data.organization.id });
    await logActivity('location', created.id, 'LOCATION_CREATED', `Created location ${created.name}`, created.id);
    await refresh();
  };

  const updateLocationAction: AppContextType['updateLocation'] = async (location) => {
    const updated = await locationActions.update(location);
    await logActivity('location', updated.id, 'LOCATION_UPDATED', `Updated location details for ${updated.name}`, updated.id);
    await refresh();
  };

  const addSpace: AppContextType['addSpace'] = async (space) => {
    const created = await spaceActions.create(space);
    await logActivity('space', created.id, 'SPACE_CREATED', `Added space ${created.name} to location`, created.locationId);
    await refresh();
  };

  const updateSpaceAction: AppContextType['updateSpace'] = async (space) => {
    const updated = await spaceActions.update(space);
    await logActivity('space', updated.id, 'SPACE_UPDATED', `Updated space ${updated.name}`, updated.locationId);
    await refresh();
  };

  const updateSpaceStatuses: AppContextType['updateSpaceStatuses'] = async (spaceId, operational, occupancy, housekeeping) => {
    const target = data.spaces.find((space) => space.id === spaceId);
    if (!target) return;
    await updateSpaceAction({
      ...target,
      operationalStatus: operational ?? target.operationalStatus,
      occupancyStatus: occupancy ?? target.occupancyStatus,
      housekeepingStatus: housekeeping ?? target.housekeepingStatus,
    });
  };

  const createBooking: AppContextType['createBooking'] = async (bookingData) => {
    if (!hasCapabilityWithLocation(currentUser, 'manageBookings', bookingData.locationId)) {
      return { success: false, error: 'Tài khoản hiện tại không có quyền tạo đơn đặt phòng tại cơ sở này.' };
    }
    if (!bookingData.customer?.name?.trim()) return { success: false, error: 'Họ và tên khách hàng là bắt buộc.' };
    if (!bookingData.spaceIds?.length) return { success: false, error: 'Vui lòng chọn ít nhất một không gian hoặc phòng.' };
    if (bookingData.guestCount <= 0) return { success: false, error: 'Số lượng khách phải lớn hơn 0.' };
    if (new Date(bookingData.startDateTime).getTime() >= new Date(bookingData.endDateTime).getTime()) return { success: false, error: 'Thời gian nhận phòng phải trước thời gian trả phòng.' };

    const advisoryConflict = validateBookingConflict(bookingData, data.bookings, data.maintenanceIssues);
    if (advisoryConflict.hasConflict) return { success: false, error: advisoryConflict.reason };

    const result = await bookingRepo.createWithConcurrencyCheck(bookingData);
    if (result.success) await refresh();
    return result;
  };

  const updateBookingAction: AppContextType['updateBooking'] = async (booking) => {
    if (!hasCapabilityWithLocation(currentUser, 'manageBookings', booking.locationId)) {
      return { success: false, error: 'Tài khoản hiện tại không có quyền cập nhật đơn đặt phòng tại cơ sở này.' };
    }
    if (booking.guestCount <= 0) return { success: false, error: 'Số lượng khách phải lớn hơn 0.' };
    if (new Date(booking.startDateTime).getTime() >= new Date(booking.endDateTime).getTime()) return { success: false, error: 'Thời gian nhận phòng phải trước thời gian trả phòng.' };
    const advisoryConflict = validateBookingConflict(booking, data.bookings, data.maintenanceIssues);
    if (advisoryConflict.hasConflict) return { success: false, error: advisoryConflict.reason };

    const result = await bookingRepo.updateWithConcurrencyCheck(booking);
    if (result.success) {
      await logActivity('booking', booking.id, 'BOOKING_UPDATED', `Cập nhật chi tiết đơn đặt phòng #${booking.id}`, booking.locationId);
      await refresh();
    }
    return result;
  };

  const updateBookingStatus: AppContextType['updateBookingStatus'] = async (bookingId, newStatus, _paymentStatus) => {
    const booking = data.bookings.find((item) => item.id === bookingId);
    if (!booking) return { success: false, error: 'Không tìm thấy đơn đặt phòng.' };
    if (!hasCapabilityWithLocation(currentUser, 'manageBookings', booking.locationId)) {
      return { success: false, error: 'Tài khoản hiện tại không có quyền thực hiện thao tác này.' };
    }

    let warnings: string[] = [];
    if (newStatus === 'checked_in') {
      const readiness = validateCheckInReadiness(booking, data.spaces);
      warnings = readiness.warnings;
      if (!readiness.canCheckIn) return { success: false, error: readiness.blockers.join('; ') };
    }

    const result = await bookingRepo.updateStatus(bookingId, newStatus, booking.locationId);
    if (!result.success) return result;
    await refresh();
    return { success: true, warnings };
  };

  const addTask: AppContextType['addTask'] = async (task) => {
    const id = await createTask({ ...task, organizationId: data.organization.id });
    await logActivity('task', id, 'TASK_CREATED', `Created task: "${task.title}"`, task.locationId);
    await refresh();
  };

  const updateTaskAction: AppContextType['updateTask'] = async (task) => {
    await updateTask(task);
    await logActivity('task', task.id, 'TASK_UPDATED', `Updated task: "${task.title}"`, task.locationId);
    await refresh();
  };

  const toggleChecklistItem: AppContextType['toggleChecklistItem'] = async (taskId, checklistItemId) => {
    const task = data.tasks.find((item) => item.id === taskId);
    const item = task?.checklist.find((checklistItem) => checklistItem.id === checklistItemId);
    if (!item) return;
    await setChecklistItemCompleted(checklistItemId, !item.completed);
    await refresh();
  };

  const completeTask: AppContextType['completeTask'] = async (taskId, note) => {
    const result = await completeTaskWithOperations(taskId, note);
    if (!result.success) throw new Error(result.error || 'Không thể hoàn thành công việc.');
    await refresh();
  };

  const addIssue: AppContextType['addIssue'] = async (issue) => {
    await createMaintenanceIssue({ ...issue, organizationId: data.organization.id });
    await refresh();
  };

  const updateIssueStatus: AppContextType['updateIssueStatus'] = async (issueId, status, resolution) => {
    const target = data.maintenanceIssues.find((issue) => issue.id === issueId);
    await setMaintenanceIssueStatus(issueId, status, resolution);
    if (target) await logActivity('issue', issueId, 'ISSUE_STATUS_CHANGED', `Changed maintenance issue status to ${status.toUpperCase()}`, target.locationId);
    await refresh();
  };

  const addAssetAction: AppContextType['addAsset'] = async (asset) => {
    const id = await createAsset({ ...asset, organizationId: data.organization.id });
    await logActivity('asset', id, 'ASSET_CREATED', `Đăng ký tài sản ${asset.name} (${asset.code})`, asset.locationId);
    await refresh();
  };

  const updateAssetAction: AppContextType['updateAsset'] = async (asset) => {
    await updateAsset(asset);
    await logActivity('asset', asset.id, 'ASSET_UPDATED', `Cập nhật tài sản ${asset.name}`, asset.locationId);
    await refresh();
  };

  const addPersonAction: AppContextType['addPerson'] = async (person) => {
    const id = await createPerson({ ...person, organizationId: data.organization.id });
    await logActivity('person', id, 'PERSON_ADDED', `Added personnel ${person.name}`);
    await refresh();
  };

  const updatePersonAction: AppContextType['updatePerson'] = async (person) => {
    await updatePerson(person);
    await logActivity('person', person.id, 'PERSON_UPDATED', `Updated profile/roles for ${person.name}`);
    await refresh();
  };

  const addInventoryCategory: AppContextType['addInventoryCategory'] = async (category) => {
    const id = await createInventoryCategory({ ...category, organizationId: data.organization.id });
    await logActivity('inventory', id, 'INVENTORY_CATEGORY_CREATED', `Tạo danh mục vật tư "${category.name}"`);
    await refresh();
  };

  const addInventoryItem: AppContextType['addInventoryItem'] = async (item) => {
    const id = await createInventoryItem({ ...item, organizationId: data.organization.id });
    await logActivity('inventory', id, 'INVENTORY_ITEM_CREATED', `Tạo vật tư tiêu hao "${item.name}" (${item.code})`);
    await refresh();
  };

  const updateInventoryItemAction: AppContextType['updateInventoryItem'] = async (item) => {
    await updateInventoryItem(item);
    await logActivity('inventory', item.id, 'INVENTORY_ITEM_UPDATED', `Cập nhật thông tin vật tư "${item.name}"`);
    await refresh();
  };

  const addStockLocation: AppContextType['addStockLocation'] = async (location) => {
    const id = await createStockLocation({ ...location, organizationId: data.organization.id });
    await logActivity('inventory', id, 'STOCK_LOCATION_CREATED', `Tạo kho/vị trí lưu trữ "${location.name}"`, location.locationId);
    await refresh();
  };

  const updateStockLocationAction: AppContextType['updateStockLocation'] = async (location) => {
    await updateStockLocation(location);
    await logActivity('inventory', location.id, 'STOCK_LOCATION_UPDATED', `Cập nhật kho/vị trí "${location.name}"`, location.locationId);
    await refresh();
  };

  const recordStockMovement: AppContextType['recordStockMovement'] = async (params) => {
    const fullParams: RecordStockMovementParams = {
      ...params,
      organizationId: data.organization.id,
      performedBy: currentUser.id,
      actorName: currentUser.name,
    };
    const result = await SupabaseInventoryService.recordStockMovement(fullParams);
    if (result.success) await refresh();
    return result;
  };

  const updateLocationInventorySetting: AppContextType['updateLocationInventorySetting'] = async (setting) => {
    await upsertLocationInventorySetting({ ...setting, organizationId: data.organization.id });
    await logActivity('inventory', setting.inventoryItemId, 'INVENTORY_SETTING_UPDATED', 'Cập nhật cấu hình định mức tồn kho cho địa điểm', setting.locationId);
    await refresh();
  };

  const value: AppContextType = {
    organization: data.organization,
    locations: data.locations,
    spaces: data.spaces,
    bookings: data.bookings,
    tasks: data.tasks,
    people: data.people,
    assets: data.assets,
    maintenanceIssues: data.maintenanceIssues,
    activityLogs: data.activityLogs,
    inventoryCategories: data.inventoryCategories,
    inventoryItems: data.inventoryItems,
    stockLocations: data.stockLocations,
    stockBalances: data.stockBalances,
    stockMovements: data.stockMovements,
    locationInventorySettings: data.locationInventorySettings,
    currentLocationId,
    currentUser,
    activeLocation,
    setCurrentLocationId,
    setCurrentUserId: () => {},
    resetToDemoData: refresh,
    addLocation,
    updateLocation: updateLocationAction,
    addSpace,
    updateSpace: updateSpaceAction,
    updateSpaceStatuses,
    createBooking,
    updateBooking: updateBookingAction,
    updateBookingStatus,
    addTask,
    updateTask: updateTaskAction,
    toggleChecklistItem,
    completeTask,
    addIssue,
    updateIssueStatus,
    addAsset: addAssetAction,
    updateAsset: updateAssetAction,
    addPerson: addPersonAction,
    updatePerson: updatePersonAction,
    addInventoryCategory,
    addInventoryItem,
    updateInventoryItem: updateInventoryItemAction,
    addStockLocation,
    updateStockLocation: updateStockLocationAction,
    recordStockMovement,
    updateLocationInventorySetting,
    logActivity,
  };

  return <AppContext.Provider value={value}>{children}</AppContext.Provider>;
};
