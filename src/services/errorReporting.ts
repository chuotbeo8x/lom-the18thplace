// Error monitoring, opt-in. Nothing is loaded or sent unless VITE_SENTRY_DSN is set at
// build time; the SDK is then fetched as a separate chunk so the default bundle is
// unchanged.
//
// Privacy: guest and staff details must never leave the device. We collect no user
// info, cookies, headers, bodies or query parameters, identify people only by their internal id, strip query strings and fragments
// from URLs (Supabase REST filters can contain names or phone numbers), drop console
// and all DOM interaction breadcrumbs, and mask e-mail addresses and phone numbers in messages.

type Sentry = typeof import('@sentry/react');

let sentry: Sentry | null = null;
const pending: Array<(s: Sentry) => void> = [];

const EMAIL = /[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}/gi;
const PHONE = /(?:\+(?:[1-9]\d{0,2})|0)(?:[\s.-]?\d){7,12}\b/g;
const JWT = /\beyJ[A-Za-z0-9_-]{8,}\.[A-Za-z0-9_-]{8,}\.[A-Za-z0-9_-]{8,}\b/g;
const BEARER = /\bBearer\s+[A-Za-z0-9._~+/=-]{8,}/gi;

/** Mask e-mail addresses, phone numbers, JWTs, and Bearer tokens. */
export function scrubText(text: string): string {
  return text
    .replace(JWT, '[jwt]')
    .replace(BEARER, 'Bearer [token]')
    .replace(EMAIL, '[email]')
    .replace(PHONE, '[phone]');
}

/** Keep scheme, host and path only, and redact any inline tokens/PII in the path. */
export function scrubUrl(url: string): string {
  try {
    const parsed = new URL(url, 'http://local');
    const clean = parsed.origin === 'http://local' ? parsed.pathname : `${parsed.origin}${parsed.pathname}`;
    return scrubText(clean);
  } catch {
    return scrubText(url.split(/[?#]/)[0]);
  }
}

function scrubValue(value: unknown, depth = 0): unknown {
  if (depth > 4 || value === null || value === undefined) return value;
  if (typeof value === 'string') return scrubText(value);
  if (Array.isArray(value)) return value.map((entry) => scrubValue(entry, depth + 1));
  if (typeof value === 'object') {
    const out: Record<string, unknown> = {};
    for (const [key, entry] of Object.entries(value as Record<string, unknown>)) {
      if ((key === 'url' || key === 'to') && typeof entry === 'string') {
        out[key] = scrubUrl(entry);
      } else if (key === 'from' && typeof entry === 'string') {
        out[key] = undefined;
      } else {
        out[key] = scrubValue(entry, depth + 1);
      }
    }
    return out;
  }
  return value;
}

type ScrubbableEvent = {
  message?: string;
  transaction?: string;
  tags?: Record<string, unknown>;
  user?: { id?: string | number } & Record<string, unknown>;
  request?: { url?: string; query_string?: unknown; cookies?: unknown; headers?: unknown; data?: unknown };
  exception?: { values?: Array<{ value?: string }> };
  breadcrumbs?: Array<{ category?: string; message?: string; data?: Record<string, unknown> }>;
  extra?: Record<string, unknown>;
  contexts?: Record<string, unknown>;
};

/** Remove personal data from an event before it is sent. */
export function scrubEvent<T extends ScrubbableEvent>(event: T): T {
  if (event.message) event.message = scrubText(event.message);
  if (event.transaction) {
    event.transaction = /^(?:https?:\/\/|\/)/i.test(event.transaction)
      ? scrubUrl(event.transaction)
      : scrubText(event.transaction.split(/[?#]/)[0]);
  }
  if (event.tags) event.tags = scrubValue(event.tags) as Record<string, unknown>;
  if (event.user) event.user = event.user.id !== undefined ? { id: event.user.id } : {};
  if (event.request) {
    if (event.request.url) event.request.url = scrubUrl(event.request.url);
    delete event.request.query_string;
    delete event.request.cookies;
    delete event.request.headers;
    delete event.request.data;
  }
  for (const value of event.exception?.values ?? []) if (value.value) value.value = scrubText(value.value);
  if (event.extra) event.extra = scrubValue(event.extra) as Record<string, unknown>;
  if (event.contexts) event.contexts = scrubValue(event.contexts) as Record<string, unknown>;
  if (Array.isArray(event.breadcrumbs)) {
    event.breadcrumbs = event.breadcrumbs
      .map((crumb) => scrubBreadcrumb(crumb))
      .filter((crumb): crumb is NonNullable<typeof crumb> => crumb !== null);
  }
  return event;
}

type Breadcrumb = { category?: string; message?: string; data?: Record<string, unknown> };

/** Drop or clean a breadcrumb; null drops it. */
export function scrubBreadcrumb<T extends Breadcrumb>(crumb: T): T | null {
  // DOM breadcrumbs (ui.click, ui.input, ...) describe the element that was used, and
  // its title or aria-label can name a guest (e.g. a booking on the calendar).
  if (crumb.category === 'console' || crumb.category?.startsWith('ui.')) return null;
  if (crumb.data) crumb.data = scrubValue(crumb.data) as Record<string, unknown>;
  if (crumb.message) crumb.message = scrubText(crumb.message);
  return crumb;
}

/** Start error monitoring when a DSN is configured. Safe to call more than once. */
export async function initErrorReporting(): Promise<void> {
  const dsn = import.meta.env.VITE_SENTRY_DSN as string | undefined;
  if (!dsn || sentry) return;
  const module = await import('@sentry/react');
  module.init({
    dsn,
    environment: (import.meta.env.VITE_SENTRY_ENVIRONMENT as string | undefined) || import.meta.env.MODE,
    release: import.meta.env.VITE_APP_RELEASE as string | undefined,
    // Collect nothing beyond the error itself; beforeSend/beforeBreadcrumb scrub the rest.
    dataCollection: {
      userInfo: false, cookies: false, httpHeaders: false, httpBodies: [], urlQueryParams: false,
      graphQL: { document: false, variables: false },
    },
    tracesSampleRate: 0,
    beforeSend: (event) => scrubEvent(event),
    beforeBreadcrumb: (crumb) => scrubBreadcrumb(crumb),
  });
  sentry = module;
  pending.splice(0).forEach((run) => run(module));
}

const withSentry = (run: (s: Sentry) => void) => { if (sentry) run(sentry); else if (import.meta.env.VITE_SENTRY_DSN) pending.push(run); };

/** Report an error that was caught (render crash, failed action). No-op when monitoring is off. */
export function reportError(error: unknown, context?: Record<string, string>): void {
  withSentry((s) => s.captureException(error, context ? { tags: context } : undefined));
}

/** Tag events with the signed-in person's internal id and roles (never name or e-mail). */
export function setReportingUser(person: { id: string; roles: readonly string[] } | null): void {
  withSentry((s) => {
    s.setUser(person ? { id: person.id } : null);
    s.setTag('roles', person ? [...person.roles].sort().join(',') : 'signed_out');
  });
}
