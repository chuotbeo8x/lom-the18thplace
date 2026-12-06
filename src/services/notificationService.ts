import { requireSupabase } from '../lib/supabase';
import { vi } from '../locales/vi';

export function hasSupabaseClient(): boolean {
  try {
    return Boolean(requireSupabase());
  } catch {
    return false;
  }
}

export interface NotificationChannelConfig {
  id: string | null;
  locationId: string | null;
  telegramEnabled: boolean;
  telegramChatId: string | null;
  telegramThreadId: number | null;
  webPushEnabled: boolean;
  notifyPublicBooking: boolean;
  notifyCheckoutTurnover: boolean;
  notifyTaskAssigned: boolean;
  notifyMaintenanceReported: boolean;
  notifyMaintenanceAssigned: boolean;
}

export interface NotificationStatusResponse {
  canManageChannels: boolean;
  canManageOrgDefault?: boolean;
  capabilities: {
    webPushConfigured: boolean;
    vapidPublicKey: string | null;
    telegramConfigured: boolean;
  };
  subscriptions: Array<{
    id: string;
    endpoint: string;
    active: boolean;
    lastSuccessAt: string | null;
    updatedAt: string;
  }>;
  channel: NotificationChannelConfig;
  locationChannels?: NotificationChannelConfig[];
}

export interface SaveNotificationChannelInput {
  organizationId: string;
  locationId?: string | null;
  telegramEnabled: boolean;
  telegramChatId: string | null;
  telegramThreadId: number | null;
  webPushEnabled: boolean;
  notifyPublicBooking: boolean;
  notifyCheckoutTurnover: boolean;
  notifyTaskAssigned: boolean;
  notifyMaintenanceReported: boolean;
  notifyMaintenanceAssigned: boolean;
}

export interface TestTelegramInput {
  organizationId: string;
  locationId?: string | null;
  telegramChatId?: string | null;
  telegramThreadId?: number | null;
}

export function isWebPushSupported(): boolean {
  return (
    typeof window !== 'undefined' &&
    typeof Notification !== 'undefined' &&
    typeof navigator !== 'undefined' &&
    'serviceWorker' in navigator &&
    'PushManager' in window
  );
}

export function isIosNonStandalone(): boolean {
  if (typeof window === 'undefined' || typeof navigator === 'undefined') return false;
  const ua = navigator.userAgent || '';
  const isIos = /iPad|iPhone|iPod/i.test(ua);
  if (!isIos) return false;
  const standaloneMedia = typeof window.matchMedia === 'function' && window.matchMedia('(display-mode: standalone)').matches;
  const standaloneNav = (navigator as unknown as { standalone?: boolean }).standalone === true;
  return !standaloneMedia && !standaloneNav;
}

export function getBrowserPushPermission(): NotificationPermission | 'unsupported' {
  if (!isWebPushSupported()) return 'unsupported';
  return Notification.permission;
}

export function urlBase64ToUint8Array(base64Url: string): Uint8Array<ArrayBuffer> {
  const padding = '='.repeat((4 - (base64Url.length % 4)) % 4);
  const base64 = (base64Url + padding).replace(/-/g, '+').replace(/_/g, '/');
  const rawData = atob(base64);
  const output = new Uint8Array(new ArrayBuffer(rawData.length));
  for (let i = 0; i < rawData.length; i += 1) {
    output[i] = rawData.charCodeAt(i);
  }
  return output;
}

async function extractNotificationError(error: any): Promise<string> {
  try {
    const code = (await error?.context?.json())?.error ?? '';
    if (typeof code === 'string' && code in vi.notifications.errors) {
      return vi.notifications.errors[code];
    }
  } catch {
    // Ignore non-JSON error context
  }
  return vi.notifications.errors.fallback;
}

async function invokeNotifications<T>(body: Record<string, unknown>): Promise<T> {
  const { data, error } = await requireSupabase().functions.invoke('notifications', { body });
  if (error) {
    throw new Error(await extractNotificationError(error));
  }
  return data as T;
}

export async function getCurrentBrowserPushEndpoint(): Promise<string | null> {
  if (!isWebPushSupported()) return null;
  try {
    const existing = await navigator.serviceWorker.getRegistration();
    if (!existing) return null;
    const sub = await existing.pushManager.getSubscription();
    return sub?.endpoint ?? null;
  } catch {
    return null;
  }
}

export async function fetchNotificationStatus(organizationId: string): Promise<NotificationStatusResponse> {
  return invokeNotifications<NotificationStatusResponse>({
    action: 'status',
    organizationId,
  });
}

export async function subscribeWebPushDevice(
  organizationId: string,
  vapidPublicKey: string,
): Promise<{ endpoint: string }> {
  if (!isWebPushSupported()) {
    throw new Error(vi.notifications.deviceUnsupported);
  }
  if (!vapidPublicKey.trim()) {
    throw new Error(vi.notifications.serverPushMissing);
  }
  const permission = await Notification.requestPermission();
  if (permission !== 'granted') {
    throw new Error(vi.notifications.permissionDeniedHint);
  }

  let registration = await navigator.serviceWorker.getRegistration();
  if (!registration) {
    registration = await navigator.serviceWorker.register('/sw.js');
  }
  const readyReg = await navigator.serviceWorker.ready;
  const activeReg = readyReg ?? registration;

  let subscription = await activeReg.pushManager.getSubscription();
  if (!subscription) {
    subscription = await activeReg.pushManager.subscribe({
      userVisibleOnly: true,
      applicationServerKey: urlBase64ToUint8Array(vapidPublicKey.trim()),
    });
  }

  const serialized = subscription.toJSON();
  const endpoint = serialized.endpoint ?? subscription.endpoint;
  const p256dh = serialized.keys?.p256dh ?? '';
  const auth = serialized.keys?.auth ?? '';
  if (!endpoint || !p256dh || !auth) {
    throw new Error(vi.notifications.errors.notifications_invalid_subscription);
  }

  await invokeNotifications({
    action: 'subscribe',
    organizationId,
    subscription: { endpoint, keys: { p256dh, auth } },
    userAgent: navigator.userAgent,
  });

  return { endpoint };
}

export async function unsubscribeWebPushDevice(organizationId: string): Promise<void> {
  const endpoint = await getCurrentBrowserPushEndpoint();
  if (endpoint) {
    await invokeNotifications({
      action: 'unsubscribe',
      organizationId,
      endpoint,
    });
  }
  if (isWebPushSupported()) {
    try {
      const reg = await navigator.serviceWorker.getRegistration();
      const sub = await reg?.pushManager.getSubscription();
      if (sub) await sub.unsubscribe();
    } catch {
      // Server-side record already removed
    }
  }
}

export async function sendTestWebPush(organizationId: string, endpoint?: string): Promise<void> {
  await invokeNotifications({
    action: 'test_push',
    organizationId,
    ...(endpoint ? { endpoint } : {}),
  });
}

export async function saveNotificationChannel(
  input: SaveNotificationChannelInput,
): Promise<NotificationChannelConfig> {
  const res = await invokeNotifications<{ ok: boolean; channel: NotificationChannelConfig }>({
    action: 'save_channel',
    ...input,
  });
  return res.channel;
}

export async function sendTestTelegram(input: TestTelegramInput): Promise<void> {
  await invokeNotifications({
    action: 'test_telegram',
    ...input,
  });
}

export function kickNotificationDrain(organizationId: string | undefined | null): void {
  if (!organizationId) return;
  try {
    const client = requireSupabase();
    if (!client?.functions?.invoke) return;
    void client.functions
      .invoke('notifications', {
        body: { action: 'drain', organizationId },
      })
      .catch(() => {});
  } catch {
    // Best-effort instant dispatch only; never block caller mutations
  }
}
