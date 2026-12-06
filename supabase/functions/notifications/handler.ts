import { isAllowedPushEndpoint, isValidPushKeys } from './webPush.ts';

export class NotificationError extends Error {
  constructor(public code: string, public status = 400) {
    super(code);
  }
}

export type AuthIdentity = string | { userId: string; mustChangePassword?: boolean };

export type NotificationActionInput =
  | { action: 'status'; organizationId: string }
  | {
      action: 'subscribe';
      organizationId: string;
      endpoint: string;
      p256dh: string;
      auth: string;
      userAgent: string;
    }
  | { action: 'unsubscribe'; organizationId: string; endpoint: string }
  | { action: 'test_push'; organizationId: string; endpoint?: string }
  | {
      action: 'save_channel';
      organizationId: string;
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
  | {
      action: 'test_telegram';
      organizationId: string;
      locationId: string | null;
      telegramChatId?: string | null;
      telegramThreadId?: number | null;
    }
  | { action: 'drain'; organizationId: string };

export interface NotificationDependencies {
  authenticate(token: string): Promise<AuthIdentity | null>;
  consumeRateLimit(actor: string, bucket: string, limit: number, windowSeconds: number): Promise<boolean>;
  execute(actor: string, input: NotificationActionInput): Promise<Record<string, unknown>>;
  internalDrain(organizationId: string | null): Promise<Record<string, unknown>>;
}

export interface NotificationHandlerOptions {
  allowedOrigins?: string[];
  requireAllowedOrigins?: boolean;
  internalSecret?: string;
}

const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const chatIdPattern = /^-?[0-9]{5,20}$/;
const encoder = new TextEncoder();

export function constantTimeEqual(a: string, b: string): boolean {
  const bytesA = encoder.encode(a);
  const bytesB = encoder.encode(b);
  if (bytesA.length !== bytesB.length || bytesA.length === 0) return false;
  let diff = 0;
  for (let i = 0; i < bytesA.length; i += 1) {
    diff |= bytesA[i] ^ bytesB[i];
  }
  return diff === 0;
}

function parseOptionalChatId(raw: unknown): string | null {
  if (raw === undefined || raw === null) return null;
  if (typeof raw !== 'string') throw new NotificationError('notifications_invalid_telegram_chat_id');
  const trimmed = raw.trim();
  if (!trimmed) return null;
  if (!chatIdPattern.test(trimmed)) {
    throw new NotificationError('notifications_invalid_telegram_chat_id');
  }
  return trimmed;
}

function parseOptionalThreadId(raw: unknown): number | null {
  if (raw === undefined || raw === null || raw === '') return null;
  const num = typeof raw === 'number' ? raw : Number(String(raw).trim());
  if (!Number.isInteger(num) || num <= 0 || num > 2147483647) {
    throw new NotificationError('notifications_invalid_telegram_thread_id');
  }
  return num;
}

function parseBool(value: unknown, fallback: boolean): boolean {
  if (value === undefined) return fallback;
  if (typeof value !== 'boolean') throw new NotificationError('notifications_invalid_request');
  return value;
}

export function parseNotificationInput(value: unknown): NotificationActionInput {
  const v = value as Record<string, any>;
  if (!v || typeof v.action !== 'string' || !uuid.test(String(v.organizationId ?? ''))) {
    throw new NotificationError('notifications_invalid_request');
  }
  const organizationId = String(v.organizationId);

  switch (v.action) {
    case 'status':
      return { action: 'status', organizationId };

    case 'drain':
      return { action: 'drain', organizationId };

    case 'subscribe': {
      const sub = v.subscription;
      if (!sub || typeof sub !== 'object') throw new NotificationError('notifications_invalid_subscription');
      const endpoint = typeof sub.endpoint === 'string' ? sub.endpoint.trim() : '';
      const p256dh = typeof sub.keys?.p256dh === 'string' ? sub.keys.p256dh.trim() : '';
      const auth = typeof sub.keys?.auth === 'string' ? sub.keys.auth.trim() : '';
      if (!isAllowedPushEndpoint(endpoint) || !isValidPushKeys(p256dh, auth)) {
        throw new NotificationError('notifications_invalid_subscription');
      }
      const userAgent = typeof v.userAgent === 'string' ? v.userAgent.slice(0, 500) : '';
      return { action: 'subscribe', organizationId, endpoint, p256dh, auth, userAgent };
    }

    case 'unsubscribe': {
      const endpoint = typeof v.endpoint === 'string' ? v.endpoint.trim() : '';
      if (!endpoint || endpoint.length > 2048 || !endpoint.startsWith('https://')) {
        throw new NotificationError('notifications_invalid_subscription');
      }
      return { action: 'unsubscribe', organizationId, endpoint };
    }

    case 'test_push': {
      const endpoint =
        typeof v.endpoint === 'string' && v.endpoint.trim()
          ? v.endpoint.trim()
          : undefined;
      if (endpoint && !isAllowedPushEndpoint(endpoint)) {
        throw new NotificationError('notifications_invalid_subscription');
      }
      return { action: 'test_push', organizationId, ...(endpoint ? { endpoint } : {}) };
    }

    case 'save_channel': {
      let locationId: string | null = null;
      if (v.locationId !== undefined && v.locationId !== null && v.locationId !== '') {
        if (typeof v.locationId !== 'string' || !uuid.test(v.locationId)) {
          throw new NotificationError('notifications_invalid_request');
        }
        locationId = v.locationId;
      }
      const telegramEnabled = parseBool(v.telegramEnabled, false);
      const telegramChatId = parseOptionalChatId(v.telegramChatId);
      const telegramThreadId = parseOptionalThreadId(v.telegramThreadId);
      if (telegramEnabled && !telegramChatId) {
        throw new NotificationError('notifications_telegram_chat_id_required');
      }
      return {
        action: 'save_channel',
        organizationId,
        locationId,
        telegramEnabled,
        telegramChatId,
        telegramThreadId,
        webPushEnabled: parseBool(v.webPushEnabled, true),
        notifyPublicBooking: parseBool(v.notifyPublicBooking, true),
        notifyCheckoutTurnover: parseBool(v.notifyCheckoutTurnover, true),
        notifyTaskAssigned: parseBool(v.notifyTaskAssigned, true),
        notifyMaintenanceReported: parseBool(v.notifyMaintenanceReported, true),
        notifyMaintenanceAssigned: parseBool(v.notifyMaintenanceAssigned, true),
      };
    }

    case 'test_telegram': {
      let locationId: string | null = null;
      if (v.locationId !== undefined && v.locationId !== null && v.locationId !== '') {
        if (typeof v.locationId !== 'string' || !uuid.test(v.locationId)) {
          throw new NotificationError('notifications_invalid_request');
        }
        locationId = v.locationId;
      }
      const telegramChatId =
        v.telegramChatId !== undefined ? parseOptionalChatId(v.telegramChatId) : undefined;
      const telegramThreadId =
        v.telegramThreadId !== undefined ? parseOptionalThreadId(v.telegramThreadId) : undefined;
      return {
        action: 'test_telegram',
        organizationId,
        locationId,
        ...(telegramChatId !== undefined ? { telegramChatId } : {}),
        ...(telegramThreadId !== undefined ? { telegramThreadId } : {}),
      };
    }

    default:
      throw new NotificationError('notifications_invalid_request');
  }
}

export function handler(deps: NotificationDependencies, options: NotificationHandlerOptions = {}) {
  const allowed = (options.allowedOrigins ?? []).map((origin) => origin.trim().replace(/\/$/, '')).filter(Boolean);
  const failClosedCors = options.requireAllowedOrigins === true && allowed.length === 0;
  const baseHeaders = {
    'Access-Control-Allow-Headers': 'authorization, apikey, content-type, x-client-info',
    'Access-Control-Allow-Methods': 'POST, OPTIONS',
    'Content-Type': 'application/json',
    'Cache-Control': 'no-store',
    Vary: 'Origin',
  };

  return async (req: Request): Promise<Response> => {
    const origin = req.headers.get('origin');
    const originAllowed = !failClosedCors && (allowed.length === 0 || (origin !== null && allowed.includes(origin)));
    const headers: Record<string, string> = { ...baseHeaders };
    if (!failClosedCors && allowed.length === 0) headers['Access-Control-Allow-Origin'] = '*';
    else if (origin && originAllowed) headers['Access-Control-Allow-Origin'] = origin;

    if (origin !== null && !originAllowed) {
      return new Response(JSON.stringify({ error: 'notifications_origin_not_allowed' }), { status: 403, headers });
    }
    if (req.method === 'OPTIONS') return new Response(null, { status: 204, headers });

    try {
      if (req.method !== 'POST') throw new NotificationError('notifications_method_not_allowed', 405);

      const internalSecretHeader = req.headers.get('x-notification-secret');
      if (origin === null && internalSecretHeader !== null) {
        const expectedSecret = options.internalSecret?.trim() ?? '';
        if (!expectedSecret || !constantTimeEqual(internalSecretHeader, expectedSecret)) {
          throw new NotificationError('notifications_not_authenticated', 401);
        }
        const rawText = await req.text();
        if (rawText.length > 4000) throw new NotificationError('notifications_invalid_request');
        let parsed: Record<string, any> = {};
        if (rawText.trim()) {
          try {
            parsed = JSON.parse(rawText);
          } catch {
            throw new NotificationError('notifications_invalid_request');
          }
        }
        if (parsed.action !== undefined && parsed.action !== 'drain') {
          throw new NotificationError('notifications_invalid_request');
        }
        const orgId =
          parsed.organizationId !== undefined && parsed.organizationId !== null && parsed.organizationId !== ''
            ? String(parsed.organizationId)
            : null;
        if (orgId !== null && !uuid.test(orgId)) {
          throw new NotificationError('notifications_invalid_request');
        }
        const result = await deps.internalDrain(orgId);
        return new Response(JSON.stringify(result), { headers });
      }

      const token = req.headers.get('authorization')?.match(/^Bearer (.+)$/i)?.[1];
      if (!token || token.length > 4096 || /\s/.test(token)) {
        throw new NotificationError('notifications_not_authenticated', 401);
      }

      const identity = await deps.authenticate(token);
      const actor = typeof identity === 'string' ? identity : identity?.userId ?? null;
      const mustChangePassword =
        typeof identity === 'object' && identity !== null && identity.mustChangePassword === true;
      if (!actor) throw new NotificationError('notifications_not_authenticated', 401);
      if (mustChangePassword) throw new NotificationError('notifications_password_change_required', 403);

      const rawText = await req.text();
      if (rawText.length > 16000) throw new NotificationError('notifications_invalid_request');
      let parsed: unknown;
      try {
        parsed = JSON.parse(rawText);
      } catch {
        throw new NotificationError('notifications_invalid_request');
      }

      const input = parseNotificationInput(parsed);
      const rateConfig: Record<NotificationActionInput['action'], [number, number]> = {
        status: [60, 60],
        drain: [60, 60],
        subscribe: [20, 60],
        unsubscribe: [20, 60],
        save_channel: [20, 60],
        test_push: [5, 60],
        test_telegram: [5, 60],
      };
      const [limit, windowSec] = rateConfig[input.action];
      if (!(await deps.consumeRateLimit(actor, `notifications:${input.action}`, limit, windowSec))) {
        throw new NotificationError('notifications_rate_limited', 429);
      }

      const result = await deps.execute(actor, input);
      return new Response(JSON.stringify(result), { headers });
    } catch (error) {
      const code = error instanceof NotificationError ? error.code : 'notifications_operation_failed';
      return new Response(JSON.stringify({ error: code }), {
        status: error instanceof NotificationError ? error.status : 500,
        headers,
      });
    }
  };
}
