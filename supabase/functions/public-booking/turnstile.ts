export const TURNSTILE_SITEVERIFY_URL = 'https://challenges.cloudflare.com/turnstile/v0/siteverify';

type FetchLike = (url: string, init: { method: string; body: URLSearchParams; signal?: AbortSignal }) => Promise<{
  ok: boolean;
  json(): Promise<unknown>;
}>;

/**
 * Asks Cloudflare whether a Turnstile token is valid. Without a secret every token is
 * refused, so a missing setting can never let bookings through unchecked.
 */
export function createTurnstileVerifier(secret: string, fetchImpl: FetchLike, timeoutMs = 8000) {
  const cleanSecret = secret.trim();
  return async (token: string, remoteIp: string | null): Promise<boolean> => {
    if (!cleanSecret) return false;
    const form = new URLSearchParams();
    form.set('secret', cleanSecret);
    form.set('response', token);
    if (remoteIp) form.set('remoteip', remoteIp);

    const response = await fetchImpl(TURNSTILE_SITEVERIFY_URL, {
      method: 'POST',
      body: form,
      signal: AbortSignal.timeout(timeoutMs),
    });
    if (!response.ok) return false;
    const payload = (await response.json()) as { success?: boolean } | null;
    return payload?.success === true;
  };
}
