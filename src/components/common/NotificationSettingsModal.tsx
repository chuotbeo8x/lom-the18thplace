import React, { useEffect, useId, useState } from 'react';
import { Bell, BellOff, CheckCircle2, Info, Send, ShieldAlert, Smartphone } from 'lucide-react';
import { useApp } from '../../context/AppContext';
import { useMutation } from '../../hooks/useMutation';
import { vi } from '../../locales/vi';
import {
  NotificationChannelConfig,
  NotificationStatusResponse,
  fetchNotificationStatus,
  getBrowserPushPermission,
  getCurrentBrowserPushEndpoint,
  hasSupabaseClient,
  isIosNonStandalone,
  isWebPushSupported,
  saveNotificationChannel,
  sendTestTelegram,
  sendTestWebPush,
  subscribeWebPushDevice,
  unsubscribeWebPushDevice,
} from '../../services/notificationService';
import {
  canManagePeopleAccess,
  canUpdateLocationAtLocation,
} from '../../services/permissionService';
import { Modal } from './Modal';
import { SearchableSelect } from './SearchableSelect';

export interface NotificationSettingsModalProps {
  isOpen: boolean;
  onClose: () => void;
  initialStatus?: NotificationStatusResponse;
}

const DEFAULT_CHANNEL: NotificationChannelConfig = {
  id: null,
  locationId: null,
  telegramEnabled: false,
  telegramChatId: null,
  telegramThreadId: null,
  webPushEnabled: true,
  notifyPublicBooking: true,
  notifyCheckoutTurnover: true,
  notifyTaskAssigned: true,
  notifyMaintenanceReported: true,
  notifyMaintenanceAssigned: true,
};

function resolveChannelForScope(
  statusData: NotificationStatusResponse | null,
  locationId: string | null,
): NotificationChannelConfig {
  if (!locationId) {
    return statusData?.channel ?? DEFAULT_CHANNEL;
  }
  return (
    statusData?.locationChannels?.find((item) => item.locationId === locationId) ?? {
      ...DEFAULT_CHANNEL,
      locationId,
    }
  );
}

export const NotificationSettingsModal: React.FC<NotificationSettingsModalProps> = ({
  isOpen,
  onClose,
  initialStatus,
}) => {
  const { organization, locations, currentLocationId, currentUser } = useApp();
  const { runMutation, mutationPending, mutationError, clearError } = useMutation();
  const scopeSelectId = useId();
  const chatIdInputId = useId();
  const threadIdInputId = useId();

  const isOrgAdmin = canManagePeopleAccess(currentUser);
  const manageableLocations = locations.filter((loc) => canUpdateLocationAtLocation(currentUser, loc.id));
  const canManageOrgDefault = isOrgAdmin || Boolean(initialStatus?.canManageOrgDefault);
  const canManage = isOrgAdmin || manageableLocations.length > 0 || Boolean(initialStatus?.canManageChannels);
  const supabaseReady = hasSupabaseClient();
  const [loading, setLoading] = useState(false);
  const [loadError, setLoadError] = useState<string | undefined>();
  const [statusNotice, setStatusNotice] = useState<string | undefined>();
  const [status, setStatus] = useState<NotificationStatusResponse | null>(initialStatus ?? null);
  const [deviceEndpoint, setDeviceEndpoint] = useState<string | null>(null);
  const [selectedLocationId, setSelectedLocationId] = useState<string | null>(() => {
    if (currentLocationId && manageableLocations.some((l) => l.id === currentLocationId)) {
      return currentLocationId;
    }
    return manageableLocations[0]?.id ?? null;
  });

  const [telegramEnabled, setTelegramEnabled] = useState(DEFAULT_CHANNEL.telegramEnabled);
  const [webPushEnabled, setWebPushEnabled] = useState(DEFAULT_CHANNEL.webPushEnabled);
  const [telegramChatId, setTelegramChatId] = useState('');
  const [telegramThreadIdStr, setTelegramThreadIdStr] = useState('');
  const [notifyPublicBooking, setNotifyPublicBooking] = useState(DEFAULT_CHANNEL.notifyPublicBooking);
  const [notifyCheckoutTurnover, setNotifyCheckoutTurnover] = useState(DEFAULT_CHANNEL.notifyCheckoutTurnover);
  const [notifyTaskAssigned, setNotifyTaskAssigned] = useState(DEFAULT_CHANNEL.notifyTaskAssigned);
  const [notifyMaintenanceReported, setNotifyMaintenanceReported] = useState(DEFAULT_CHANNEL.notifyMaintenanceReported);
  const [notifyMaintenanceAssigned, setNotifyMaintenanceAssigned] = useState(DEFAULT_CHANNEL.notifyMaintenanceAssigned);

  const applyChannelToForm = (channel: NotificationChannelConfig) => {
    setTelegramEnabled(channel.telegramEnabled);
    setWebPushEnabled(channel.webPushEnabled);
    setTelegramChatId(channel.telegramChatId ?? '');
    setTelegramThreadIdStr(channel.telegramThreadId != null ? String(channel.telegramThreadId) : '');
    setNotifyPublicBooking(channel.notifyPublicBooking);
    setNotifyCheckoutTurnover(channel.notifyCheckoutTurnover);
    setNotifyTaskAssigned(channel.notifyTaskAssigned);
    setNotifyMaintenanceReported(channel.notifyMaintenanceReported);
    setNotifyMaintenanceAssigned(channel.notifyMaintenanceAssigned);
  };

  useEffect(() => {
    if (!isOpen) return;
    clearError();
    setLoadError(undefined);
    setStatusNotice(undefined);

    const initialScope =
      currentLocationId && manageableLocations.some((l) => l.id === currentLocationId)
        ? currentLocationId
        : (manageableLocations[0]?.id ?? null);
    setSelectedLocationId(initialScope);

    if (initialStatus) {
      setStatus(initialStatus);
      applyChannelToForm(resolveChannelForScope(initialStatus, initialScope));
      const firstActive = initialStatus.subscriptions.find((s) => s.active);
      setDeviceEndpoint(firstActive?.endpoint ?? null);
      return;
    }

    if (!supabaseReady || !organization.id) {
      setStatus(null);
      applyChannelToForm(resolveChannelForScope(null, initialScope));
      setDeviceEndpoint(null);
      return;
    }

    let cancelled = false;
    setLoading(true);
    void Promise.all([
      fetchNotificationStatus(organization.id),
      getCurrentBrowserPushEndpoint(),
    ])
      .then(([nextStatus, localEndpoint]) => {
        if (cancelled) return;
        setStatus(nextStatus);
        applyChannelToForm(resolveChannelForScope(nextStatus, initialScope));
        setDeviceEndpoint(localEndpoint);
      })
      .catch((err) => {
        if (cancelled) return;
        setLoadError(err instanceof Error ? err.message : vi.notifications.errors.fallback);
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });

    return () => {
      cancelled = true;
    };
  }, [isOpen, initialStatus, organization.id, clearError]);

  const webPushSupported = isWebPushSupported();
  const iosNonStandalone = isIosNonStandalone();
  const browserPermission = getBrowserPushPermission();
  const serverWebPushConfigured = Boolean(status?.capabilities.webPushConfigured);
  const vapidPublicKey = status?.capabilities.vapidPublicKey ?? '';
  const serverTelegramConfigured = Boolean(status?.capabilities.telegramConfigured);

  const isDeviceSubscribed = Boolean(
    deviceEndpoint &&
      status?.subscriptions.some((sub) => sub.active && sub.endpoint === deviceEndpoint),
  );

  const parseTelegramThreadId = (): number | null => {
    const trimmed = telegramThreadIdStr.trim();
    if (!trimmed) return null;
    if (!/^\d+$/.test(trimmed)) {
      throw new Error(vi.notifications.errors.notifications_invalid_telegram_thread_id);
    }
    const parsed = Number(trimmed);
    if (!Number.isSafeInteger(parsed) || parsed <= 0) {
      throw new Error(vi.notifications.errors.notifications_invalid_telegram_thread_id);
    }
    return parsed;
  };

  const handleEnableDevice = () => {
    setStatusNotice(undefined);
    setLoadError(undefined);
    void runMutation(async () => {
      const { endpoint } = await subscribeWebPushDevice(organization.id, vapidPublicKey);
      setDeviceEndpoint(endpoint);
      const refreshed = await fetchNotificationStatus(organization.id);
      setStatus(refreshed);
      setStatusNotice(vi.notifications.pushEnabledSuccess);
    });
  };

  const handleDisableDevice = () => {
    setStatusNotice(undefined);
    setLoadError(undefined);
    void runMutation(async () => {
      await unsubscribeWebPushDevice(organization.id);
      setDeviceEndpoint(null);
      const refreshed = await fetchNotificationStatus(organization.id);
      setStatus(refreshed);
      setStatusNotice(vi.notifications.pushDisabledSuccess);
    });
  };

  const handleTestPush = () => {
    setStatusNotice(undefined);
    setLoadError(undefined);
    void runMutation(async () => {
      await sendTestWebPush(organization.id, deviceEndpoint ?? undefined);
      setStatusNotice(vi.notifications.pushTestSuccess);
    });
  };

  const handleSaveChannel = (e: React.FormEvent) => {
    e.preventDefault();
    setStatusNotice(undefined);
    setLoadError(undefined);
    void runMutation(async () => {
      const parsedThreadId = parseTelegramThreadId();
      const savedChannel = await saveNotificationChannel({
        organizationId: organization.id,
        locationId: selectedLocationId,
        telegramEnabled,
        telegramChatId: telegramChatId.trim() || null,
        telegramThreadId: parsedThreadId,
        webPushEnabled,
        notifyPublicBooking,
        notifyCheckoutTurnover,
        notifyTaskAssigned,
        notifyMaintenanceReported,
        notifyMaintenanceAssigned,
      });
      applyChannelToForm(savedChannel);
      setStatus((prev) => {
        if (!prev) return prev;
        if (savedChannel.locationId === null) {
          return { ...prev, channel: savedChannel };
        }
        const remaining = (prev.locationChannels ?? []).filter(
          (item) => item.locationId !== savedChannel.locationId,
        );
        return { ...prev, locationChannels: [...remaining, savedChannel] };
      });
      setStatusNotice(vi.notifications.channelSavedSuccess);
    });
  };

  const handleTestTelegram = () => {
    setStatusNotice(undefined);
    setLoadError(undefined);
    void runMutation(async () => {
      const parsedThreadId = parseTelegramThreadId();
      await sendTestTelegram({
        organizationId: organization.id,
        locationId: selectedLocationId,
        telegramChatId: telegramChatId.trim() || null,
        telegramThreadId: parsedThreadId,
      });
      setStatusNotice(vi.notifications.telegramTestSuccess);
    });
  };

  const isDemoMode = !supabaseReady && !initialStatus;
  const effectiveError = mutationError || loadError;

  return (
    <Modal
      isOpen={isOpen}
      onClose={onClose}
      title={vi.notifications.modalTitle}
      subtitle={vi.notifications.modalSubtitle}
      maxWidth="2xl"
      error={effectiveError}
    >
      <div className="space-y-6">
        {statusNotice && (
          <div
            role="status"
            className="flex items-start gap-2 rounded-xl border border-emerald-200 bg-emerald-50 px-3.5 py-2.5 text-sm text-emerald-800"
          >
            <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-emerald-700" />
            <span className="min-w-0 flex-1 break-words">{statusNotice}</span>
          </div>
        )}

        {isDemoMode && (
          <div className="flex items-start gap-2 rounded-xl border border-amber-200 bg-amber-50 px-3.5 py-3 text-sm text-amber-800">
            <Info className="mt-0.5 h-4 w-4 shrink-0 text-amber-700" />
            <span className="min-w-0 flex-1 break-words">{vi.notifications.demoHarnessNotice}</span>
          </div>
        )}

        {loading && (
          <p className="text-sm text-slate-600">{vi.notifications.loadingStatus}</p>
        )}

        {/* Section 1: Per-device Web Push for all staff */}
        <section className="rounded-xl border border-slate-200 bg-slate-50/70 p-4 space-y-3">
          <div className="flex flex-wrap items-start justify-between gap-2">
            <div className="min-w-0 flex-1 space-y-1">
              <div className="flex items-center gap-2">
                <Smartphone className="h-4 w-4 shrink-0 text-indigo-700" />
                <h4 className="text-sm font-bold text-slate-900">
                  {vi.notifications.deviceSectionTitle}
                </h4>
              </div>
              <p className="text-xs text-slate-600">{vi.notifications.deviceSectionHint}</p>
            </div>
            <span
              className={`inline-flex max-w-full items-center gap-1 rounded-full px-2.5 py-1 text-xs font-semibold whitespace-normal break-words ${
                isDeviceSubscribed
                  ? 'bg-emerald-50 text-emerald-800 border border-emerald-200'
                  : 'bg-slate-100 text-slate-700 border border-slate-200'
              }`}
            >
              {isDeviceSubscribed ? vi.notifications.deviceActiveBadge : vi.notifications.deviceInactiveBadge}
            </span>
          </div>

          {iosNonStandalone && (
            <div className="flex items-start gap-2 rounded-lg border border-amber-200 bg-amber-50 px-3 py-2.5 text-xs text-amber-800">
              <Info className="mt-0.5 h-4 w-4 shrink-0 text-amber-700" />
              <span className="min-w-0 flex-1 break-words">{vi.notifications.iosStandaloneHint}</span>
            </div>
          )}

          {!iosNonStandalone && !webPushSupported && (
            <div className="flex items-start gap-2 rounded-lg border border-slate-200 bg-white px-3 py-2.5 text-xs text-slate-700">
              <BellOff className="mt-0.5 h-4 w-4 shrink-0 text-slate-600" />
              <span className="min-w-0 flex-1 break-words">{vi.notifications.deviceUnsupported}</span>
            </div>
          )}

          {webPushSupported && browserPermission === 'denied' && (
            <div className="flex items-start gap-2 rounded-lg border border-rose-200 bg-rose-50 px-3 py-2.5 text-xs text-rose-800">
              <ShieldAlert className="mt-0.5 h-4 w-4 shrink-0 text-rose-700" />
              <span className="min-w-0 flex-1 break-words">{vi.notifications.permissionDeniedHint}</span>
            </div>
          )}

          {!isDemoMode && !loading && !serverWebPushConfigured && (
            <div className="flex items-start gap-2 rounded-lg border border-amber-200 bg-amber-50 px-3 py-2.5 text-xs text-amber-800">
              <Info className="mt-0.5 h-4 w-4 shrink-0 text-amber-700" />
              <span className="min-w-0 flex-1 break-words">{vi.notifications.serverPushMissing}</span>
            </div>
          )}

          <div className="flex flex-col sm:flex-row sm:flex-wrap gap-2.5 pt-1">
            {!isDeviceSubscribed ? (
              <button
                type="button"
                disabled={
                  isDemoMode ||
                  loading ||
                  mutationPending ||
                  !webPushSupported ||
                  !serverWebPushConfigured ||
                  browserPermission === 'denied'
                }
                onClick={handleEnableDevice}
                className="inline-flex min-h-11 items-center justify-center gap-2 rounded-lg bg-indigo-600 px-4 py-2 text-sm font-semibold text-white hover:bg-indigo-700 disabled:cursor-not-allowed disabled:opacity-50"
              >
                <Bell className="h-4 w-4 shrink-0" />
                <span>{vi.notifications.enableDevice}</span>
              </button>
            ) : (
              <>
                <button
                  type="button"
                  disabled={isDemoMode || loading || mutationPending}
                  onClick={handleTestPush}
                  className="inline-flex min-h-11 items-center justify-center gap-2 rounded-lg bg-emerald-700 px-4 py-2 text-sm font-semibold text-white hover:bg-emerald-800 disabled:cursor-not-allowed disabled:opacity-50"
                >
                  <Send className="h-4 w-4 shrink-0" />
                  <span>{vi.notifications.testPush}</span>
                </button>
                <button
                  type="button"
                  disabled={isDemoMode || loading || mutationPending}
                  onClick={handleDisableDevice}
                  className="inline-flex min-h-11 items-center justify-center gap-2 rounded-lg border border-slate-300 bg-white px-4 py-2 text-sm font-semibold text-slate-700 hover:bg-slate-50 disabled:cursor-not-allowed disabled:opacity-50"
                >
                  <BellOff className="h-4 w-4 shrink-0" />
                  <span>{vi.notifications.disableDevice}</span>
                </button>
              </>
            )}
          </div>
        </section>

        {/* Section 2: Per-location or org-default Telegram Bot & event toggles */}
        {canManage && (() => {
          const savedLocRow = selectedLocationId
            ? status?.locationChannels?.find((item) => item.locationId === selectedLocationId)
            : undefined;
          const isLocationConfigured = Boolean(savedLocRow?.telegramEnabled && savedLocRow?.telegramChatId);
          return (
          <form
            onSubmit={handleSaveChannel}
            className="rounded-xl border border-slate-200 bg-white p-4 space-y-4"
          >
            <div className="flex flex-wrap items-start justify-between gap-2">
              <div className="min-w-0 flex-1 space-y-1">
                <h4 className="text-sm font-bold text-slate-900">
                  {vi.notifications.telegramSectionTitle}
                </h4>
                <p className="text-xs text-slate-600 break-words">{vi.notifications.telegramSectionHint}</p>
              </div>
              {serverTelegramConfigured && (
                <span className="inline-flex max-w-full items-center rounded-full border border-emerald-200 bg-emerald-50 px-2.5 py-1 text-xs font-semibold text-emerald-800 whitespace-normal break-words">
                  {vi.notifications.telegramBotReady}
                </span>
              )}
            </div>

            {!serverTelegramConfigured && (
              <div className="flex items-start gap-2 rounded-lg border border-amber-200 bg-amber-50 px-3 py-2.5 text-xs text-amber-800">
                <Info className="mt-0.5 h-4 w-4 shrink-0 text-amber-700" />
                <span className="min-w-0 flex-1 break-words">{vi.notifications.telegramBotNotConfigured}</span>
              </div>
            )}

            {(manageableLocations.length > 0 || canManageOrgDefault) && (
              <div className="space-y-1.5 rounded-lg border border-slate-200 bg-slate-50/70 p-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <label
                    htmlFor={scopeSelectId}
                    className="text-xs font-semibold text-slate-700"
                  >
                    {vi.notifications.scopeLabel}
                  </label>
                  {selectedLocationId && (
                    <span
                      className={`inline-flex max-w-full items-center rounded-full border px-2 py-0.5 text-xs font-semibold whitespace-normal break-words ${
                        isLocationConfigured
                          ? 'border-emerald-200 bg-emerald-50 text-emerald-800'
                          : 'border-slate-200 bg-white text-slate-700'
                      }`}
                    >
                      {isLocationConfigured
                        ? vi.notifications.scopeConfiguredBadge
                        : vi.notifications.scopeUnconfiguredBadge}
                    </span>
                  )}
                </div>
                <SearchableSelect
                  id={scopeSelectId}
                  value={selectedLocationId ?? ''}
                  onChange={(rawScope) => {
                    const nextScope = rawScope ? rawScope : null;
                    setSelectedLocationId(nextScope);
                    setStatusNotice(undefined);
                    setLoadError(undefined);
                    clearError();
                    applyChannelToForm(resolveChannelForScope(status, nextScope));
                  }}
                  options={[
                    ...manageableLocations.map((loc) => ({
                      value: loc.id,
                      label: `${loc.name} (${loc.code})`,
                      keywords: loc.code,
                    })),
                    ...(canManageOrgDefault
                      ? [{ value: '', label: vi.notifications.scopeOrgDefaultOption }]
                      : []),
                  ]}
                  className="min-h-11 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm font-medium text-slate-900 focus:border-indigo-500 focus:outline-hidden focus:ring-2 focus:ring-indigo-500/20"
                />
                <p className="text-xs text-slate-600 break-words">
                  {selectedLocationId ? vi.notifications.scopeLocationHint : vi.notifications.scopeOrgDefaultHint}
                </p>
              </div>
            )}

            <div className="space-y-2">
              <label className="flex min-h-11 cursor-pointer items-center gap-3 rounded-lg border border-slate-200 px-3 py-2 text-sm font-medium text-slate-800 hover:bg-slate-50">
                <input
                  type="checkbox"
                  checked={telegramEnabled}
                  onChange={(e) => setTelegramEnabled(e.target.checked)}
                  className="h-6 w-6 shrink-0 rounded border-slate-300 accent-indigo-600 focus:ring-indigo-500"
                />
                <span className="min-w-0 flex-1 break-words">{vi.notifications.enableTelegramLabel}</span>
              </label>

              <label className="flex min-h-11 cursor-pointer items-center gap-3 rounded-lg border border-slate-200 px-3 py-2 text-sm font-medium text-slate-800 hover:bg-slate-50">
                <input
                  type="checkbox"
                  checked={webPushEnabled}
                  onChange={(e) => setWebPushEnabled(e.target.checked)}
                  className="h-6 w-6 shrink-0 rounded border-slate-300 accent-indigo-600 focus:ring-indigo-500"
                />
                <span className="min-w-0 flex-1 break-words">{vi.notifications.enableWebPushOrgLabel}</span>
              </label>
            </div>

            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <div className="space-y-1.5">
                <label
                  htmlFor={chatIdInputId}
                  className="block text-xs font-semibold text-slate-700"
                >
                  {vi.notifications.chatIdLabel}
                </label>
                <input
                  id={chatIdInputId}
                  type="text"
                  value={telegramChatId}
                  onChange={(e) => setTelegramChatId(e.target.value)}
                  placeholder={vi.notifications.chatIdPlaceholder}
                  className="min-h-11 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 placeholder:text-slate-500 focus:border-indigo-500 focus:outline-hidden focus:ring-2 focus:ring-indigo-500/20"
                />
              </div>

              <div className="space-y-1.5">
                <label
                  htmlFor={threadIdInputId}
                  className="block text-xs font-semibold text-slate-700"
                >
                  {vi.notifications.threadIdLabel}
                </label>
                <input
                  id={threadIdInputId}
                  type="text"
                  inputMode="numeric"
                  value={telegramThreadIdStr}
                  onChange={(e) => setTelegramThreadIdStr(e.target.value)}
                  placeholder={vi.notifications.threadIdPlaceholder}
                  className="min-h-11 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 placeholder:text-slate-500 focus:border-indigo-500 focus:outline-hidden focus:ring-2 focus:ring-indigo-500/20"
                />
              </div>
            </div>
            <p className="text-xs text-slate-600 break-words">{vi.notifications.chatIdHint}</p>

            <fieldset className="space-y-2 border-t border-slate-100 pt-3">
              <legend className="text-xs font-bold uppercase tracking-wide text-slate-700">
                {vi.notifications.eventsTitle}
              </legend>

              <div className="grid grid-cols-1 gap-1.5">
                <label className="flex min-h-11 cursor-pointer items-center gap-3 rounded-lg px-2.5 py-1.5 text-sm text-slate-800 hover:bg-slate-50">
                  <input
                    type="checkbox"
                    checked={notifyPublicBooking}
                    onChange={(e) => setNotifyPublicBooking(e.target.checked)}
                    className="h-6 w-6 shrink-0 rounded border-slate-300 accent-indigo-600 focus:ring-indigo-500"
                  />
                  <span className="min-w-0 flex-1 break-words">{vi.notifications.eventPublicBooking}</span>
                </label>

                <label className="flex min-h-11 cursor-pointer items-center gap-3 rounded-lg px-2.5 py-1.5 text-sm text-slate-800 hover:bg-slate-50">
                  <input
                    type="checkbox"
                    checked={notifyCheckoutTurnover}
                    onChange={(e) => setNotifyCheckoutTurnover(e.target.checked)}
                    className="h-6 w-6 shrink-0 rounded border-slate-300 accent-indigo-600 focus:ring-indigo-500"
                  />
                  <span className="min-w-0 flex-1 break-words">{vi.notifications.eventCheckoutTurnover}</span>
                </label>

                <label className="flex min-h-11 cursor-pointer items-center gap-3 rounded-lg px-2.5 py-1.5 text-sm text-slate-800 hover:bg-slate-50">
                  <input
                    type="checkbox"
                    checked={notifyTaskAssigned}
                    onChange={(e) => setNotifyTaskAssigned(e.target.checked)}
                    className="h-6 w-6 shrink-0 rounded border-slate-300 accent-indigo-600 focus:ring-indigo-500"
                  />
                  <span className="min-w-0 flex-1 break-words">{vi.notifications.eventTaskAssigned}</span>
                </label>

                <label className="flex min-h-11 cursor-pointer items-center gap-3 rounded-lg px-2.5 py-1.5 text-sm text-slate-800 hover:bg-slate-50">
                  <input
                    type="checkbox"
                    checked={notifyMaintenanceReported}
                    onChange={(e) => setNotifyMaintenanceReported(e.target.checked)}
                    className="h-6 w-6 shrink-0 rounded border-slate-300 accent-indigo-600 focus:ring-indigo-500"
                  />
                  <span className="min-w-0 flex-1 break-words">{vi.notifications.eventMaintenanceReported}</span>
                </label>

                <label className="flex min-h-11 cursor-pointer items-center gap-3 rounded-lg px-2.5 py-1.5 text-sm text-slate-800 hover:bg-slate-50">
                  <input
                    type="checkbox"
                    checked={notifyMaintenanceAssigned}
                    onChange={(e) => setNotifyMaintenanceAssigned(e.target.checked)}
                    className="h-6 w-6 shrink-0 rounded border-slate-300 accent-indigo-600 focus:ring-indigo-500"
                  />
                  <span className="min-w-0 flex-1 break-words">{vi.notifications.eventMaintenanceAssigned}</span>
                </label>
              </div>
            </fieldset>

            <div className="flex flex-col-reverse sm:flex-row sm:justify-end gap-2.5 border-t border-slate-100 pt-3">
              <button
                type="button"
                disabled={isDemoMode || loading || mutationPending || !serverTelegramConfigured}
                onClick={handleTestTelegram}
                className="inline-flex min-h-11 items-center justify-center gap-2 rounded-lg border border-slate-300 bg-white px-4 py-2 text-sm font-semibold text-slate-700 hover:bg-slate-50 disabled:cursor-not-allowed disabled:opacity-50"
              >
                <Send className="h-4 w-4 shrink-0" />
                <span>{vi.notifications.testTelegram}</span>
              </button>

              <button
                type="submit"
                disabled={isDemoMode || loading || mutationPending}
                className="inline-flex min-h-11 items-center justify-center gap-2 rounded-lg bg-indigo-600 px-4 py-2 text-sm font-semibold text-white hover:bg-indigo-700 disabled:cursor-not-allowed disabled:opacity-50"
              >
                <span>{vi.notifications.saveConfig}</span>
              </button>
            </div>
          </form>
          );
        })()}
      </div>
    </Modal>
  );
};
