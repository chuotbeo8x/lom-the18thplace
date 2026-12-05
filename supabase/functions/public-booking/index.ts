// @ts-ignore Deno npm specifier
import postgres from 'npm:postgres@3.4.7';
import {
  consumePublicRateLimit,
  createPublicBooking,
  getPublicCatalog,
  getPublicSpaceCalendar,
  listPublicLocations,
  quotePublicBooking,
  searchPublicAvailability,
} from './execute.ts';
import { handler } from './handler.ts';

declare const Deno: {
  env: { get(name: string): string | undefined };
  serve(fn: (req: Request) => Promise<Response>): void;
};

const env = (name: string) => {
  const v = Deno.env.get(name);
  if (!v) throw new Error('Missing server configuration');
  return v;
};

const sql = postgres(env('SUPABASE_DB_URL'), {
  prepare: false,
  max: 5,
  connect_timeout: 10,
  idle_timeout: 20,
  ssl: 'require',
});

const turnstileSecret = Deno.env.get('TURNSTILE_SECRET_KEY')?.trim() || '';
const maxPendingRaw = Number(Deno.env.get('PUBLIC_BOOKING_MAX_PENDING_PER_PHONE') ?? '3');
const maxPendingPerPhone = Number.isInteger(maxPendingRaw) && maxPendingRaw >= 1 && maxPendingRaw <= 20 ? maxPendingRaw : 3;

async function verifyTurnstileToken(token: string, remoteIp: string | null): Promise<boolean> {
  if (!turnstileSecret) return false;
  const form = new URLSearchParams();
  form.set('secret', turnstileSecret);
  form.set('response', token);
  if (remoteIp) form.set('remoteip', remoteIp);

  const response = await fetch('https://challenges.cloudflare.com/turnstile/v0/siteverify', {
    method: 'POST',
    body: form,
    signal: AbortSignal.timeout(8000),
  });
  if (!response.ok) return false;
  const payload = (await response.json()) as { success?: boolean };
  return payload?.success === true;
}

Deno.serve(
  handler(
    {
      listLocations: () => listPublicLocations(sql),
      getCatalog: (params) => getPublicCatalog(sql, params),
      getSpaceCalendar: (params) => getPublicSpaceCalendar(sql, params),
      searchAvailability: (params) => searchPublicAvailability(sql, params),
      quoteBooking: (input) => quotePublicBooking(sql, input),
      createBooking: (input) => createPublicBooking(sql, input, maxPendingPerPhone),
      consumeRateLimit: (key, bucket, limit, windowSeconds) =>
        consumePublicRateLimit(sql, key, bucket, limit, windowSeconds),
      verifyTurnstile: verifyTurnstileToken,
    },
    {
      allowedOrigins: (Deno.env.get('PUBLIC_BOOKING_ALLOWED_ORIGINS') ?? '').split(','),
      requireAllowedOrigins: Boolean(Deno.env.get('DENO_DEPLOYMENT_ID')),
      requireTurnstile: Boolean(turnstileSecret || Deno.env.get('DENO_DEPLOYMENT_ID')),
    },
  ),
);
