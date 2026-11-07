import { changeOwnPassword, staffAccount } from '../services/staffAccountService';
import { createBootstrapRefresh } from '../services/bootstrapRefresh';
import React, { useCallback, useEffect, useMemo, useState, useRef } from 'react';
import { Eye, EyeOff } from 'lucide-react';
import { localizeAuthError } from '../services/authMessages';
import type { Person } from '../types';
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
import {
  signInWithPassword,
  signOutSupabase,
  subscribeSupabaseAuth,
} from '../services/supabaseAuthService';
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
import { validateBookingConflict } from '../services/bookingService';
import {
  DATA_SLICES,
  READ_DEFAULTS,
  REALTIME_TABLES,
  defaultReadExtent,
  extendBookingRange,
  resolveReadOptions,
  type ReadExtent,
  mergeRefreshScopes,
  refreshScopeForTable,
  type DataSlice,
  type RefreshScope,
} from '../services/dataSlices';
import { loadDataSlices } from '../services/dataSliceLoader';

const bookingRepository = new SupabaseBookingRepository();
const locationActions = new SupabaseLocationActions();
const spaceActions = new SupabaseSpaceActions();

// Who the loaded data belongs to. Data loaded for one identity is never merged into another.
const identityKey = (value: SupabaseBootstrapData) => JSON.stringify([
  value.userId,
  value.organization.id,
  value.membership.id,
  [...value.membership.roles].sort(),
  [...value.membership.assignedLocationIds].sort(),
]);

type SliceVersions = Record<DataSlice, number>;
const freshVersions = (version: number) =>
  Object.fromEntries(DATA_SLICES.map((slice) => [slice, version])) as SliceVersions;

type GateState = SupabaseBootstrapResult['state'] | 'loading' | 'error';

interface AccessGateProps {
  state: GateState;
  error?: string;
  onRetry: () => Promise<void>;
}

const fieldClass = 'mt-1 min-h-11 w-full rounded-lg border border-slate-300 px-3 py-2 text-base sm:text-sm';
const labelClass = 'mt-4 block text-xs font-semibold text-slate-600';

function GateLogo() {
  return <img src="/logo.svg" alt="The 18th Place" className="mx-auto mb-4 h-16 w-16 object-contain" />;
}

/** Password input with a show/hide toggle, so staff can check what they typed on a phone. */
function PasswordField({ id, label, value, onChange, autoComplete, minLength }: {
  id: string; label: string; value: string; onChange: (value: string) => void; autoComplete: string; minLength?: number;
}) {
  const [visible, setVisible] = useState(false);
  return (
    <>
      <label htmlFor={id} className={labelClass}>{label}</label>
      <div className="relative">
        <input id={id} className={`${fieldClass} pr-12`} type={visible ? 'text' : 'password'} autoComplete={autoComplete}
          minLength={minLength} maxLength={128} value={value} onChange={(event) => onChange(event.target.value)} required />
        <button type="button" onClick={() => setVisible((v) => !v)} aria-pressed={visible}
          aria-label={visible ? 'Ẩn mật khẩu' : 'Hiện mật khẩu'}
          className="absolute right-0 top-1 flex min-h-11 min-w-11 items-center justify-center rounded-lg text-slate-500 hover:text-slate-800">
          {visible ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
        </button>
      </div>
    </>
  );
}

export function AccessGate({ state, error, onRetry }: AccessGateProps) {
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [organizationName, setOrganizationName] = useState('The 18th Place');
  const [organizationCode, setOrganizationCode] = useState('the-18th-place');
  const [personName, setPersonName] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [busy, setBusy] = useState(false);
  const [formError, setFormError] = useState<string>();

  const run = async (action: () => Promise<void>) => {
    setBusy(true);
    setFormError(undefined);
    try {
      await action();
      await onRetry();
    } catch (actionError) {
      setFormError(actionError instanceof Error ? localizeAuthError(actionError.message) : 'Thao tác thất bại.');
    } finally {
      setBusy(false);
    }
  };

  if (state === 'loading') {
    return (
      <div className="min-h-screen grid place-items-center bg-slate-50 text-sm text-slate-500">
        Đang tải dữ liệu vận hành…
      </div>
    );
  }

  if (state === 'signed_out') {
    return (
      <div className="min-h-screen grid place-items-center bg-slate-50 p-6">
        <form
          className="w-full max-w-sm rounded-2xl border border-slate-200 bg-white p-6 shadow-sm"
          onSubmit={(event) => {
            event.preventDefault();
            void run(() => signInWithPassword(email, password));
          }}
        >
          <GateLogo />
          <h1 className="text-center text-lg font-bold text-slate-900">The 18th Place</h1>
          <p className="mt-1 text-center text-sm text-slate-500">Đăng nhập để truy cập dữ liệu vận hành.</p>
          <label htmlFor="supabase-app-provider-field-1" className={labelClass}>Email</label>
          <input id="supabase-app-provider-field-1" className={fieldClass} type="email" autoComplete="username" inputMode="email" value={email} onChange={(event) => setEmail(event.target.value)} required />
          <PasswordField id="supabase-app-provider-field-2" label="Mật khẩu" value={password} onChange={setPassword} autoComplete="current-password" />
          {(formError || error) && <p role="alert" className="mt-3 text-sm text-red-600">{formError || error}</p>}
          <button className="mt-5 min-h-11 w-full rounded-lg bg-blue-600 px-4 py-2 text-sm font-semibold text-white disabled:opacity-50" disabled={busy} type="submit">
            {busy ? 'Đang đăng nhập…' : 'Đăng nhập'}
          </button>
          <p className="mt-4 text-center text-xs text-slate-500">Quên mật khẩu? Liên hệ quản lý cơ sở để được cấp mật khẩu tạm mới.</p>
        </form>
      </div>
    );
  }

  if (state === 'password_change_required') {
    const tooShort = newPassword.length < 12;
    const mismatch = confirmPassword.length > 0 && newPassword !== confirmPassword;
    return (
      <div className="min-h-screen grid place-items-center bg-slate-50 p-6">
        <form
          className="w-full max-w-sm rounded-2xl border border-slate-200 bg-white p-6 shadow-sm"
          onSubmit={(event) => {
            event.preventDefault();
            if (tooShort || newPassword !== confirmPassword) return;
            void run(async () => {
              await changeOwnPassword(newPassword);
              setNewPassword('');
              setConfirmPassword('');
            });
          }}
        >
          <GateLogo />
          <h1 className="text-lg font-bold text-slate-900">Đổi mật khẩu</h1>
          <p className="mt-1 text-sm text-slate-500">
            Tài khoản của bạn đang dùng mật khẩu tạm do quản lý cấp. Hãy đặt mật khẩu riêng trước khi tiếp tục.
          </p>
          <PasswordField id="supabase-app-provider-field-3" label="Mật khẩu mới (ít nhất 12 ký tự)" value={newPassword} onChange={setNewPassword} autoComplete="new-password" minLength={12} />
          <PasswordField id="supabase-app-provider-field-4" label="Nhập lại mật khẩu mới" value={confirmPassword} onChange={setConfirmPassword} autoComplete="new-password" minLength={12} />
          {mismatch && <p className="mt-3 text-sm text-red-600">Hai mật khẩu chưa khớp.</p>}
          {(formError || error) && <p role="alert" className="mt-3 text-xs text-red-600">{formError || error}</p>}
          <button className="mt-5 min-h-11 w-full rounded-lg bg-blue-600 px-4 py-2 text-sm font-semibold text-white disabled:opacity-50"
            disabled={busy || tooShort || newPassword !== confirmPassword} type="submit">
            {busy ? 'Đang lưu…' : 'Đổi mật khẩu và tiếp tục'}
          </button>
          <button type="button" className="mt-3 min-h-11 w-full rounded-lg border border-slate-300 px-4 py-2 text-sm font-semibold text-slate-700 disabled:opacity-50"
            disabled={busy} onClick={() => void run(signOutSupabase)}>
            Đăng xuất
          </button>
        </form>
      </div>
    );
  }

  if (state === 'needs_organization') {
    return (
      <div className="min-h-screen grid place-items-center bg-slate-50 p-6">
        <form
          className="w-full max-w-md rounded-2xl border border-slate-200 bg-white p-6 shadow-sm"
          onSubmit={(event) => {
            event.preventDefault();
            void run(() => bootstrapFirstOrganization({
              organizationName,
              organizationCode,
              personName,
              personEmail: email || undefined,
            }));
          }}
        >
          <h1 className="text-lg font-bold text-slate-900">Khởi tạo tổ chức đầu tiên</h1>
          <p className="mt-1 text-sm text-slate-500">Tạo dữ liệu gốc cho hệ thống vận hành.</p>
          <label htmlFor="supabase-app-provider-field-5" className={labelClass}>Tên tổ chức</label>
          <input id="supabase-app-provider-field-5" className={fieldClass} value={organizationName} onChange={(event) => setOrganizationName(event.target.value)} required />
          <label htmlFor="supabase-app-provider-field-6" className={labelClass}>Mã tổ chức</label>
          <input id="supabase-app-provider-field-6" className={fieldClass} value={organizationCode} onChange={(event) => setOrganizationCode(event.target.value)} required />
          <label htmlFor="supabase-app-provider-field-7" className={labelClass}>Tên của bạn</label>
          <input id="supabase-app-provider-field-7" className={fieldClass} value={personName} onChange={(event) => setPersonName(event.target.value)} required />
          <label htmlFor="supabase-app-provider-field-8" className={labelClass}>Email hồ sơ</label>
          <input id="supabase-app-provider-field-8" className={fieldClass} type="email" value={email} onChange={(event) => setEmail(event.target.value)} />
          {(formError || error) && <p className="mt-3 text-xs text-red-600">{formError || error}</p>}
          <button className="mt-5 w-full rounded-lg bg-blue-600 px-4 py-2 text-sm font-semibold text-white disabled:opacity-50" disabled={busy} type="submit">
            {busy ? 'Đang khởi tạo…' : 'Khởi tạo'}
          </button>
        </form>
      </div>
    );
  }

  if (state === 'no_access') {
    return (
      <div className="min-h-screen grid place-items-center bg-slate-50 p-6 text-center">
        <div className="max-w-md rounded-2xl border border-slate-200 bg-white p-6 shadow-sm">
          <h1 className="text-lg font-bold text-slate-900">Tài khoản chưa có quyền truy cập</h1>
          <p className="mt-2 text-sm text-slate-500">Tài khoản chưa có membership hợp lệ hoặc lời mời phù hợp.</p>
          {(formError || error) && <p className="mt-3 text-xs text-red-600">{formError || error}</p>}
          <button className="mt-5 rounded-lg border border-slate-300 px-4 py-2 text-sm font-semibold text-slate-700" disabled={busy} onClick={() => void run(signOutSupabase)}>
            Đăng xuất
          </button>
        </div>
      </div>
    );
  }

  return (
    <div className="min-h-screen grid place-items-center bg-slate-50 p-6 text-center">
      <div className="max-w-md rounded-2xl border border-red-200 bg-white p-6 shadow-sm">
        <h1 className="text-lg font-bold text-slate-900">Không thể tải dữ liệu</h1>
        <p className="mt-2 text-sm text-red-600">{error || 'Lỗi không xác định.'}</p>
        <button className="mt-5 rounded-lg bg-slate-900 px-4 py-2 text-sm font-semibold text-white" onClick={() => void onRetry()}>
          Thử lại
        </button>
      </div>
    </div>
  );
}

export const SupabaseAppProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [gateState, setGateState] = useState<GateState>('loading');
  const [error, setError] = useState<string>();
  const [data, setData] = useState<SupabaseBootstrapData | null>(null);
  const [currentLocationId, setCurrentLocationId] = useState<string | null>(null);

  const refreshRef = useRef<ReturnType<typeof createBootstrapRefresh<{ result: SupabaseBootstrapResult; startedAt: number }>> | null>(null);
  const refresh = useCallback(async () => { await refreshRef.current?.refresh(); }, []);

  // Every read (full or slice) takes a sequence number when it starts. A slice keeps
  // the number of the read that produced it, so an older read that finishes later
  // can never overwrite newer data, whichever kind of read it was.
  const readSequenceRef = useRef(0);
  const sliceVersionsRef = useRef<SliceVersions>(freshVersions(0));
  const dataRef = useRef<SupabaseBootstrapData | null>(null);
  dataRef.current = data;

  // History the user has asked for beyond READ_DEFAULTS. Kept in state (for render)
  // and mirrored in a ref (for reads started from callbacks). Reset per identity.
  const [readExtent, setReadExtentState] = useState<ReadExtent>(defaultReadExtent);
  const readExtentRef = useRef(readExtent);
  const setReadExtent = useCallback((extent: ReadExtent) => {
    readExtentRef.current = extent;
    setReadExtentState(extent);
  }, []);

  const refreshSlices = useCallback(async (slices: DataSlice[]) => {
    const snapshot = dataRef.current;
    if (!snapshot || slices.length === 0) return;
    const identity = identityKey(snapshot);
    const startedAt = ++readSequenceRef.current;
    let patch: Awaited<ReturnType<typeof loadDataSlices>>;
    try {
      patch = await loadDataSlices(snapshot.organization.id, slices, resolveReadOptions(readExtentRef.current));
    } catch {
      // A failed partial read falls back to the canonical full read and its error handling.
      await refresh();
      return;
    }
    // Claim the slices this read is newest for before queueing the update, so the
    // updater stays pure (StrictMode may run it twice). Updates apply in queue order,
    // so a later full commit sees these claims and keeps the newer slices.
    const versions = sliceVersionsRef.current;
    const newer = slices.filter((slice) => startedAt > versions[slice]);
    if (newer.length === 0) return;
    for (const slice of newer) versions[slice] = startedAt;
    setData((current) => {
      if (!current || identityKey(current) !== identity) return current;
      let next = current;
      for (const slice of newer) next = { ...next, [slice]: patch[slice] };
      return next;
    });
  }, [refresh]);

  useEffect(() => {
    const controller = createBootstrapRefresh(async () => {
      const startedAt = ++readSequenceRef.current;
      return { result: await loadSupabaseBootstrap(resolveReadOptions(readExtentRef.current)), startedAt };
    }, ({ result, startedAt }) => {
      setGateState(result.state);
      setError(undefined);
      setData((current) => {
        const loaded = result.state === 'ready' ? result.data ?? null : null;
        if (!loaded) return null;
        if (!current || identityKey(current) !== identityKey(loaded)) {
          sliceVersionsRef.current = freshVersions(startedAt);
          return loaded;
        }
        // Keep any slice that a newer partial read already replaced.
        const versions = sliceVersionsRef.current;
        let merged = loaded;
        for (const slice of DATA_SLICES) {
          if (versions[slice] > startedAt) merged = { ...merged, [slice]: current[slice] };
          else versions[slice] = startedAt;
        }
        return merged;
      });
      setCurrentLocationId(current => result.state === 'ready' && result.data?.locations.some(l => l.id === current) ? current : null);
    }, (failure) => {
      setData(null);
      setCurrentLocationId(null);
      setGateState('error');
      setError(failure instanceof Error ? failure.message : 'Không thể tải dữ liệu Supabase.');
    });
    refreshRef.current = controller;
    let timer: ReturnType<typeof setTimeout> | undefined;
    let userId: string | null | undefined;
    let unsubscribe = () => {};
    try { unsubscribe = subscribeSupabaseAuth((event, state) => {
      if (state.user?.id !== userId || event === 'SIGNED_OUT') {
        controller.invalidate();
        // A different account starts from the default history bounds.
        readExtentRef.current = defaultReadExtent();
        setReadExtentState(readExtentRef.current);
        setData(null);
        setCurrentLocationId(null);
        setGateState(state.user ? 'loading' : 'signed_out');
      }
      userId = state.user?.id;
      if (timer) clearTimeout(timer);
      // Leave the Supabase auth callback before calling its client again.
      timer = setTimeout(() => void controller.refresh(), 0);
    }); } catch { void controller.refresh(); }
    return () => {
      controller.stop();
      if (timer) clearTimeout(timer);
      unsubscribe();
      refreshRef.current = null;
    };
  }, []);

  // RLS may suppress the very event that revokes access. Revalidate the small
  // membership snapshot on focus and periodically while this tab is visible.
  useEffect(() => {
    if (gateState !== 'ready' || !data) return;
    let active = true;
    let checking = false;
    const expected = JSON.stringify({ roles: data.membership.roles, locations: [...data.membership.assignedLocationIds].sort() });
    const check = async () => {
      if (checking || document.visibilityState === 'hidden') return;
      checking = true;
      try {
        const { data: member, error: accessError } = await requireSupabase().from('organization_memberships')
          .select('roles,membership_locations(location_id)').eq('id', data.membership.id)
          .eq('user_id', data.userId).eq('status', 'active').maybeSingle();
        if (!active) return;
        const actual = member && JSON.stringify({ roles: member.roles, locations: (member.membership_locations ?? []).map((l: { location_id: string }) => l.location_id).sort() });
        if (accessError || !member || actual !== expected) {
          refreshRef.current?.invalidate();
          setData(null);
          setCurrentLocationId(null);
          setGateState('loading');
          await refresh();
        }
      } finally { checking = false; }
    };
    const tick = () => { void check().catch(() => {
      if (active) { refreshRef.current?.invalidate(); setData(null); setGateState('error'); }
    }); };
    const timer = setInterval(tick, 30000);
    window.addEventListener('focus', tick);
    document.addEventListener('visibilitychange', tick);
    return () => { active = false; clearInterval(timer); window.removeEventListener('focus', tick); document.removeEventListener('visibilitychange', tick); };
  }, [data?.userId, data?.membership.id, JSON.stringify(data?.membership.roles), JSON.stringify(data?.membership.assignedLocationIds), gateState, refresh]);

  useEffect(() => {
    if (gateState !== 'ready' || !data) return;

    const client = requireSupabase();
    let refreshTimer: ReturnType<typeof setTimeout> | undefined;
    let pending: RefreshScope | null = null;
    // Realtime is an invalidation signal. Coalesce a burst for 80ms, then re-read only
    // the datasets the changed tables can affect; identity/authority tables re-read all.
    const scheduleRefresh = (table: string) => {
      pending = mergeRefreshScopes(pending, refreshScopeForTable(table));
      if (refreshTimer) clearTimeout(refreshTimer);
      refreshTimer = setTimeout(() => {
        const scope = pending;
        pending = null;
        if (scope === 'all') void refresh();
        else if (scope) void refreshSlices(scope);
      }, 80);
    };

    let channel = client.channel(`lom-operational-${data.organization.id}`);
    for (const table of REALTIME_TABLES) {
      channel = channel.on('postgres_changes', { event: '*', schema: 'public', table }, () => scheduleRefresh(table));
    }
    channel.subscribe();

    return () => {
      if (refreshTimer) clearTimeout(refreshTimer);
      void client.removeChannel(channel);
    };
  }, [data?.organization.id, data?.userId, gateState, refresh, refreshSlices]);

  const currentUser = useMemo<Person | null>(() => {
    if (!data) return null;
    const person = data.person ?? data.people.find((candidate) => candidate.id === data.membership.personId);
    if (person) return person;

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

  const readOptions = resolveReadOptions(readExtent);
  const ensureBookingRange: NonNullable<AppContextType['ensureBookingRange']> = async (from, to) => {
    const current = resolveReadOptions(readExtentRef.current);
    const extended = extendBookingRange(readExtentRef.current, current, from, to);
    if (!extended) return;
    setReadExtent(extended);
    await refreshSlices(['bookings']);
  };
  const loadMoreActivity = async () => {
    setReadExtent({ ...readExtentRef.current, activityLimit: readExtentRef.current.activityLimit + READ_DEFAULTS.activityPageSize });
    await refreshSlices(['activityLogs']);
  };
  const loadMoreStockMovements = async () => {
    setReadExtent({ ...readExtentRef.current, stockMovementLimit: readExtentRef.current.stockMovementLimit + READ_DEFAULTS.stockMovementPageSize });
    await refreshSlices(['stockMovements']);
  };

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

  const updateLocation: AppContextType['updateLocation'] = async (location) => {
    const updated = await locationActions.update(location);
    await logActivity('location', updated.id, 'LOCATION_UPDATED', `Updated location details for ${updated.name}`, updated.id);
    await refresh();
  };

  const addSpace: AppContextType['addSpace'] = async (space) => {
    const created = await spaceActions.create(space);
    await logActivity('space', created.id, 'SPACE_CREATED', `Added space ${created.name}`, created.locationId);
    await refresh();
  };

  const updateSpace: AppContextType['updateSpace'] = async (space) => {
    const updated = await spaceActions.update(space);
    await logActivity('space', updated.id, 'SPACE_UPDATED', `Updated space ${updated.name}`, updated.locationId);
    await refresh();
  };

  const updateSpaceStatuses: AppContextType['updateSpaceStatuses'] = async (spaceId, operational, occupancy, housekeeping) => {
    const target = data.spaces.find((space) => space.id === spaceId);
    if (!target) throw new Error('Không tìm thấy không gian hiện tại để cập nhật trạng thái.');
    await updateSpace({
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
    if (!bookingData.customer.name.trim()) return { success: false, error: 'Họ và tên khách hàng là bắt buộc.' };
    if (!bookingData.spaceIds.length) return { success: false, error: 'Vui lòng chọn ít nhất một không gian hoặc phòng.' };
    if (bookingData.guestCount <= 0) return { success: false, error: 'Số lượng khách phải lớn hơn 0.' };
    if (new Date(bookingData.startDateTime).getTime() >= new Date(bookingData.endDateTime).getTime()) {
      return { success: false, error: 'Thời gian nhận phòng phải trước thời gian trả phòng.' };
    }

    const advisoryConflict = validateBookingConflict(bookingData, data.bookings, data.maintenanceIssues);
    if (advisoryConflict.hasConflict) return { success: false, error: advisoryConflict.reason };

    const result = await bookingRepository.createWithConcurrencyCheck(bookingData);
    if (result.success) await refresh();
    return result;
  };

  const updateBooking: AppContextType['updateBooking'] = async (booking) => {
    if (!hasCapabilityWithLocation(currentUser, 'manageBookings', booking.locationId)) {
      return { success: false, error: 'Tài khoản hiện tại không có quyền cập nhật đơn đặt phòng tại cơ sở này.' };
    }
    if (booking.guestCount <= 0) return { success: false, error: 'Số lượng khách phải lớn hơn 0.' };
    if (new Date(booking.startDateTime).getTime() >= new Date(booking.endDateTime).getTime()) {
      return { success: false, error: 'Thời gian nhận phòng phải trước thời gian trả phòng.' };
    }

    const advisoryConflict = validateBookingConflict(booking, data.bookings, data.maintenanceIssues);
    if (advisoryConflict.hasConflict) return { success: false, error: advisoryConflict.reason };

    const result = await bookingRepository.updateWithConcurrencyCheck(booking);
    if (result.success) {
      await refresh();
    }
    return result;
  };

  const updateBookingStatus: AppContextType['updateBookingStatus'] = async (bookingId, newStatus) => {
    const booking = data.bookings.find((candidate) => candidate.id === bookingId);
    if (!booking) return { success: false, error: 'Không tìm thấy đơn đặt phòng.' };
    if (!hasCapabilityWithLocation(currentUser, 'manageBookings', booking.locationId)) {
      return { success: false, error: 'Tài khoản hiện tại không có quyền thực hiện thao tác này.' };
    }

    // Booking lifecycle and check-in readiness are authoritative in the trusted RPC.
    // The client submits intent and presents the server reason; it does not manufacture readiness.
    const result = await bookingRepository.updateStatus(bookingId, newStatus, booking.locationId);
    if (!result.success) return result;
    await refresh();
    return { success: true };
  };

  const addTask: AppContextType['addTask'] = async (task) => {
    await createTask({ ...task, organizationId: data.organization.id });
    await refresh();
  };

  const updateTaskAction: AppContextType['updateTask'] = async (task) => {
    await updateTask(task);
    await refresh();
  };

  const toggleChecklistItem: AppContextType['toggleChecklistItem'] = async (taskId, checklistItemId) => {
    const task = data.tasks.find((candidate) => candidate.id === taskId);
    const item = task?.checklist.find((candidate) => candidate.id === checklistItemId);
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
    await setMaintenanceIssueStatus(issueId, status, resolution);
    await refresh();
  };

  const addAsset: AppContextType['addAsset'] = async (asset) => {
    const id = await createAsset({ ...asset, organizationId: data.organization.id });
    await logActivity('asset', id, 'ASSET_CREATED', `Đăng ký tài sản ${asset.name} (${asset.code})`, asset.locationId);
    await refresh();
  };

  const updateAssetAction: AppContextType['updateAsset'] = async (asset) => {
    await updateAsset(asset);
    await logActivity('asset', asset.id, 'ASSET_UPDATED', `Cập nhật tài sản ${asset.name}`, asset.locationId);
    await refresh();
  };

  const addPerson: AppContextType['addPerson'] = async (person) => {
    await createPerson({ ...person, organizationId: data.organization.id });
    await refresh();
  };

  const updatePersonAction: AppContextType['updatePerson'] = async (person) => {
    await updatePerson(person);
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
    // Even a transport failure can be ambiguous after a server-side commit.
    // Canonical re-read resolves the presentation without inventing success.
    await refresh();
    return result;
  };

  const updateLocationInventorySetting: AppContextType['updateLocationInventorySetting'] = async (setting) => {
    await upsertLocationInventorySetting({ ...setting, organizationId: data.organization.id });
    await logActivity(
      'inventory',
      setting.inventoryItemId,
      'INVENTORY_SETTING_UPDATED',
      'Cập nhật cấu hình định mức tồn kho cho địa điểm',
      setting.locationId
    );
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
    addLocation,
    updateLocation,
    addSpace,
    updateSpace,
    updateSpaceStatuses,
    createBooking,
    updateBooking,
    updateBookingStatus,
    addTask,
    updateTask: updateTaskAction,
    toggleChecklistItem,
    completeTask,
    addIssue,
    updateIssueStatus,
    addAsset,
    updateAsset: updateAssetAction,
    provisionStaff: async (person, password) => {
      await staffAccount('provision', { ...person, organizationId: data.organization.id }, password);
      await refresh();
    },
    resetStaffPassword: async (person, password) => {
      await staffAccount('reset', { ...person, organizationId: data.organization.id }, password);
      await refresh();
    },
    addPerson,
    updatePerson: updatePersonAction,
    addInventoryCategory,
    addInventoryItem,
    updateInventoryItem: updateInventoryItemAction,
    addStockLocation,
    updateStockLocation: updateStockLocationAction,
    recordStockMovement,
    updateLocationInventorySetting,
    logActivity,
    bookingRange: { from: readOptions.bookingFrom, to: readOptions.bookingTo },
    ensureBookingRange,
    closedTaskDays: READ_DEFAULTS.closedTaskDays,
    closedTasksSince: readOptions.closedTasksSince,
    hasMoreActivity: data.activityLogs.length >= readOptions.activityLimit,
    loadMoreActivity,
    hasMoreStockMovements: data.stockMovements.length >= readOptions.stockMovementLimit,
    loadMoreStockMovements,
  };

  return <AppContext.Provider key={`${data.userId}:${data.membership.id}:${data.membership.roles.join(',')}:${data.membership.assignedLocationIds.join(',')}`} value={value}>{children}</AppContext.Provider>;
};
