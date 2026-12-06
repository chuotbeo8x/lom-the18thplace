// Hosted acceptance test for the public-booking Edge Function (TC-PUB-01..06).
// Opt-in only; creates disposable location/spaces/rules/vouchers/bookings under the target synthetic organization,
// exercises live HTTP endpoints, and removes the temporary location unless LOM_PUBLIC_TEST_KEEP_LOCATION=true.
import assert from 'node:assert/strict';
import { createClient } from '@supabase/supabase-js';

if (process.env.LOM_PUBLIC_TEST_CONFIRM !== 'disposable-fixtures') {
  console.error('BLOCKED: set LOM_PUBLIC_TEST_CONFIRM=disposable-fixtures before running hosted public-booking UAT.');
  process.exit(2);
}

const url = process.env.VITE_SUPABASE_URL;
const key = process.env.VITE_SUPABASE_PUBLISHABLE_KEY;
const orgCode = process.env.LOM_UAT_ORG_CODE;
const ownerEmail = process.env.LOM_UAT_OWNER_EMAIL;
const ownerPassword = process.env.LOM_UAT_OWNER_PASSWORD;
const runId = process.env.LOM_ACCEPTANCE_ID || String(Date.now());
const keepLocation = process.env.LOM_PUBLIC_TEST_KEEP_LOCATION === 'true';
const turnstileToken = process.env.LOM_PUBLIC_BOOKING_TURNSTILE_TOKEN?.trim() || '';

if (!url || !key || !orgCode || !ownerEmail || !ownerPassword) {
  throw new Error('Missing VITE_SUPABASE_URL, VITE_SUPABASE_PUBLISHABLE_KEY, LOM_UAT_ORG_CODE, LOM_UAT_OWNER_EMAIL, or LOM_UAT_OWNER_PASSWORD');
}

const apiBase = `${url.replace(/\/+$/, '')}/functions/v1/public-booking`;
const supabase = createClient(url, key, { auth: { persistSession: false, autoRefreshToken: false } });
const results = [];

const check = async (name, fn) => {
  try {
    await fn();
    results.push({ name, status: 'PASS' });
    console.log('PUBLIC_PASS', name);
  } catch (err) {
    results.push({ name, status: 'FAIL', error: err instanceof Error ? err.message : String(err) });
    console.error('PUBLIC_FAIL', name, err instanceof Error ? err.message : String(err));
    throw err;
  }
};

const data = async (promise, label) => {
  const res = await promise;
  if (res.error) throw new Error(`${label}: ${res.error.code || ''} ${res.error.message || res.error}`.trim());
  return res.data;
};

const rpc = (name, args) => data(supabase.rpc(name, args), `rpc:${name}`);

const addDaysIso = (baseIso, days) => {
  const [y, m, d] = baseIso.split('-').map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d + days));
  return dt.toISOString().slice(0, 10);
};

const todayVnIso = new Intl.DateTimeFormat('en-CA', {
  timeZone: 'Asia/Ho_Chi_Minh',
  year: 'numeric',
  month: '2-digit',
  day: '2-digit',
}).format(new Date());

const api = async (path, init = {}) => {
  const res = await fetch(`${apiBase}${path}`, init);
  const text = await res.text();
  let json = null;
  try {
    json = text ? JSON.parse(text) : null;
  } catch {
    json = text;
  }
  return { status: res.status, headers: res.headers, json };
};

let pubLocation;
let pubSpace;
let hiddenSpace;
const locCode = `PUB-${runId}`.toUpperCase().replace(/[^A-Z0-9_-]/g, '-').slice(0, 24);

try {
  await data(supabase.auth.signInWithPassword({ email: ownerEmail, password: ownerPassword }), 'owner login');
  const org = await data(supabase.from('organizations').select('*').eq('code', orgCode).single(), 'load org');

  pubLocation = await data(
    supabase.from('locations').insert({
      organization_id: org.id,
      name: `Public UAT Location ${runId}`,
      code: locCode,
      type: 'villa',
      description: 'Disposable public-booking gateway verification location',
      address: '18 Hang Bac, Hoan Kiem, Ha Noi',
      contact_phone: '0901234567',
      timezone: 'Asia/Ho_Chi_Minh',
      default_check_in_time: '14:00',
      default_check_out_time: '12:00',
      status: 'active',
    }).select('*').single(),
    'insert public location',
  );
  await rpc('update_location_booking_settings', {
    p_location_id: pubLocation.id,
    p_public_bookable: true,
    p_weekend_days: [5, 6],
  });

  const pubSpaceId = await rpc('create_space', {
    p_location_id: pubLocation.id,
    p_name: `Public Suite ${runId}`,
    p_code: `PUB101-${runId}`.slice(0, 20),
    p_type: 'bedroom',
    p_description: 'Publicly bookable test room',
    p_capacity: 4,
    p_floor_zone: 'Floor 1',
    p_images: [],
    p_amenities: ['Wi-Fi', 'Điều hòa'],
    p_operational_status: 'active',
    p_housekeeping_status: 'clean',
  });
  await rpc('update_space_pricing', {
    p_space_id: pubSpaceId,
    p_public_bookable: true,
    p_nightly_rate: 1_000_000,
    p_weekend_rate: 1_400_000,
    p_cleaning_fee: 150_000,
    p_included_guests: 2,
    p_extra_guest_fee: 200_000,
    p_currency: 'VND',
  });
  pubSpace = await data(supabase.from('spaces').select('*').eq('id', pubSpaceId).single(), 'read pubSpace');

  const hiddenSpaceId = await rpc('create_space', {
    p_location_id: pubLocation.id,
    p_name: `Internal Storage ${runId}`,
    p_code: `HID-${runId}`.slice(0, 20),
    p_type: 'warehouse',
    p_description: 'Hidden non-bookable space',
    p_capacity: 2,
    p_floor_zone: 'B1',
    p_images: [],
    p_amenities: [],
    p_operational_status: 'active',
    p_housekeeping_status: 'clean',
  });
  hiddenSpace = await data(supabase.from('spaces').select('*').eq('id', hiddenSpaceId).single(), 'read hiddenSpace');

  const holidayStart = addDaysIso(todayVnIso, 15);
  const holidayEnd = addDaysIso(todayVnIso, 25);
  await rpc('upsert_space_rate_rule', {
    p_id: null,
    p_location_id: pubLocation.id,
    p_space_id: null,
    p_name: 'Public Test Holiday +20%',
    p_rule_type: 'holiday',
    p_start_date: holidayStart,
    p_end_date: holidayEnd,
    p_days_of_week: null,
    p_adjustment_type: 'percent',
    p_adjustment_value: 20,
    p_min_nights: 1,
    p_allow_promotion: false,
    p_priority: 10,
    p_active: true,
  });

  await rpc('upsert_booking_voucher', {
    p_id: null,
    p_location_id: pubLocation.id,
    p_space_id: null,
    p_code: 'PUBTEST10',
    p_name: 'Public Test 10%',
    p_discount_type: 'percent',
    p_discount_value: 10,
    p_max_discount_amount: 300_000,
    p_min_subtotal: 0,
    p_min_nights: 2,
    p_valid_from: null,
    p_valid_to: null,
    p_max_uses: 50,
    p_allow_on_holiday: true,
    p_stackable_with_promotion: false,
    p_active: true,
  });

  const bookedIn = addDaysIso(todayVnIso, 5);
  const bookedOut = addDaysIso(todayVnIso, 7);
  const bookedMid = addDaysIso(todayVnIso, 6);
  const bookedId = await rpc('create_booking_with_spaces', {
    p_location_id: pubLocation.id,
    p_space_ids: [pubSpace.id],
    p_customer_name: `Public Confirmed PII ${runId}`,
    p_start_at: `${bookedIn}T14:00:00+07:00`,
    p_end_at: `${bookedOut}T12:00:00+07:00`,
    p_type: 'overnight',
    p_guest_count: 2,
    p_customer_phone: '0909998887',
    p_customer_email: 'pii-secret@example.test',
    p_base_amount: 2_000_000,
    p_total_amount: 2_000_000,
    p_currency: 'VND',
  });
  await rpc('set_booking_status', { p_booking_id: bookedId, p_status: 'confirmed' });

  const cancelledIn = addDaysIso(todayVnIso, 9);
  const cancelledOut = addDaysIso(todayVnIso, 11);
  const cancelledId = await rpc('create_booking_with_spaces', {
    p_location_id: pubLocation.id,
    p_space_ids: [pubSpace.id],
    p_customer_name: `Public Cancelled ${runId}`,
    p_start_at: `${cancelledIn}T14:00:00+07:00`,
    p_end_at: `${cancelledOut}T12:00:00+07:00`,
    p_type: 'overnight',
    p_guest_count: 1,
  });
  await rpc('set_booking_status', { p_booking_id: cancelledId, p_status: 'cancelled' });

  await check('TC-PUB-01a: GET /locations exposes public location without PII', async () => {
    const res = await api('/locations');
    assert.equal(res.status, 200);
    const loc = res.json?.locations?.find((l) => l.id === pubLocation.id);
    assert.ok(loc, 'public location missing from GET /locations');
    assert.equal(loc.code, locCode);
    assert.deepEqual(loc.weekendDays, [5, 6]);
    const serialized = JSON.stringify(res.json);
    assert.ok(!serialized.includes('pii-secret@example.test'));
    assert.ok(!serialized.includes('PUBTEST10'));
  });

  await check('TC-PUB-01b: GET /catalog filters spaces, includes catalogVersion & activeRateRules, excludes hidden/PII/vouchers', async () => {
    const res = await api(`/catalog?locationCode=${encodeURIComponent(locCode)}`);
    assert.equal(res.status, 200);
    assert.ok(typeof res.json?.catalogVersion === 'string' && res.json.catalogVersion.length >= 8);
    assert.equal(res.json?.locations?.length, 1);
    const loc = res.json.locations[0];
    assert.equal(loc.spaces.length, 1);
    assert.equal(loc.spaces[0].id, pubSpace.id);
    assert.equal(loc.activeRateRules.length, 1);
    const serialized = JSON.stringify(res.json);
    assert.ok(!serialized.includes(hiddenSpace.id));
    assert.ok(!serialized.includes('PUBTEST10'));
    assert.ok(!serialized.includes('pii-secret@example.test'));
  });

  await check('TC-PUB-02: GET /calendar shows confirmed dates, excludes cancelled dates, enforces range limits', async () => {
    const from = addDaysIso(todayVnIso, 1);
    const to = addDaysIso(todayVnIso, 30);
    const res = await api(`/calendar?locationId=${pubLocation.id}&spaceId=${pubSpace.id}&from=${from}&to=${to}`);
    assert.equal(res.status, 200);
    assert.ok(res.json.unavailableDates.includes(bookedIn), 'booked check-in date missing');
    assert.ok(res.json.unavailableDates.includes(bookedMid), 'booked middle night missing');
    assert.ok(!res.json.unavailableDates.includes(cancelledIn), 'cancelled date should be available');

    const tooLong = await api(`/calendar?locationId=${pubLocation.id}&spaceId=${pubSpace.id}&from=${from}&to=${addDaysIso(from, 91)}`);
    assert.equal(tooLong.status, 400);
    assert.equal(tooLong.json?.error, 'calendar_range_too_long');

    const past = await api(`/calendar?locationId=${pubLocation.id}&spaceId=${pubSpace.id}&from=${addDaysIso(todayVnIso, -1)}&to=${addDaysIso(todayVnIso, 5)}`);
    assert.equal(past.status, 400);
    assert.equal(past.json?.error, 'check_in_in_past');

    const far = await api(`/calendar?locationId=${pubLocation.id}&spaceId=${pubSpace.id}&from=${addDaysIso(todayVnIso, 190)}&to=${addDaysIso(todayVnIso, 211)}`);
    assert.equal(far.status, 400);
    assert.equal(far.json?.error, 'booking_too_far_ahead');
  });

  const openIn = addDaysIso(todayVnIso, 16);
  const openOut = addDaysIso(todayVnIso, 18);

  await check('TC-PUB-03: GET /availability & POST /quote compute pricing, voucherError, and validations', async () => {
    const blockedAvail = await api(`/availability?locationId=${pubLocation.id}&checkIn=${bookedIn}&checkOut=${bookedOut}&guests=2`);
    assert.equal(blockedAvail.status, 200);
    assert.equal(blockedAvail.json.spaces.length, 0, 'booked space must not be returned');

    const oneNightAvail = await api(
      `/availability?locationId=${pubLocation.id}&checkIn=${openIn}&checkOut=${addDaysIso(openIn, 1)}&guests=3&voucherCode=PUBTEST10`,
    );
    assert.equal(oneNightAvail.status, 200);
    assert.equal(oneNightAvail.json.spaces.length, 1);
    assert.equal(oneNightAvail.json.spaces[0].voucherError, 'voucher_min_nights');

    const quoteRes = await api('/quote', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        locationId: pubLocation.id,
        spaceIds: [pubSpace.id],
        checkIn: openIn,
        checkOut: openOut,
        guestCount: 3,
        voucherCode: 'PUBTEST10',
      }),
    });
    assert.equal(quoteRes.status, 200);
    const q = quoteRes.json.quote;
    assert.equal(q.nights, 2);
    assert.equal(q.extraGuests, 1);
    assert.equal(q.extraGuestFeeTotal, 400_000);
    assert.equal(q.cleaningFee, 150_000);
    assert.equal(q.voucherCode, 'PUBTEST10');
    assert.ok(q.voucherDiscount > 0 && q.voucherDiscount <= 300_000);
    assert.equal(q.totalAmount, q.baseAmount + q.cleaningFee - q.discountAmount);

    const overCap = await api('/quote', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        locationId: pubLocation.id,
        spaceIds: [pubSpace.id],
        checkIn: openIn,
        checkOut: openOut,
        guestCount: 5,
      }),
    });
    assert.equal(overCap.status, 400);
    assert.equal(overCap.json?.error, 'guest_count_exceeds_capacity');

    const badVoucher = await api('/quote', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        locationId: pubLocation.id,
        spaceIds: [pubSpace.id],
        checkIn: openIn,
        checkOut: openOut,
        guestCount: 2,
        voucherCode: 'NO_SUCH_VOUCHER',
      }),
    });
    assert.equal(badVoucher.status, 400);
    assert.equal(badVoucher.json?.error, 'voucher_invalid');
  });

  await check('TC-PUB-06: Security boundaries (CORS allow-list, method/route guards, idempotency header, fail-closed Turnstile)', async () => {
    const cors = await api('/locations', { headers: { Origin: 'https://untrusted-uat.example' } });
    assert.equal(cors.status, 403);
    assert.equal(cors.json?.error, 'origin_not_allowed');

    const notFound = await api('/nonexistent-endpoint');
    assert.equal(notFound.status, 404);
    assert.equal(notFound.json?.error, 'not_found');

    const methodNotAllowed = await api('/locations', { method: 'DELETE' });
    assert.equal(methodNotAllowed.status, 405);
    assert.equal(methodNotAllowed.json?.error, 'method_not_allowed');

    const missingIdem = await api('/bookings', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        locationId: pubLocation.id,
        spaceIds: [pubSpace.id],
        checkIn: openIn,
        checkOut: openOut,
        guestCount: 2,
        customerName: 'Test Guest',
        customerPhone: '0901234567',
      }),
    });
    assert.equal(missingIdem.status, 400);
    assert.equal(missingIdem.json?.error, 'invalid_idempotency_key');

    const missingTurnstile = await api('/bookings', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'Idempotency-Key': `pub-uat-${runId}-1` },
      body: JSON.stringify({
        locationId: pubLocation.id,
        spaceIds: [pubSpace.id],
        checkIn: openIn,
        checkOut: openOut,
        guestCount: 2,
        customerName: 'Test Guest',
        customerPhone: '0901234567',
      }),
    });
    assert.equal(missingTurnstile.status, 400);
    assert.equal(missingTurnstile.json?.error, 'turnstile_required');

    const invalidTurnstile = await api('/bookings', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'Idempotency-Key': `pub-uat-${runId}-2` },
      body: JSON.stringify({
        locationId: pubLocation.id,
        spaceIds: [pubSpace.id],
        checkIn: openIn,
        checkOut: openOut,
        guestCount: 2,
        customerName: 'Test Guest',
        customerPhone: '0901234567',
        turnstileToken: 'invalid-turnstile-token-uat',
      }),
    });
    assert.equal(invalidTurnstile.status, 403);
    assert.equal(invalidTurnstile.json?.error, 'turnstile_verification_failed');
  });

  if (turnstileToken) {
    await check('TC-PUB-04/05: POST /bookings server-authoritative pricing and idempotency (with supplied Turnstile token)', async () => {
      const idemKey = `pub-uat-create-${runId}`;
      const payload = {
        locationId: pubLocation.id,
        spaceIds: [pubSpace.id],
        checkIn: openIn,
        checkOut: openOut,
        guestCount: 3,
        customerName: 'Public Test Guest',
        customerPhone: '0901234567',
        voucherCode: 'PUBTEST10',
        totalAmount: 1, // Must be ignored by server
        turnstileToken,
      };
      const created = await api('/bookings', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'Idempotency-Key': idemKey },
        body: JSON.stringify(payload),
      });
      assert.equal(created.status, 201);
      assert.ok(created.json?.booking?.pricing?.totalAmount > 1_000_000);
      const replay = await api('/bookings', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'Idempotency-Key': idemKey },
        body: JSON.stringify(payload),
      });
      assert.equal(replay.status, 201);
      assert.equal(replay.json?.booking?.bookingId, created.json?.booking?.bookingId);
      const conflict = await api('/bookings', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'Idempotency-Key': idemKey },
        body: JSON.stringify({ ...payload, guestCount: 2 }),
      });
      assert.equal(conflict.status, 409);
      assert.equal(conflict.json?.error, 'idempotency_conflict');
    });
  }

  await check('TC-PUB-01c: toggling space public_bookable removes and restores space in GET /catalog immediately', async () => {
    await rpc('update_space_pricing', {
      p_space_id: pubSpace.id,
      p_public_bookable: false,
      p_nightly_rate: 1_000_000,
      p_weekend_rate: 1_400_000,
      p_cleaning_fee: 150_000,
      p_included_guests: 2,
      p_extra_guest_fee: 200_000,
      p_currency: 'VND',
    });
    const hiddenRes = await api(`/catalog?locationCode=${encodeURIComponent(locCode)}`);
    assert.equal(hiddenRes.status, 200);
    assert.equal(hiddenRes.json.locations[0].spaces.length, 0);

    await rpc('update_space_pricing', {
      p_space_id: pubSpace.id,
      p_public_bookable: true,
      p_nightly_rate: 1_000_000,
      p_weekend_rate: 1_400_000,
      p_cleaning_fee: 150_000,
      p_included_guests: 2,
      p_extra_guest_fee: 200_000,
      p_currency: 'VND',
    });
    const restoredRes = await api(`/catalog?locationCode=${encodeURIComponent(locCode)}`);
    assert.equal(restoredRes.status, 200);
    assert.equal(restoredRes.json.locations[0].spaces.length, 1);
  });

  console.log('PUBLIC_BOOKING_MANIFEST', JSON.stringify({
    locationId: pubLocation.id,
    locationCode: locCode,
    spaceId: pubSpace.id,
    hiddenSpaceId: hiddenSpace.id,
    bookedIn,
    bookedOut,
    openIn,
    openOut,
  }));
  console.log('PUBLIC_BOOKING_HOSTED_PASS', results.length);
} finally {
  if (!keepLocation && pubLocation?.id) {
    await supabase.from('locations').delete().eq('id', pubLocation.id);
  }
}
