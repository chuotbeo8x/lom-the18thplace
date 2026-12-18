import { vi } from '../locales/vi';
import { changeOwnPassword, deactivateStaffAccount, staffAccount } from '../services/staffAccountService';
import { assignMaintenanceIssue } from '../services/maintenanceActionService';
import { createBootstrapRefresh } from '../services/bootstrapRefresh';
import { kickNotificationDrain } from '../services/notificationService';
import React, { useCallback, useEffect, useMemo, useState, useRef } from 'react';
import { Eye, EyeOff } from 'lucide-react';
import { localizeAuthError } from '../services/authMessages';
import { localizeAppError } from '../services/errorLocalization';
import { InlineSpinner } from '../components/common/Skeleton';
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
  isTransientAuthNetworkError,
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
  deleteBookingVoucher,
  deleteSpaceRateRule,
  logActivity as logSupabaseActivity,
  quoteBookingPricing as quoteBookingPricingAction,
  recordBookingPayment as recordBookingPaymentAction,
  setChecklistItemCompleted,
  setMaintenanceIssueCost,
  setMaintenanceIssueStatus,
  updateAsset,
  updateInventoryItem,
  updatePerson,
  updateStockLocation,
  updateTask,
  upsertBookingVoucher,
  upsertLocationInventorySetting,
  upsertSpaceRateRule,
} from '../services/supabaseOperationalActions';
import { hasCapabilityWithLocation } from '../services/permissionService';
import { validateBookingConflict } from '../services/bookingService';
import {
  BOOKING_RANGE_SLICES,
  DATA_SLICES,
  READ_DEFAULTS,
  REALTIME_TABLES,
  defaultReadExtent,
  extendBookingRange,
  extendStockMovementsSince,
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
          aria-label={visible ? vi.screens.auth.anMatKhau : vi.screens.auth.hienMatKhau}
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
      setFormError(actionError instanceof Error ? localizeAuthError(actionError.message) : vi.screens.auth.thaoTacThatBai);
    } finally {
      setBusy(false);
    }
  };

  if (state === 'loading') {
    return (
      <div role="status" className="min-h-dvh grid place-items-center bg-slate-50 p-6 text-center">
        <div>
          <GateLogo />
          <div className="flex items-center justify-center gap-2 text-sm text-slate-600">
            <InlineSpinner />
            <span>{vi.screens.auth.dangTaiDuLieuVan}</span>
          </div>
        </div>
      </div>
    );
  }

  if (state === 'signed_out') {
    return (
      <div className="min-h-dvh grid place-items-center bg-slate-50 p-6">
        <form
          className="w-full max-w-sm rounded-2xl border border-slate-200 bg-white p-6 shadow-sm"
          onSubmit={(event) => {
            event.preventDefault();
            void run(() => signInWithPassword(email, password));
          }}
        >
          <GateLogo />
          <h1 className="text-center text-lg font-bold text-slate-900">The 18th Place</h1>
          <p className="mt-1 text-center text-sm text-slate-600">{vi.screens.auth.dangNhapDeTruyCap}</p>
          <label htmlFor="supabase-app-provider-field-1" className={labelClass}>{vi.authErrors.loginEmailLabel}</label>
          <input id="supabase-app-provider-field-1" className={fieldClass} type="email" autoComplete="username" inputMode="email" value={email} onChange={(event) => setEmail(event.target.value)} required />
          <PasswordField id="supabase-app-provider-field-2" label={vi.screens.auth.matKhau} value={password} onChange={setPassword} autoComplete="current-password" />
          {(formError || error) && <p role="alert" className="mt-3 text-sm text-rose-700">{formError || (error ? localizeAppError(error, error) : undefined)}</p>}
          <button className="mt-5 min-h-11 w-full rounded-lg bg-indigo-600 px-4 py-2 text-sm font-semibold text-white hover:bg-indigo-700 disabled:opacity-50" disabled={busy} type="submit">
            {busy ? vi.screens.auth.dangDangNhap : vi.screens.auth.dangNhap}
          </button>
          <p className="mt-4 text-center text-xs text-slate-600">{vi.screens.auth.quenMatKhauLienHe}</p>
        </form>
      </div>
    );
  }

  if (state === 'password_change_required') {
    const tooShort = newPassword.length < 12;
    const tooLong = new TextEncoder().encode(newPassword).length > 72;
    const mismatch = confirmPassword.length > 0 && newPassword !== confirmPassword;
    return (
      <div className="min-h-dvh grid place-items-center bg-slate-50 p-6">
        <form
          className="w-full max-w-sm rounded-2xl border border-slate-200 bg-white p-6 shadow-sm"
          onSubmit={(event) => {
            event.preventDefault();
            if (tooShort || tooLong || newPassword !== confirmPassword) return;
            void run(async () => {
              await changeOwnPassword(newPassword);
              setNewPassword('');
              setConfirmPassword('');
            });
          }}
        >
          <GateLogo />
          <h1 className="text-lg font-bold text-slate-900">{vi.screens.auth.doiMatKhau}</h1>
          <p className="mt-1 text-sm text-slate-600">{vi.screens.auth.taiKhoanCuaBanDang}</p>
          <PasswordField id="supabase-app-provider-field-3" label={vi.screens.auth.matKhauMoiItNhat} value={newPassword} onChange={setNewPassword} autoComplete="new-password" minLength={12} />
          <PasswordField id="supabase-app-provider-field-4" label={vi.screens.auth.nhapLaiMatKhauMoi} value={confirmPassword} onChange={setConfirmPassword} autoComplete="new-password" minLength={12} />
          {tooLong && <p role="alert" className="mt-3 text-sm text-rose-700">{vi.screens.auth.matKhauToiDa72Byte}</p>}
          {mismatch && <p role="alert" className="mt-3 text-sm text-rose-700">{vi.screens.auth.haiMatKhauChuaKhop}</p>}
          {(formError || error) && <p role="alert" className="mt-3 text-xs text-rose-700">{formError || (error ? localizeAppError(error, error) : undefined)}</p>}
          <button className="mt-5 min-h-11 w-full rounded-lg bg-indigo-600 px-4 py-2 text-sm font-semibold text-white hover:bg-indigo-700 disabled:opacity-50"
            disabled={busy || tooShort || tooLong || newPassword !== confirmPassword} type="submit">
            {busy ? vi.screens.auth.dangLuu : vi.screens.auth.doiMatKhauVaTiep}
          </button>
          <button type="button" className="mt-3 min-h-11 w-full rounded-lg border border-slate-300 px-4 py-2 text-sm font-semibold text-slate-700 hover:bg-slate-50 disabled:opacity-50"
            disabled={busy} onClick={() => void run(signOutSupabase)}>{busy ? vi.common.signingOut : vi.shell.logout}</button>
        </form>
      </div>
    );
  }

  if (state === 'needs_organization') {
    return (
      <div className="min-h-dvh grid place-items-center bg-slate-50 p-6">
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
          <h1 className="text-lg font-bold text-slate-900">{vi.screens.auth.khoiTaoToChucDau}</h1>
          <p className="mt-1 text-sm text-slate-600">{vi.screens.auth.taoDuLieuGocCho}</p>
          <label htmlFor="supabase-app-provider-field-5" className={labelClass}>{vi.screens.auth.tenToChuc}</label>
          <input id="supabase-app-provider-field-5" className={fieldClass} value={organizationName} onChange={(event) => setOrganizationName(event.target.value)} required />
          <label htmlFor="supabase-app-provider-field-6" className={labelClass}>{vi.screens.auth.maToChuc}</label>
          <input id="supabase-app-provider-field-6" className={fieldClass} value={organizationCode} onChange={(event) => setOrganizationCode(event.target.value)} required />
          <label htmlFor="supabase-app-provider-field-7" className={labelClass}>{vi.screens.auth.tenCuaBan}</label>
          <input id="supabase-app-provider-field-7" className={fieldClass} value={personName} onChange={(event) => setPersonName(event.target.value)} required />
          <label htmlFor="supabase-app-provider-field-8" className={labelClass}>{vi.screens.auth.emailHoSo}</label>
          <input id="supabase-app-provider-field-8" className={fieldClass} type="email" value={email} onChange={(event) => setEmail(event.target.value)} />
          {(formError || error) && <p role="alert" className="mt-3 text-xs text-rose-700">{formError || (error ? localizeAppError(error, error) : undefined)}</p>}
          <button className="mt-5 min-h-11 w-full rounded-lg bg-indigo-600 px-4 py-2 text-sm font-semibold text-white hover:bg-indigo-700 disabled:opacity-50" disabled={busy} type="submit">
            {busy ? vi.screens.auth.dangKhoiTao : vi.screens.auth.khoiTao}
          </button>
        </form>
      </div>
    );
  }

  if (state === 'no_access') {
    return (
      <div className="min-h-dvh grid place-items-center bg-slate-50 p-6 text-center">
        <div className="max-w-md rounded-2xl border border-slate-200 bg-white p-6 shadow-sm">
          <h1 className="text-lg font-bold text-slate-900">{vi.screens.auth.taiKhoanChuaCoQuyen}</h1>
          <p className="mt-2 text-sm text-slate-600">{vi.screens.auth.taiKhoanChuaCoMembership}</p>
          {(formError || error) && <p role="alert" className="mt-3 text-xs text-rose-700">{formError || (error ? localizeAppError(error, error) : undefined)}</p>}
          <button
            type="button"
            className="mt-5 min-h-11 rounded-lg border border-slate-300 px-4 py-2 text-sm font-semibold text-slate-700 hover:bg-slate-50 disabled:opacity-50"
            disabled={busy}
            onClick={() => void run(signOutSupabase)}
          >
            {busy ? vi.common.signingOut : vi.shell.logout}
          </button>
        </div>
      </div>
    );
  }

  return (
    <div className="min-h-dvh grid place-items-center bg-slate-50 p-6 text-center">
      <div className="max-w-md rounded-2xl border border-rose-200 bg-white p-6 shadow-sm">
        <h1 className="text-lg font-bold text-slate-900">{vi.screens.auth.khongTheTaiDuLieu}</h1>
        <p role="alert" className="mt-2 text-sm text-rose-700">{error ? localizeAppError(error, vi.screens.auth.loiKhongXacDinh) : vi.screens.auth.loiKhongXacDinh}</p>
        {formError && <p role="alert" className="mt-2 text-xs text-rose-700">{formError}</p>}
        <div className="mt-5 flex flex-wrap justify-center gap-2">
          <button
            type="button"
            disabled={busy}
            className="min-h-11 rounded-lg bg-indigo-600 px-4 py-2 text-sm font-semibold text-white hover:bg-indigo-700 disabled:opacity-50"
            onClick={() => void run(async () => {})}
          >
            {busy ? vi.common.retrying : vi.errors.retry}
          </button>
          <button
            type="button"
            disabled={busy}
            className="min-h-11 rounded-lg border border-slate-300 px-4 py-2 text-sm font-semibold text-slate-700 hover:bg-slate-50 disabled:opacity-50"
            onClick={() => void run(signOutSupabase)}
          >
            {busy ? vi.common.signingOut : vi.shell.logout}
          </button>
        </div>
      </div>
    </div>
  );
}

export const SupabaseAppProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [gateState, setGateState] = useState<GateState>('loading');
  const [error, setError] = useState<string>();
  const [syncError, setSyncError] = useState<string>();
  const [realtimeStatus, setRealtimeStatus] = useState<'connected' | 'connecting' | 'disconnected'>('connecting');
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

  const refreshSlices = useCallback(async (slices: DataSlice[], options?: { throwOnError?: boolean }) => {
    const snapshot = dataRef.current;
    if (!snapshot || slices.length === 0) return;
    const identity = identityKey(snapshot);
    const startedAt = ++readSequenceRef.current;
    let patch: Awaited<ReturnType<typeof loadDataSlices>>;
    try {
      patch = await loadDataSlices(snapshot.organization.id, slices, resolveReadOptions(readExtentRef.current));
    } catch (sliceError) {
      if (options?.throwOnError) {
        setSyncError(localizeAppError(sliceError, vi.messages.syncErrorNotice));
        throw sliceError;
      }
      // Background Realtime partial failures try a full refresh without dropping already-loaded state.
      await refresh();
      return;
    }
    // Claim slices only if the mounted identity has not changed while the request was in flight.
    if (!dataRef.current || identityKey(dataRef.current) !== identity) return;
    setSyncError(undefined);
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
      const loaded = result.state === 'ready' ? result.data ?? null : null;
      const previous = dataRef.current;
      const sameIdentity = Boolean(loaded && previous && identityKey(previous) === identityKey(loaded));
      // Update slice version refs outside setData updaters so React StrictMode double-invocations stay pure.
      const keepNewerSlices: DataSlice[] = [];
      if (loaded) {
        if (!sameIdentity) {
          sliceVersionsRef.current = freshVersions(startedAt);
        } else {
          const versions = sliceVersionsRef.current;
          for (const slice of DATA_SLICES) {
            if (versions[slice] > startedAt) keepNewerSlices.push(slice);
            else versions[slice] = startedAt;
          }
        }
      }
      setGateState(result.state);
      setError(undefined);
      setSyncError(undefined);
      setData((current) => {
        if (!loaded) return null;
        if (!current || identityKey(current) !== identityKey(loaded)) return loaded;
        let merged = loaded;
        for (const slice of keepNewerSlices) merged = { ...merged, [slice]: current[slice] };
        return merged;
      });
      setCurrentLocationId(current => result.state === 'ready' && result.data?.locations.some(l => l.id === current) ? current : null);
    }, (failure) => {
      const localized = localizeAppError(failure, vi.screens.auth.khongTheTaiDuLieu2);
      // A re-read that fails only because the network dropped (for example right
      // after a save) keeps what is on screen and shows the sync notice. Any other
      // failure still clears the old data, so a refused or broken read never leaves
      // stale data on screen. Paths that must not keep old data (account or access
      // change) clear it before reading.
      if (dataRef.current && isTransientAuthNetworkError(failure)) {
        setSyncError(localizeAppError(failure, vi.messages.syncErrorNotice));
        return;
      }
      setData(null);
      setCurrentLocationId(null);
      setGateState('error');
      setError(localized);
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
        dataRef.current = null;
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
        const client = requireSupabase();
        // Verify the Auth session server-side so password resets and forced password
        // changes take effect immediately rather than waiting for JWT expiry.
        if (typeof client.auth?.getUser === 'function') {
          const { data: userData, error: userError } = await client.auth.getUser();
          if (!active) return;
          if (userError && isTransientAuthNetworkError(userError)) {
            return;
          }
          if (
            userError ||
            !userData?.user ||
            userData.user.id !== data.userId ||
            userData.user.app_metadata?.must_change_password === true
          ) {
            refreshRef.current?.invalidate();
            dataRef.current = null;
            setData(null);
            setCurrentLocationId(null);
            setGateState('loading');
            await refresh();
            return;
          }
        }
        const { data: member, error: accessError } = await client.from('organization_memberships')
          .select('roles,membership_locations(location_id)').eq('id', data.membership.id)
          .eq('user_id', data.userId).eq('status', 'active').maybeSingle();
        if (!active) return;
        if (accessError && isTransientAuthNetworkError(accessError)) {
          return;
        }
        const actual = member && JSON.stringify({ roles: member.roles, locations: (member.membership_locations ?? []).map((l: { location_id: string }) => l.location_id).sort() });
        if (accessError || !member || actual !== expected) {
          refreshRef.current?.invalidate();
          dataRef.current = null;
          setData(null);
          setCurrentLocationId(null);
          setGateState('loading');
          await refresh();
        }
      } finally { checking = false; }
    };
    const tick = () => { void check().catch((err) => {
      if (active) {
        if (isTransientAuthNetworkError(err)) {
          setSyncError(vi.messages.syncErrorNotice);
        } else {
          setSyncError(localizeAppError(err, vi.messages.syncErrorNotice));
        }
      }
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
      let tableScope = refreshScopeForTable(table);
      const roles = dataRef.current?.membership.roles ?? [];
      if (
        table === 'tasks' &&
        !roles.some((r) => ['owner', 'admin', 'location_manager', 'maintenance'].includes(r))
      ) {
        tableScope = mergeRefreshScopes(tableScope, ['maintenanceIssues']);
      }
      if (
        table === 'stock_balances' &&
        !roles.some((r) => ['owner', 'admin', 'location_manager'].includes(r))
      ) {
        tableScope = mergeRefreshScopes(tableScope, ['stockMovements']);
      }
      scheduleScope(tableScope);
    };
    function scheduleScope(scope: RefreshScope) {
      pending = mergeRefreshScopes(pending, scope);
      if (refreshTimer) clearTimeout(refreshTimer);
      refreshTimer = setTimeout(() => {
        const next = pending;
        pending = null;
        if (next === 'all') void refresh();
        else if (next) void refreshSlices(next);
      }, 80);
    }

    setRealtimeStatus('connecting');
    let channel = client.channel(`lom-operational-${data.organization.id}`);
    for (const table of REALTIME_TABLES) {
      channel = channel.on('postgres_changes', { event: '*', schema: 'public', table }, () => scheduleRefresh(table));
    }
    // Changes made while live updates or the network were down never arrive as
    // events, so a reconnect or the browser coming back online re-reads everything.
    let missedEvents = false;
    channel.subscribe((status: string) => {
      if (status === 'SUBSCRIBED') {
        setRealtimeStatus('connected');
        if (missedEvents) {
          missedEvents = false;
          scheduleScope('all');
        }
      } else if (status === 'CHANNEL_ERROR' || status === 'TIMED_OUT' || status === 'CLOSED') {
        missedEvents = true;
        setRealtimeStatus('disconnected');
      } else setRealtimeStatus('connecting');
    });
    const handleOnline = () => scheduleScope('all');
    window.addEventListener('online', handleOnline);

    return () => {
      if (refreshTimer) clearTimeout(refreshTimer);
      window.removeEventListener('online', handleOnline);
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
      name: vi.authErrors.unnamedUser,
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

  const ensureBookingRange = useCallback<NonNullable<AppContextType['ensureBookingRange']>>(async (from, to) => {
    const current = resolveReadOptions(readExtentRef.current);
    const extended = extendBookingRange(readExtentRef.current, current, from, to);
    if (!extended) return;
    const previousExtent = readExtentRef.current;
    setReadExtent(extended);
    try {
      await refreshSlices(BOOKING_RANGE_SLICES, { throwOnError: true });
    } catch (rangeError) {
      setReadExtent(previousExtent);
      throw rangeError;
    }
  }, [refreshSlices, setReadExtent]);

  const ensureStockMovementsSince = useCallback<NonNullable<AppContextType['ensureStockMovementsSince']>>(async (since) => {
    const extended = extendStockMovementsSince(readExtentRef.current, since);
    if (!extended) return;
    const previousExtent = readExtentRef.current;
    setReadExtent(extended);
    try {
      await refreshSlices(['stockMovements'], { throwOnError: true });
    } catch (loadError) {
      setReadExtent(previousExtent);
      throw loadError;
    }
  }, [refreshSlices, setReadExtent]);

  if (gateState !== 'ready' || !data || !currentUser) {
    return <AccessGate state={gateState} error={error} onRetry={refresh} />;
  }

  const activeLocation = data.locations.find((location) => location.id === currentLocationId) ?? null;

  const readOptions = resolveReadOptions(readExtent);
  const loadMoreActivity = async () => {
    const previousExtent = readExtentRef.current;
    setReadExtent({ ...previousExtent, activityLimit: previousExtent.activityLimit + READ_DEFAULTS.activityPageSize });
    try {
      await refreshSlices(['activityLogs'], { throwOnError: true });
    } catch (loadError) {
      setReadExtent(previousExtent);
      throw loadError;
    }
  };
  const loadMoreStockMovements = async () => {
    const previousExtent = readExtentRef.current;
    setReadExtent({ ...previousExtent, stockMovementLimit: previousExtent.stockMovementLimit + READ_DEFAULTS.stockMovementPageSize });
    try {
      await refreshSlices(['stockMovements'], { throwOnError: true });
    } catch (loadError) {
      setReadExtent(previousExtent);
      throw loadError;
    }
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
    await logActivity('location', created.id, 'LOCATION_CREATED', vi.activityText.locationCreated(created.name), created.id);
    await refresh();
  };

  const updateLocation: AppContextType['updateLocation'] = async (location) => {
    const updated = await locationActions.update(location);
    await logActivity('location', updated.id, 'LOCATION_UPDATED', vi.activityText.locationUpdated(updated.name), updated.id);
    await refresh();
  };

  const addSpace: AppContextType['addSpace'] = async (space) => {
    const created = await spaceActions.create(space);
    await logActivity('space', created.id, 'SPACE_CREATED', vi.activityText.spaceCreated(created.name), created.locationId);
    await refresh();
  };

  const updateSpace: AppContextType['updateSpace'] = async (space) => {
    try {
      const updated = await spaceActions.update(space);
      await logActivity('space', updated.id, 'SPACE_UPDATED', vi.activityText.spaceUpdated(updated.name), updated.locationId);
    } finally {
      await refresh();
    }
  };

  const updateSpaceStatuses: AppContextType['updateSpaceStatuses'] = async (spaceId, operational, occupancy, housekeeping) => {
    const target = data.spaces.find((space) => space.id === spaceId);
    if (!target) throw new Error(vi.screens.auth.khongTimThayKhongGian);
    try {
      const updated = await spaceActions.updateStatuses(spaceId, operational, occupancy, housekeeping);
      await logActivity('space', updated.id, 'SPACE_UPDATED', vi.activityText.spaceUpdated(updated.name), updated.locationId);
    } finally {
      await refresh();
    }
  };

  const createBooking: AppContextType['createBooking'] = async (bookingData) => {
    if (!hasCapabilityWithLocation(currentUser, 'manageBookings', bookingData.locationId)) {
      return { success: false, error: vi.screens.auth.taiKhoanHienTaiKhong };
    }
    if (!bookingData.customer.name.trim()) return { success: false, error: vi.screens.auth.hoVaTenKhachHang };
    if (!bookingData.spaceIds.length) return { success: false, error: vi.screens.auth.vuiLongChonItNhat };
    if (!Number.isFinite(bookingData.guestCount) || bookingData.guestCount <= 0) return { success: false, error: vi.screens.auth.soLuongKhachPhaiLon };
    const startMs = new Date(bookingData.startDateTime).getTime();
    const endMs = new Date(bookingData.endDateTime).getTime();
    if (!Number.isFinite(startMs) || !Number.isFinite(endMs) || startMs >= endMs) {
      return { success: false, error: vi.screens.auth.thoiGianNhanPhongPhai };
    }

    const advisoryConflict = validateBookingConflict(bookingData, data.bookings, data.maintenanceIssues);
    if (advisoryConflict.hasConflict) return { success: false, error: advisoryConflict.reason };

    const result = await bookingRepository.createWithConcurrencyCheck(bookingData);
    if (result.success) {
      await refresh();
      kickNotificationDrain(data.organization.id);
    }
    return result;
  };

  const updateBooking: AppContextType['updateBooking'] = async (booking) => {
    if (!hasCapabilityWithLocation(currentUser, 'manageBookings', booking.locationId)) {
      return { success: false, error: vi.screens.auth.taiKhoanHienTaiKhong2 };
    }
    if (!Number.isFinite(booking.guestCount) || booking.guestCount <= 0) return { success: false, error: vi.screens.auth.soLuongKhachPhaiLon };
    const startMs = new Date(booking.startDateTime).getTime();
    const endMs = new Date(booking.endDateTime).getTime();
    if (!Number.isFinite(startMs) || !Number.isFinite(endMs) || startMs >= endMs) {
      return { success: false, error: vi.screens.auth.thoiGianNhanPhongPhai };
    }

    const originalBooking = data.bookings.find((candidate) => candidate.id === booking.id);
    const advisoryConflict = validateBookingConflict(booking, data.bookings, data.maintenanceIssues, originalBooking);
    if (advisoryConflict.hasConflict) return { success: false, error: advisoryConflict.reason };

    const result = await bookingRepository.updateWithConcurrencyCheck(booking);
    if (result.success) {
      await refresh();
    }
    return result;
  };

  const updateBookingStatus: AppContextType['updateBookingStatus'] = async (bookingId, newStatus) => {
    const booking = data.bookings.find((candidate) => candidate.id === bookingId);
    if (!booking) return { success: false, error: vi.screens.auth.khongTimThayDonDat };
    if (!hasCapabilityWithLocation(currentUser, 'manageBookings', booking.locationId)) {
      return { success: false, error: vi.screens.auth.taiKhoanHienTaiKhong3 };
    }

    // Booking lifecycle and check-in readiness are authoritative in the trusted RPC.
    // The client submits intent and presents the server reason; it does not manufacture readiness.
    const result = await bookingRepository.updateStatus(bookingId, newStatus, booking.locationId);
    if (!result.success) return result;
    await refresh();
    if (newStatus === 'checked_out') {
      kickNotificationDrain(data.organization.id);
    }
    return { success: true };
  };

  const addTask: AppContextType['addTask'] = async (task, options) => {
    await createTask({ ...task, organizationId: data.organization.id }, options);
    await refresh();
    kickNotificationDrain(data.organization.id);
  };

  const updateTaskAction: AppContextType['updateTask'] = async (task) => {
    await updateTask(task);
    await refresh();
    kickNotificationDrain(data.organization.id);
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
    if (!result.success) throw new Error(result.error || vi.screens.auth.khongTheHoanThanhCong);
    await refresh();
  };

  const addIssue: AppContextType['addIssue'] = async (issue, options) => {
    await createMaintenanceIssue({ ...issue, organizationId: data.organization.id }, options);
    await refresh();
    kickNotificationDrain(data.organization.id);
  };

  const updateIssueStatus: AppContextType['updateIssueStatus'] = async (issueId, status, resolution, cost) => {
    await setMaintenanceIssueStatus(issueId, status, resolution, cost);
    await refresh();
  };

  const updateMaintenanceCost: NonNullable<AppContextType['updateMaintenanceCost']> = async (issueId, cost, note) => {
    await setMaintenanceIssueCost(issueId, cost, note);
    await refresh();
  };

  const recordBookingPayment: NonNullable<AppContextType['recordBookingPayment']> = async (params, options) => {
    const id = await recordBookingPaymentAction(params, options);
    await refresh();
    return id;
  };

  const addAsset: AppContextType['addAsset'] = async (asset) => {
    const id = await createAsset({ ...asset, organizationId: data.organization.id });
    await logActivity('asset', id, 'ASSET_CREATED', vi.screens.auth.dangKyTaiSan(asset.name, asset.code), asset.locationId);
    await refresh();
  };

  const updateAssetAction: AppContextType['updateAsset'] = async (asset) => {
    await updateAsset(asset);
    await logActivity('asset', asset.id, 'ASSET_UPDATED', vi.screens.auth.capNhatTaiSan(asset.name), asset.locationId);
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
    await logActivity('inventory', id, 'INVENTORY_CATEGORY_CREATED', vi.screens.auth.taoDanhMucVatTu(category.name));
    await refresh();
  };

  const addInventoryItem: AppContextType['addInventoryItem'] = async (item) => {
    const id = await createInventoryItem({ ...item, organizationId: data.organization.id });
    await logActivity('inventory', id, 'INVENTORY_ITEM_CREATED', vi.screens.auth.taoVatTuTieuHao(item.name, item.code));
    await refresh();
  };

  const updateInventoryItemAction: AppContextType['updateInventoryItem'] = async (item) => {
    await updateInventoryItem(item);
    await logActivity('inventory', item.id, 'INVENTORY_ITEM_UPDATED', vi.screens.auth.capNhatThongTinVat(item.name));
    await refresh();
  };

  const addStockLocation: AppContextType['addStockLocation'] = async (location) => {
    const id = await createStockLocation({ ...location, organizationId: data.organization.id });
    await logActivity('inventory', id, 'STOCK_LOCATION_CREATED', vi.screens.auth.taoKhoViTriLuu(location.name), location.locationId);
    await refresh();
  };

  const updateStockLocationAction: AppContextType['updateStockLocation'] = async (location) => {
    await updateStockLocation(location);
    await logActivity('inventory', location.id, 'STOCK_LOCATION_UPDATED', vi.screens.auth.capNhatKhoViTri(location.name), location.locationId);
    await refresh();
  };

  const recordStockMovement: AppContextType['recordStockMovement'] = async (params, options) => {
    const fullParams: RecordStockMovementParams = {
      ...params,
      organizationId: data.organization.id,
      performedBy: currentUser.id,
      actorName: currentUser.name,
    };
    const result = await SupabaseInventoryService.recordStockMovement(fullParams, options);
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
      vi.screens.auth.capNhatCauHinhDinh,
      setting.locationId
    );
    await refresh();
  };

  const value: AppContextType = {
    organization: data.organization,
    locations: data.locations,
    spaces: data.spaces,
    bookings: data.bookings,
    bookingPayments: data.bookingPayments ?? [],
    spaceRateRules: data.spaceRateRules ?? [],
    bookingVouchers: data.bookingVouchers ?? [],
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
    saveSpaceRateRule: async (input) => {
      const id = await upsertSpaceRateRule(input);
      await refresh();
      return id;
    },
    removeSpaceRateRule: async (ruleId) => {
      await deleteSpaceRateRule(ruleId);
      await refresh();
    },
    saveBookingVoucher: async (input) => {
      const id = await upsertBookingVoucher(input);
      await refresh();
      return id;
    },
    removeBookingVoucher: async (voucherId) => {
      await deleteBookingVoucher(voucherId);
      await refresh();
    },
    quoteBookingPricing: quoteBookingPricingAction,
    createBooking,
    updateBooking,
    updateBookingStatus,
    recordBookingPayment,
    addTask,
    updateTask: updateTaskAction,
    toggleChecklistItem,
    completeTask,
    addIssue,
    assignIssue: async (issueId, personId) => {
      await assignMaintenanceIssue(issueId, personId);
      await refresh();
      kickNotificationDrain(data.organization.id);
    },
    updateIssueStatus,
    updateMaintenanceCost,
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
    deactivateStaff: async (person) => {
      await deactivateStaffAccount(data.organization.id, person.id);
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
    ensureStockMovementsSince,
    closedTaskDays: READ_DEFAULTS.closedTaskDays,
    closedTasksSince: readOptions.closedTasksSince,
    hasMoreActivity: data.activityLogs.length >= readOptions.activityLimit,
    loadMoreActivity,
    hasMoreStockMovements: data.stockMovements.length >= readOptions.stockMovementLimit,
    loadMoreStockMovements,
    syncError,
    retrySync: refresh,
    clearSyncError: () => setSyncError(undefined),
    realtimeStatus,
  };

  return <AppContext.Provider key={`${data.userId}:${data.membership.id}:${data.membership.roles.join(',')}:${data.membership.assignedLocationIds.join(',')}`} value={value}>{children}</AppContext.Provider>;
};
