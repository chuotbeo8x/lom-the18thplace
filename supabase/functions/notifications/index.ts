// Deno resolves these pinned npm imports; this file is not in the Vite graph.
// @ts-ignore Deno npm specifier
import { createClient } from 'npm:@supabase/supabase-js@2.115.0';
// @ts-ignore Deno npm specifier
import postgres from 'npm:postgres@3.4.7';
import {
  consumeNotificationRateLimit,
  drainPendingEvents,
  executeNotifications,
  type NotificationServerConfig,
} from './execute.ts';
import { handler } from './handler.ts';

declare const Deno: {
  env: { get(name: string): string | undefined };
  serve(fn: (req: Request) => Promise<Response>): void;
};

const env = (name: string) => {
  const value = Deno.env.get(name);
  if (!value) throw new Error('Missing server configuration');
  return value;
};

const auth = createClient(env('SUPABASE_URL'), env('SUPABASE_SERVICE_ROLE_KEY'), {
  auth: { persistSession: false, autoRefreshToken: false },
  global: {
    fetch: (url: RequestInfo | URL, init?: RequestInit) =>
      fetch(url, { ...init, signal: AbortSignal.timeout(10000) }),
  },
});

const sql = postgres(env('SUPABASE_DB_URL'), {
  prepare: false,
  max: 5,
  connect_timeout: 10,
  idle_timeout: 20,
  ssl: 'require',
});

const serverConfig: NotificationServerConfig = {
  vapidPublicKey: (Deno.env.get('VAPID_PUBLIC_KEY') ?? '').trim(),
  vapidPrivateKey: (Deno.env.get('VAPID_PRIVATE_KEY') ?? '').trim(),
  vapidSubject: (Deno.env.get('VAPID_SUBJECT') ?? 'mailto:ops@the18thplace.vn').trim(),
  telegramBotToken: (Deno.env.get('TELEGRAM_BOT_TOKEN') ?? '').trim(),
  appUrl: (Deno.env.get('LOM_APP_URL') ?? 'https://lom-the18thplace.vercel.app').trim(),
};

const allowedOriginsRaw =
  Deno.env.get('NOTIFICATIONS_ALLOWED_ORIGINS') ??
  Deno.env.get('STAFF_ACCOUNTS_ALLOWED_ORIGINS') ??
  '';

const internalSecret =
  (Deno.env.get('NOTIFICATION_WEBHOOK_SECRET') ?? Deno.env.get('SUPABASE_SERVICE_ROLE_KEY') ?? '').trim();

const JWT_PATTERN = /^[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+$/;

Deno.serve(
  handler(
    {
      async authenticate(token) {
        if (!JWT_PATTERN.test(token)) return null;
        const { data, error } = await auth.auth.getUser(token);
        if (error || !data.user?.id) return null;
        return {
          userId: data.user.id,
          mustChangePassword: data.user.app_metadata?.must_change_password === true,
        };
      },
      consumeRateLimit: (actor, bucket, limit, windowSeconds) =>
        consumeNotificationRateLimit(sql, actor, bucket, limit, windowSeconds),
      execute: (actor, input) => executeNotifications(sql, serverConfig, actor, input),
      internalDrain: (organizationId) => drainPendingEvents(sql, serverConfig, { organizationId }),
    },
    {
      allowedOrigins: allowedOriginsRaw.split(','),
      requireAllowedOrigins: Boolean(Deno.env.get('DENO_DEPLOYMENT_ID')),
      internalSecret,
    },
  ),
);
