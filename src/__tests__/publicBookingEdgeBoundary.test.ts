import { describe, expect, it, vi } from 'vitest';
import {
  handler,
  PublicBookingError,
  type PublicBookingDependencies,
} from '../../supabase/functions/public-booking/handler';
import {
  createPublicBooking,
  getPublicCatalog,
  getPublicSpaceCalendar,
  searchPublicAvailability,
} from '../../supabase/functions/public-booking/execute';

function makeDeps(overrides: Partial<PublicBookingDependencies> = {}): PublicBookingDependencies {
  return {
    listLocations: vi.fn(async () => [{ id: '11111111-1111-1111-1111-111111111111', name: 'Villa HN' }]),
    getCatalog: vi.fn(async () => ({ catalogVersion: 'abc123', locations: [] })),
    getSpaceCalendar: vi.fn(async () => ({ unavailableDates: [] })),
    searchAvailability: vi.fn(async () => ({ spaces: [] })),
    quoteBooking: vi.fn(async () => ({ totalAmount: 1000000 })),
    createBooking: vi.fn(async () => ({ bookingId: 'b-1', bookingCode: 'ABC123', bookingStatus: 'pending' })),
    consumeRateLimit: vi.fn(async () => true),
    verifyTurnstile: vi.fn(async () => true),
    ...overrides,
  };
}

const VALID_BODY = {
  locationId: '11111111-1111-1111-1111-111111111111',
  spaceIds: ['22222222-2222-2222-2222-222222222222'],
  checkIn: '2028-05-10',
  checkOut: '2028-05-12',
  guestCount: 2,
  customerName: 'Nguyễn Văn A',
  customerPhone: '0901234567',
  customerEmail: 'a@example.com',
  voucherCode: 'WELCOME10',
  turnstileToken: 'valid-turnstile-token',
};

describe('public-booking Edge Function HTTP & security boundaries', () => {
  it('enforces CORS allow-list and fails closed when requireAllowedOrigins is true', async () => {
    const fnClosed = handler(makeDeps(), { allowedOrigins: [], requireAllowedOrigins: true });
    const deniedNoList = await fnClosed(
      new Request('https://edge.test/public-booking/locations', { headers: { Origin: 'https://booking.the18thplace.vn' } }),
    );
    expect(deniedNoList.status).toBe(403);
    expect(await deniedNoList.json()).toMatchObject({ error: 'origin_not_allowed' });

    const fnAllow = handler(makeDeps(), { allowedOrigins: ['https://booking.the18thplace.vn'], requireAllowedOrigins: true });
    const deniedOther = await fnAllow(
      new Request('https://edge.test/public-booking/locations', { headers: { Origin: 'https://evil.example' } }),
    );
    expect(deniedOther.status).toBe(403);

    const allowed = await fnAllow(
      new Request('https://edge.test/public-booking/locations', { headers: { Origin: 'https://booking.the18thplace.vn' } }),
    );
    expect(allowed.status).toBe(200);
    expect(allowed.headers.get('Access-Control-Allow-Origin')).toBe('https://booking.the18thplace.vn');
    expect(allowed.headers.get('Cache-Control')).toBe('no-store');
  });

  it('rate limits callers before Turnstile verification or DB execution', async () => {
    const verifyTurnstile = vi.fn(async () => true);
    const createBooking = vi.fn();
    const fn = handler(
      makeDeps({
        consumeRateLimit: vi.fn(async () => false),
        verifyTurnstile,
        createBooking,
      }),
      { requireTurnstile: true },
    );

    const res = await fn(
      new Request('https://edge.test/public-booking/bookings', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'Idempotency-Key': 'idem-key-12345678' },
        body: JSON.stringify(VALID_BODY),
      }),
    );
    expect(res.status).toBe(429);
    expect(await res.json()).toMatchObject({ error: 'rate_limited' });
    expect(verifyTurnstile).not.toHaveBeenCalled();
    expect(createBooking).not.toHaveBeenCalled();
  });

  it('requires valid Turnstile, Idempotency-Key, and rejects honeypot spam', async () => {
    const createBooking = vi.fn();
    const fn = handler(
      makeDeps({
        verifyTurnstile: vi.fn(async (token) => token === 'good-token'),
        createBooking,
      }),
      { requireTurnstile: true },
    );

    const missingIdem = await fn(
      new Request('https://edge.test/public-booking/bookings', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ ...VALID_BODY, turnstileToken: 'good-token' }),
      }),
    );
    expect(missingIdem.status).toBe(400);
    expect(await missingIdem.json()).toMatchObject({ error: 'invalid_idempotency_key' });

    const botHoneypot = await fn(
      new Request('https://edge.test/public-booking/bookings', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'Idempotency-Key': 'idem-key-12345678' },
        body: JSON.stringify({ ...VALID_BODY, website: 'https://spam.invalid', turnstileToken: 'good-token' }),
      }),
    );
    expect(botHoneypot.status).toBe(400);
    expect(createBooking).not.toHaveBeenCalled();

    const missingTurnstile = await fn(
      new Request('https://edge.test/public-booking/bookings', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'Idempotency-Key': 'idem-key-12345678' },
        body: JSON.stringify({ ...VALID_BODY, turnstileToken: '' }),
      }),
    );
    expect(missingTurnstile.status).toBe(400);
    expect(await missingTurnstile.json()).toMatchObject({ error: 'turnstile_required' });

    const badTurnstile = await fn(
      new Request('https://edge.test/public-booking/bookings', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'Idempotency-Key': 'idem-key-12345678' },
        body: JSON.stringify({ ...VALID_BODY, turnstileToken: 'bad-token' }),
      }),
    );
    expect(badTurnstile.status).toBe(403);
    expect(await badTurnstile.json()).toMatchObject({ error: 'turnstile_verification_failed' });
    expect(createBooking).not.toHaveBeenCalled();
  });

  it('ignores client-supplied price/status fields and builds deterministic requestHash', async () => {
    const createBooking = vi.fn(async (input) => ({ id: 'b-1', hash: input.requestHash }));
    const fn = handler(makeDeps({ createBooking }), { requireTurnstile: false });

    const res1 = await fn(
      new Request('https://edge.test/public-booking/bookings', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'Idempotency-Key': 'idem-key-12345678' },
        body: JSON.stringify({ ...VALID_BODY, totalAmount: 1, discountAmount: 99999999, bookingStatus: 'confirmed' }),
      }),
    );
    const res2 = await fn(
      new Request('https://edge.test/public-booking/bookings', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'Idempotency-Key': 'idem-key-12345678' },
        body: JSON.stringify(VALID_BODY),
      }),
    );
    expect(res1.status).toBe(201);
    expect(res2.status).toBe(201);
    const call1 = createBooking.mock.calls[0][0];
    const call2 = createBooking.mock.calls[1][0];
    expect(call1).not.toHaveProperty('totalAmount');
    expect(call1).not.toHaveProperty('discountAmount');
    expect(call1).not.toHaveProperty('bookingStatus');
    expect(call1.requestHash).toBe(call2.requestHash);
  });

  it('maps SQLSTATE 23P01 and domain errors cleanly without leaking raw SQL errors', async () => {
    const sqlOverlap: any = {
      begin: async (cb: any) =>
        cb(async () => {
          throw Object.assign(new Error('conflicting key value violates exclusion constraint'), { code: '23P01' });
        }),
    };
    await expect(
      createPublicBooking(sqlOverlap, {
        idempotencyKey: 'idem-key-12345678',
        requestHash: 'hash',
        locationId: VALID_BODY.locationId,
        spaceIds: VALID_BODY.spaceIds,
        checkIn: VALID_BODY.checkIn,
        checkOut: VALID_BODY.checkOut,
        guestCount: 2,
        customerName: 'A',
        customerPhone: '0901234567',
        customerEmail: null,
        specialRequests: null,
        voucherCode: null,
      }),
    ).rejects.toMatchObject({ code: 'space_not_available', status: 409 });

    const sqlSecretCrash: any = async () => {
      throw new Error('postgres://secret-connection-string/db failed');
    };
    await expect(
      searchPublicAvailability(sqlSecretCrash, {
        locationId: VALID_BODY.locationId,
        checkIn: VALID_BODY.checkIn,
        checkOut: VALID_BODY.checkOut,
        guestCount: 2,
        voucherCode: null,
      }),
    ).rejects.toMatchObject({ code: 'public_booking_operation_failed', status: 503 });

    const fn = handler(
      makeDeps({
        createBooking: vi.fn(async () => {
          throw new PublicBookingError('phone_pending_limit_reached', 429);
        }),
      }),
      { requireTurnstile: false },
    );
    const phoneCapRes = await fn(
      new Request('https://edge.test/public-booking/bookings', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'Idempotency-Key': 'idem-key-12345678' },
        body: JSON.stringify(VALID_BODY),
      }),
    );
    expect(phoneCapRes.status).toBe(429);
    const json = await phoneCapRes.json();
    expect(json.error).toBe('phone_pending_limit_reached');
    expect(json.message).toContain('chờ xác nhận');
  });

  it('serves GET /catalog and GET /calendar with strict param validation, CORS, rate limit, and 405 enforcement', async () => {
    const getCatalog = vi.fn(async () => ({ catalogVersion: 'v1', locations: [] }));
    const getSpaceCalendar = vi.fn(async () => ({ unavailableDates: ['2028-05-10'] }));
    const fn = handler(makeDeps({ getCatalog, getSpaceCalendar }), {
      allowedOrigins: ['https://cms.the18thplace.vn'],
      requireAllowedOrigins: true,
    });

    const deniedOrigin = await fn(
      new Request('https://edge.test/public-booking/catalog', {
        headers: { Origin: 'https://evil.example' },
      }),
    );
    expect(deniedOrigin.status).toBe(403);

    const badCode = await fn(
      new Request('https://edge.test/public-booking/catalog?locationCode=hn%20bad', {
        headers: { Origin: 'https://cms.the18thplace.vn' },
      }),
    );
    expect(badCode.status).toBe(400);
    expect(await badCode.json()).toMatchObject({ error: 'invalid_location_code' });

    const okCatalog = await fn(
      new Request(
        `https://edge.test/public-booking/catalog?locationCode=hn&spaceId=${VALID_BODY.spaceIds[0]}`,
        { headers: { Origin: 'https://cms.the18thplace.vn' } },
      ),
    );
    expect(okCatalog.status).toBe(200);
    expect(okCatalog.headers.get('Access-Control-Allow-Origin')).toBe('https://cms.the18thplace.vn');
    expect(getCatalog).toHaveBeenCalledWith({
      locationCode: 'HN',
      locationId: null,
      spaceId: VALID_BODY.spaceIds[0],
    });

    const badCalDates = await fn(
      new Request(
        `https://edge.test/public-booking/calendar?locationId=${VALID_BODY.locationId}&spaceId=${VALID_BODY.spaceIds[0]}&from=2028-05-12&to=2028-05-10`,
      ),
    );
    expect(badCalDates.status).toBe(400);
    expect(await badCalDates.json()).toMatchObject({ error: 'invalid_dates' });

    const okCal = await fn(
      new Request(
        `https://edge.test/public-booking/calendar?locationId=${VALID_BODY.locationId}&spaceId=${VALID_BODY.spaceIds[0]}&from=2028-05-01&to=2028-05-31`,
      ),
    );
    expect(okCal.status).toBe(200);
    expect(getSpaceCalendar).toHaveBeenCalledWith({
      locationId: VALID_BODY.locationId,
      spaceId: VALID_BODY.spaceIds[0],
      from: '2028-05-01',
      to: '2028-05-31',
    });

    const postCatalog = await fn(
      new Request('https://edge.test/public-booking/catalog', { method: 'POST' }),
    );
    expect(postCatalog.status).toBe(405);
    const postCalendar = await fn(
      new Request('https://edge.test/public-booking/calendar', { method: 'POST' }),
    );
    expect(postCalendar.status).toBe(405);

    const rateLimitedFn = handler(makeDeps({ consumeRateLimit: vi.fn(async () => false) }));
    const limitedCatalog = await rateLimitedFn(new Request('https://edge.test/public-booking/catalog'));
    expect(limitedCatalog.status).toBe(429);

    const sqlError: any = async () => {
      throw new Error('calendar_range_too_long');
    };
    await expect(
      getPublicSpaceCalendar(sqlError, {
        locationId: VALID_BODY.locationId,
        spaceId: VALID_BODY.spaceIds[0],
        from: '2028-05-01',
        to: '2028-09-01',
      }),
    ).rejects.toMatchObject({ code: 'calendar_range_too_long', status: 400 });

    const sqlMissingLoc: any = async () => {
      throw new Error('location_not_available');
    };
    await expect(
      getPublicCatalog(sqlMissingLoc, { locationCode: 'MISSING', locationId: null, spaceId: null }),
    ).rejects.toMatchObject({ code: 'location_not_available', status: 404 });
  });

  it('honors x-lom-client-ip only when x-lom-proxy-secret matches and IP is valid', async () => {
    const consumeRateLimit = vi.fn(async () => true);
    const verifyTurnstile = vi.fn(async () => true);
    const fn = handler(
      makeDeps({ consumeRateLimit, verifyTurnstile }),
      {
        requireTurnstile: true,
        trustedProxySecret: 'proxy-secret-abc',
      },
    );

    const makeReq = (headers: Record<string, string>, idem: string) =>
      new Request('https://edge.test/public-booking/bookings', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'Idempotency-Key': idem,
          'cf-connecting-ip': '192.0.2.10',
          ...headers,
        },
        body: JSON.stringify({ ...VALID_BODY, turnstileToken: 'good-token' }),
      });

    // Two distinct visitors behind same proxy get distinct rate-limit keys and Turnstile remoteIp
    const resA = await fn(
      makeReq(
        { 'x-lom-proxy-secret': 'proxy-secret-abc', 'x-lom-client-ip': '203.0.113.1' },
        'proxy-idem-key-1',
      ),
    );
    const resB = await fn(
      makeReq(
        { 'x-lom-proxy-secret': 'proxy-secret-abc', 'x-lom-client-ip': '203.0.113.2' },
        'proxy-idem-key-2',
      ),
    );
    expect(resA.status).toBe(201);
    expect(resB.status).toBe(201);

    const keyA = (consumeRateLimit.mock.calls[0] as unknown as [string])[0];
    const keyB = (consumeRateLimit.mock.calls[1] as unknown as [string])[0];
    expect(keyA).not.toBe(keyB);
    expect(verifyTurnstile).toHaveBeenNthCalledWith(1, 'good-token', '203.0.113.1');
    expect(verifyTurnstile).toHaveBeenNthCalledWith(2, 'good-token', '203.0.113.2');

    // Wrong secret -> ignores x-lom-client-ip and falls back to cf-connecting-ip
    await fn(
      makeReq(
        { 'x-lom-proxy-secret': 'wrong-secret', 'x-lom-client-ip': '203.0.113.99' },
        'proxy-idem-key-3',
      ),
    );
    expect(verifyTurnstile).toHaveBeenNthCalledWith(3, 'good-token', '192.0.2.10');

    // Missing secret -> ignores x-lom-client-ip and falls back to cf-connecting-ip
    await fn(
      makeReq(
        { 'x-lom-client-ip': '203.0.113.77' },
        'proxy-idem-key-4',
      ),
    );
    expect(verifyTurnstile).toHaveBeenNthCalledWith(4, 'good-token', '192.0.2.10');

    // Valid secret but malformed IP -> ignores x-lom-client-ip and falls back to cf-connecting-ip
    await fn(
      makeReq(
        { 'x-lom-proxy-secret': 'proxy-secret-abc', 'x-lom-client-ip': 'not-an-ip' },
        'proxy-idem-key-5',
      ),
    );
    expect(verifyTurnstile).toHaveBeenNthCalledWith(5, 'good-token', '192.0.2.10');
  });
});

