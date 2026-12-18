import { describe, expect, it, vi } from 'vitest';
import { handler, type PublicBookingDependencies } from '../../supabase/functions/public-booking/handler';
import {
  createTurnstileVerifier,
  TURNSTILE_SITEVERIFY_URL,
} from '../../supabase/functions/public-booking/turnstile';

// Cloudflare's published Turnstile test values. The secrets answer the same way for any
// token: the first always passes, the second always fails. The dummy token is what the
// test site keys hand out in a browser.
const ALWAYS_PASS_SECRET = '1x0000000000000000000000000000000AA';
const ALWAYS_FAIL_SECRET = '2x0000000000000000000000000000000AA';
const DUMMY_TOKEN = 'XXXX.DUMMY.TOKEN.XXXX';

/** Stands in for Cloudflare's siteverify endpoint, answering the test secrets as Cloudflare does. */
function fakeSiteverify(status = 200) {
  return vi.fn(async (url: string, init: { method: string; body: URLSearchParams }) => {
    expect(url).toBe(TURNSTILE_SITEVERIFY_URL);
    expect(init.method).toBe('POST');
    const secret = init.body.get('secret');
    const success = secret === ALWAYS_PASS_SECRET;
    return {
      ok: status === 200,
      json: async () =>
        success ? { success: true } : { success: false, 'error-codes': ['invalid-input-response'] },
    };
  });
}

function makeDeps(verifyTurnstile: PublicBookingDependencies['verifyTurnstile']): PublicBookingDependencies {
  return {
    listLocations: vi.fn(async () => []),
    searchAvailability: vi.fn(async () => ({ spaces: [] })),
    quoteBooking: vi.fn(async () => ({ totalAmount: 1000000 })),
    createBooking: vi.fn(async () => ({ bookingId: 'b-1', bookingCode: 'ABC123', bookingStatus: 'pending' })),
    findBookingReplay: vi.fn(async () => null),
    consumeRateLimit: vi.fn(async () => true),
    verifyTurnstile,
  };
}

function bookingRequest(key: string, body: Record<string, unknown>) {
  return new Request('https://edge.test/public-booking/bookings', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', 'Idempotency-Key': key, 'x-forwarded-for': '203.0.113.7' },
    body: JSON.stringify({
      locationId: '11111111-1111-1111-1111-111111111111',
      spaceIds: ['22222222-2222-2222-2222-222222222222'],
      checkIn: '2028-05-10',
      checkOut: '2028-05-12',
      guestCount: 2,
      customerName: 'Khách thử',
      customerPhone: '0901234567',
      ...body,
    }),
  });
}

describe('public booking Turnstile check with Cloudflare test keys', () => {
  it('passes with the always-pass secret and sends the token and visitor IP', async () => {
    const siteverify = fakeSiteverify();
    const verify = createTurnstileVerifier(ALWAYS_PASS_SECRET, siteverify);
    await expect(verify(DUMMY_TOKEN, '203.0.113.7')).resolves.toBe(true);
    const sent = siteverify.mock.calls[0][1].body;
    expect(sent.get('response')).toBe(DUMMY_TOKEN);
    expect(sent.get('remoteip')).toBe('203.0.113.7');
  });

  it('fails with the always-fail secret, without a secret, and when Cloudflare answers with an error', async () => {
    await expect(createTurnstileVerifier(ALWAYS_FAIL_SECRET, fakeSiteverify())(DUMMY_TOKEN, null)).resolves.toBe(false);

    const unused = fakeSiteverify();
    await expect(createTurnstileVerifier('   ', unused)(DUMMY_TOKEN, null)).resolves.toBe(false);
    expect(unused).not.toHaveBeenCalled();

    await expect(createTurnstileVerifier(ALWAYS_PASS_SECRET, fakeSiteverify(500))(DUMMY_TOKEN, null)).resolves.toBe(false);
  });

  it('creates a web booking only when the check passes', async () => {
    const passDeps = makeDeps(createTurnstileVerifier(ALWAYS_PASS_SECRET, fakeSiteverify()));
    const passed = await handler(passDeps, { requireTurnstile: true })(
      bookingRequest('turnstile-pass-0001', { turnstileToken: DUMMY_TOKEN }),
    );
    expect(passed.status).toBe(201);
    expect(passDeps.createBooking).toHaveBeenCalledTimes(1);

    const failDeps = makeDeps(createTurnstileVerifier(ALWAYS_FAIL_SECRET, fakeSiteverify()));
    const failed = await handler(failDeps, { requireTurnstile: true })(
      bookingRequest('turnstile-fail-0001', { turnstileToken: DUMMY_TOKEN }),
    );
    expect(failed.status).toBe(403);
    expect(await failed.json()).toMatchObject({ error: 'turnstile_verification_failed' });
    expect(failDeps.createBooking).not.toHaveBeenCalled();

    const missing = await handler(failDeps, { requireTurnstile: true })(bookingRequest('turnstile-none-0001', {}));
    expect(missing.status).toBe(400);
    expect(await missing.json()).toMatchObject({ error: 'turnstile_required' });
    expect(failDeps.createBooking).not.toHaveBeenCalled();
  });

  it('refuses the booking and saves nothing when Cloudflare cannot be reached', async () => {
    const deps = makeDeps(
      createTurnstileVerifier(ALWAYS_PASS_SECRET, vi.fn(async () => {
        throw new Error('network down');
      })),
    );
    const res = await handler(deps, { requireTurnstile: true })(
      bookingRequest('turnstile-down-0001', { turnstileToken: DUMMY_TOKEN }),
    );
    expect(res.status).toBe(503);
    expect(deps.createBooking).not.toHaveBeenCalled();
  });
});
