import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { PGlite } from '@electric-sql/pglite';
import { btree_gist } from '@electric-sql/pglite/contrib/btree_gist';
import { readdirSync, readFileSync } from 'node:fs';
import { resolve } from 'node:path';

let db: PGlite;
const id = (n: number) => `00000000-0000-0000-0000-${String(n).padStart(12, '0')}`;
const q = (n: number) => `'${id(n)}'`;
const rows = async (sql: string) => (await db.query<any>(sql)).rows;

const asUser = async (n: number, claimsJson = '') => {
  const escaped = claimsJson.replace(/'/g, "''");
  await db.exec(`reset role; set request.jwt.claim.sub=${q(n)}; set request.jwt.claims='${escaped}'; set role authenticated;`);
};

let spCounter = 0;
async function expectSqlReject(sql: string, matcher?: RegExp) {
  const sp = `sp_${++spCounter}`;
  await db.exec(`savepoint ${sp}`);
  try {
    if (matcher) await expect(db.exec(sql)).rejects.toThrow(matcher);
    else await expect(db.exec(sql)).rejects.toThrow();
  } finally {
    await db.exec(`rollback to savepoint ${sp}; release savepoint ${sp}`);
  }
}

function isoDateOffset(days: number): string {
  const d = new Date(Date.now() + days * 86_400_000);
  return d.toISOString().slice(0, 10);
}

beforeAll(async () => {
  db = new PGlite({ extensions: { btree_gist } });
  await db.exec(`
    create schema extensions;
    create schema auth;
    create role anon;
    create role authenticated;
    create table auth.users(id uuid primary key, email text, email_confirmed_at timestamptz default now());
    create function auth.uid() returns uuid language sql stable as $$
      select nullif(current_setting('request.jwt.claim.sub', true), '')::uuid
    $$;
    grant usage on schema auth to authenticated, anon;
    create publication supabase_realtime;
  `);

  const dir = resolve('supabase/migrations');
  for (const file of readdirSync(dir).filter((name) => name.endsWith('.sql')).sort()) {
    await db.exec(readFileSync(resolve(dir, file), 'utf8'));
  }

  await db.exec(`
    insert into auth.users(id, email) values
      (${q(1)}, 'owner@a.test'),
      (${q(2)}, 'manager@a.test'),
      (${q(3)}, 'reception@a.test'),
      (${q(4)}, 'housekeeping@a.test'),
      (${q(5)}, 'accountant@a.test');

    insert into public.organizations(id, name, code) values (${q(11)}, 'Org A', 'org-a');

    insert into public.locations(
      id, organization_id, name, code, timezone, default_check_in_time, default_check_out_time, status, public_bookable, weekend_days
    ) values
      (${q(21)}, ${q(11)}, 'Villa HN', 'hn', 'Asia/Ho_Chi_Minh', '14:00', '12:00', 'active', true, array[5,6]::smallint[]),
      (${q(22)}, ${q(11)}, 'Villa Private', 'priv', 'Asia/Ho_Chi_Minh', '14:00', '12:00', 'active', false, array[6,7]::smallint[]);

    insert into public.people(id, organization_id, name, email) values
      (${q(61)}, ${q(11)}, 'Owner', 'owner@a.test'),
      (${q(62)}, ${q(11)}, 'Manager', 'manager@a.test'),
      (${q(63)}, ${q(11)}, 'Reception', 'reception@a.test'),
      (${q(64)}, ${q(11)}, 'Housekeeping', 'housekeeping@a.test'),
      (${q(65)}, ${q(11)}, 'Accountant', 'accountant@a.test');

    insert into public.organization_memberships(id, organization_id, user_id, person_id, roles, status) values
      (${q(101)}, ${q(11)}, ${q(1)}, ${q(61)}, array['owner'], 'active'),
      (${q(102)}, ${q(11)}, ${q(2)}, ${q(62)}, array['location_manager'], 'active'),
      (${q(103)}, ${q(11)}, ${q(3)}, ${q(63)}, array['reception'], 'active'),
      (${q(104)}, ${q(11)}, ${q(4)}, ${q(64)}, array['housekeeping'], 'active'),
      (${q(105)}, ${q(11)}, ${q(5)}, ${q(65)}, array['accountant'], 'active');

    insert into public.membership_locations(membership_id, location_id) values
      (${q(102)}, ${q(21)}),
      (${q(103)}, ${q(21)}),
      (${q(104)}, ${q(21)}),
      (${q(105)}, ${q(21)});

    insert into public.spaces(
      id, location_id, name, code, type, capacity, included_guests, extra_guest_fee,
      nightly_rate, weekend_rate, cleaning_fee, currency, public_bookable, operational_status
    ) values
      (${q(31)}, ${q(21)}, 'Room 101', 'R101', 'bedroom', 4, 2, 200000, 1000000, 1500000, 150000, 'VND', true, 'active'),
      (${q(32)}, ${q(21)}, 'Room 102', 'R102', 'bedroom', 3, 2, 150000, 800000, null, 100000, 'VND', true, 'active'),
      (${q(33)}, ${q(21)}, 'Storage', 'STO', 'warehouse', 2, null, 0, 500000, null, 0, 'VND', false, 'active'),
      (${q(34)}, ${q(21)}, 'Room Maint', 'M101', 'bedroom', 2, null, 0, 900000, null, 0, 'VND', true, 'maintenance'),
      (${q(35)}, ${q(22)}, 'Private Villa Room', 'PV1', 'bedroom', 4, 2, 0, 2000000, 2500000, 0, 'VND', true, 'active');
  `);
}, 30000);

afterAll(async () => {
  await db?.close();
});

beforeEach(async () => {
  await db.exec('begin');
});

afterEach(async () => {
  await db.exec('reset role; rollback;');
});

describe('Public booking pricing, rules, extra guests, vouchers & security', () => {
  it('computes weekday vs customizable weekend_days, cleaning fee, and extra guest surcharge', async () => {
    // 2028-01-06 is Thu (dow=4), 2028-01-07 is Fri (dow=5), 2028-01-08 is Sat (dow=6) -> checkOut Sun 2028-01-09
    // Default weekend_days = [5,6] -> 1 weekday (1,000,000) + 2 weekend (3,000,000) = 4,000,000
    // Guests = 3 on Room 101 (included=2, extra_guest_fee=200,000) -> 1 extra guest * 3 nights * 200,000 = 600,000
    // Cleaning fee = 150,000 -> total = 4,750,000
    const [q1] = await rows(`
      select private.calculate_booking_quote(${q(21)}, array[${q(31)}]::uuid[], '2028-01-06', '2028-01-09', 3, null, true, '2028-01-01') as d
    `);
    expect(q1.d.nights).toBe(3);
    expect(q1.d.extraGuests).toBe(1);
    expect(q1.d.roomSubtotal).toBe(4000000);
    expect(q1.d.extraGuestFeeTotal).toBe(600000);
    expect(q1.d.baseAmount).toBe(4600000);
    expect(q1.d.cleaningFee).toBe(150000);
    expect(q1.d.totalAmount).toBe(4750000);

    // Owner customizes weekend_days to Saturday & Sunday [6,7] -> only Sat 2028-01-08 is weekend!
    await asUser(2); // location_manager of loc 21
    await db.exec(`select public.update_location_booking_settings(${q(21)}, true, array[6,7]::smallint[])`);
    await db.exec('reset role');

    const [q2] = await rows(`
      select private.calculate_booking_quote(${q(21)}, array[${q(31)}]::uuid[], '2028-01-06', '2028-01-09', 3, null, true, '2028-01-01') as d
    `);
    // Thu (1M) + Fri (1M) + Sat (1.5M) = 3.5M + 600k extra + 150k clean = 4,250,000
    expect(q2.d.roomSubtotal).toBe(3500000);
    expect(q2.d.totalAmount).toBe(4250000);

    // Multi-space greedy extra guest allocation: Room 101 (4 cap, 2 incl, 200k) + Room 102 (3 cap, 2 incl, 150k)
    // Total included=4, capacity=7. With 6 guests -> 2 extra guests: 1 goes to Room 102 (cheaper 150k), 1 to Room 101 (200k) = 350k/night
    const [qMulti] = await rows(`
      select private.calculate_booking_quote(${q(21)}, array[${q(31)},${q(32)}]::uuid[], '2028-01-06', '2028-01-08', 6, null, true, '2028-01-01') as d
    `);
    expect(qMulti.d.includedGuests).toBe(4);
    expect(qMulti.d.extraGuests).toBe(2);
    expect(qMulti.d.extraGuestFeeTotal).toBe(700000);

    // Exceeding total capacity rejects cleanly
    await expectSqlReject(
      `select private.calculate_booking_quote(${q(21)}, array[${q(31)}]::uuid[], '2028-01-06', '2028-01-07', 5, null, true, '2028-01-01')`,
      /guest_count_exceeds_capacity/,
    );
  });

  it('applies holiday overrides, space-level priority, days_of_week, min_nights & promotion blocking', async () => {
    await asUser(2);
    // Location-wide promotion: -10% when staying >= 2 nights
    await db.exec(`
      select public.upsert_space_rate_rule(
        null, ${q(21)}, null, 'Giảm 10% từ 2 đêm', 'promotion',
        '2028-02-01', '2028-02-28', null, 'percent', -10, 2, true, 5, true
      )
    `);
    // Location-wide holiday on Feb 14-15: +30%, blocks promotions
    await db.exec(`
      select public.upsert_space_rate_rule(
        null, ${q(21)}, null, 'Lễ Valentine', 'holiday',
        '2028-02-14', '2028-02-15', null, 'percent', 30, 1, false, 10, true
      )
    `);
    // Space-specific custom fixed price for Room 101 on Feb 14 only (overrides location-wide holiday), allows promo
    await db.exec(`
      select public.upsert_space_rate_rule(
        null, ${q(21)}, ${q(31)}, 'Giá riêng 101 ngày 14/2', 'custom',
        '2028-02-14', '2028-02-14', null, 'fixed_price', 2000000, 1, true, 1, true
      )
    `);
    await db.exec('reset role');

    // Stay 2028-02-14 (Mon) -> 2028-02-16 (Wed):
    // Night 1 (Feb 14): Space-specific fixed_price 2,000,000 (allow_promotion=true) -> promo -10% = 200,000 discount
    // Night 2 (Feb 15, Tue): Location holiday +30% on 1,000,000 = 1,300,000 (allow_promotion=false) -> promo = 0
    const [res] = await rows(`
      select private.calculate_booking_quote(${q(21)}, array[${q(31)}]::uuid[], '2028-02-14', '2028-02-16', 2, null, true, '2028-02-01') as d
    `);
    expect(res.d.roomSubtotal).toBe(3300000);
    expect(res.d.promotionDiscount).toBe(200000);
    expect(res.d.cleaningFee).toBe(150000);
    expect(res.d.totalAmount).toBe(3250000);
    expect(res.d.appliedRules).toHaveLength(3);
  });

  it('enforces voucher conditions, holiday/promo stacking rules, and atomic max_uses limit', async () => {
    await asUser(2);
    // Voucher WELCOME20: 20% capped at 300k, min_nights=2, not on holiday, not stackable with promotion
    await db.exec(`
      select public.upsert_booking_voucher(
        null, ${q(21)}, null, 'welcome20', 'Ưu đãi 20%', 'percent', 20, 300000, 1000000, 2,
        '2028-03-01', '2028-03-31', 1, false, false, true
      )
    `);
    // Promo -100k on Mar 10..12
    await db.exec(`
      select public.upsert_space_rate_rule(
        null, ${q(21)}, null, 'Flash Sale', 'promotion',
        '2028-03-10', '2028-03-12', null, 'fixed_delta', -100000, 1, true, 5, true
      )
    `);
    // Holiday on Mar 20
    await db.exec(`
      select public.upsert_space_rate_rule(
        null, ${q(21)}, null, 'Lễ 20/3', 'holiday',
        '2028-03-20', '2028-03-20', null, 'percent', 25, 1, false, 10, true
      )
    `);
    await db.exec('reset role');

    // Fails min_nights (1 night)
    await expectSqlReject(
      `select private.calculate_booking_quote(${q(21)}, array[${q(31)}]::uuid[], '2028-03-01', '2028-03-02', 2, 'WELCOME20', true, '2028-03-05')`,
      /voucher_min_nights/,
    );
    // Fails expired (booking date before valid_from)
    await expectSqlReject(
      `select private.calculate_booking_quote(${q(21)}, array[${q(31)}]::uuid[], '2028-03-01', '2028-03-03', 2, 'WELCOME20', true, '2028-02-20')`,
      /voucher_expired/,
    );
    // Fails not_stackable on promo dates
    await expectSqlReject(
      `select private.calculate_booking_quote(${q(21)}, array[${q(31)}]::uuid[], '2028-03-10', '2028-03-12', 2, 'WELCOME20', true, '2028-03-05')`,
      /voucher_not_stackable/,
    );
    // Fails not_allowed_on_holiday
    await expectSqlReject(
      `select private.calculate_booking_quote(${q(21)}, array[${q(31)}]::uuid[], '2028-03-19', '2028-03-21', 2, 'WELCOME20', true, '2028-03-05')`,
      /voucher_not_allowed_on_holiday/,
    );

    // Valid quote on Mar 1-3 (2 weekday nights = 2,000,000 + 150,000 clean = 2,150,000; 20% = 430,000 capped at 300,000)
    const [okQuote] = await rows(`
      select private.calculate_booking_quote(${q(21)}, array[${q(31)}]::uuid[], '2028-03-01', '2028-03-03', 2, 'welcome20', true, '2028-03-05') as d
    `);
    expect(okQuote.d.voucherDiscount).toBe(300000);
    expect(okQuote.d.totalAmount).toBe(1850000);
    expect(okQuote.d.voucherCode).toBe('WELCOME20');
  });

  it('runs public_list_locations, availability, idempotent pending creation, overlap rejection, and phone cap', async () => {
    const checkIn = isoDateOffset(10);
    const checkOut = isoDateOffset(12);
    const validFrom = isoDateOffset(-1);
    const validTo = isoDateOffset(30);

    await asUser(2);
    await db.exec(`
      select public.upsert_booking_voucher(
        null, ${q(21)}, null, 'ONCE100K', 'Giảm 100k', 'fixed_amount', 100000, null, 2000000, 1,
        '${validFrom}', '${validTo}', 1, true, true, true
      )
    `);
    await db.exec('reset role');

    // Only location 21 is public_bookable
    const [locs] = await rows(`select private.public_list_locations() as d`);
    expect(locs.d).toHaveLength(1);
    expect(locs.d[0].id).toBe(id(21));
    expect(locs.d[0].weekendDays).toEqual([5, 6]);

    // Availability filters out non-public_bookable (33) and maintenance (34), returns 31 and 32
    // With voucher ONCE100K (min_subtotal=2,000,000), Room 102 may fail min_subtotal -> keeps room & sets voucherError
    const [avail] = await rows(`
      select private.public_search_availability(${q(21)}, '${checkIn}', '${checkOut}', 2, 'ONCE100K') as d
    `);
    const spaceIds = avail.d.spaces.map((s: any) => s.id);
    expect(spaceIds).toContain(id(31));
    expect(spaceIds).not.toContain(id(33));
    expect(spaceIds).not.toContain(id(34));

    // Public create booking on Room 101 -> pending + increments voucher used_count + logs activity
    const [created] = await rows(`
      select private.public_create_booking(
        'idem-key-11111111', 'hash-aaa', ${q(21)}, array[${q(31)}]::uuid[],
        '${checkIn}', '${checkOut}', 3, 'Nguyễn Văn A', '0901234567',
        'guest@test.vn', 'Early check-in if possible', 'ONCE100K', 2
      ) as d
    `);
    expect(created.d.bookingStatus).toBe('pending');
    expect(created.d.paymentStatus).toBe('unpaid');
    expect(created.d.bookingCode).toHaveLength(6);
    expect(created.d.pricing.voucherDiscount).toBe(100000);

    // Verify activity log attribution
    const logs = await rows(`select actor_name, action, entity_id from public.activity_logs where entity_id = '${created.d.bookingId}'`);
    expect(logs).toHaveLength(1);
    expect(logs[0].actor_name).toBe('Đặt phòng trực tuyến');
    expect(logs[0].action).toBe('BOOKING_CREATED');

    // Idempotent replay with same hash returns exact cached payload (without double-booking)
    const [replay] = await rows(`
      select private.public_create_booking(
        'idem-key-11111111', 'hash-aaa', ${q(21)}, array[${q(31)}]::uuid[],
        '${checkIn}', '${checkOut}', 3, 'Nguyễn Văn A', '0901234567',
        'guest@test.vn', 'Early check-in if possible', 'ONCE100K', 2
      ) as d
    `);
    expect(replay.d.bookingId).toBe(created.d.bookingId);

    // Different request hash on same idempotency key raises idempotency_conflict
    await expectSqlReject(
      `select private.public_create_booking(
        'idem-key-11111111', 'hash-different', ${q(21)}, array[${q(31)}]::uuid[],
        '${checkIn}', '${checkOut}', 2, 'Other', '0901234567', null, null, null, 2
      )`,
      /idempotency_conflict/,
    );

    // Overlapping booking on Room 101 raises space_not_available
    await expectSqlReject(
      `select private.public_create_booking(
        'idem-key-22222222', 'hash-bbb', ${q(21)}, array[${q(31)}]::uuid[],
        '${checkIn}', '${checkOut}', 2, 'Khách 2', '0988888888', null, null, null, 2
      )`,
      /space_not_available/,
    );

    // Exhausted voucher ONCE100K (max_uses=1) rejects on Room 102
    await expectSqlReject(
      `select private.public_create_booking(
        'idem-key-33333333', 'hash-ccc', ${q(21)}, array[${q(32)}]::uuid[],
        '${checkIn}', '${checkOut}', 2, 'Khách 3', '0988888888', null, null, 'ONCE100K', 2
      )`,
      /voucher_exhausted/,
    );

    // Same phone creates 2nd pending booking on Room 102 (allowed since limit=2), 3rd hits phone_pending_limit_reached
    await db.exec(`
      select private.public_create_booking(
        'idem-key-44444444', 'hash-ddd', ${q(21)}, array[${q(32)}]::uuid[],
        '${checkIn}', '${checkOut}', 2, 'Nguyễn Văn A', '090-123-4567', null, null, null, 2
      )
    `);
    const nextCheckIn = isoDateOffset(20);
    const nextCheckOut = isoDateOffset(22);
    await expectSqlReject(
      `select private.public_create_booking(
        'idem-key-55555555', 'hash-eee', ${q(21)}, array[${q(31)}]::uuid[],
        '${nextCheckIn}', '${nextCheckOut}', 2, 'Nguyễn Văn A', '+84 901 234 567', null, null, null, 2
      )`,
      /phone_pending_limit_reached/,
    );

    // The same Vietnamese number counts once however it is written (round 6, live database).
    const [phones] = await rows(`
      select private.normalize_phone_digits('+84 901 234 567') as a,
             private.normalize_phone_digits('0084901234567') as b,
             private.normalize_phone_digits('090-123-4567') as c,
             private.normalize_phone_digits('+1 415 555 0100') as d
    `);
    expect([phones.a, phones.b, phones.c]).toEqual(['0901234567', '0901234567', '0901234567']);
    expect(phones.d).toBe('14155550100');

    // Housekeeping read_bookings_for_app redacts extra_guest_fee_total, voucher_id, voucher_code
    await asUser(4);
    const [hkRead] = await rows(`select public.read_bookings_for_app(${q(11)}) as d`);
    expect(hkRead.d).toHaveLength(2);
    expect(hkRead.d[0].extra_guest_fee_total).toBeNull();
    expect(hkRead.d[0].voucher_id).toBeNull();
    expect(hkRead.d[0].voucher_code).toBeNull();
    expect(hkRead.d[0].total_amount).toBeNull();
  });

  it('enforces authorization boundaries, must_change_password, and private.* lockdown', async () => {
    // Unassigned location_manager (user 2 is only at loc 21, not loc 22) cannot edit loc 22 or space 35
    await asUser(2);
    await expectSqlReject(
      `select public.update_location_booking_settings(${q(22)}, true, array[5,6]::smallint[])`,
      /not authorized/,
    );
    await expectSqlReject(
      `select public.update_space_pricing(${q(35)}, true, 1000000)`,
      /not authorized/,
    );

    // Reception (user 3) cannot manage pricing, rate rules, or vouchers, but CAN quote
    await asUser(3);
    await expectSqlReject(
      `select public.update_space_pricing(${q(31)}, true, 1000000)`,
      /not authorized/,
    );
    await expectSqlReject(
      `select public.upsert_space_rate_rule(null, ${q(21)}, null, 'Hack', 'promotion', '2028-01-01', '2028-01-05', null, 'percent', -50)`,
      /not authorized/,
    );
    await expectSqlReject(
      `select public.upsert_booking_voucher(null, ${q(21)}, null, 'HACK', 'Hack', 'fixed_amount', 100000)`,
      /not authorized/,
    );
    const [recQuote] = await rows(`
      select public.quote_booking_pricing(${q(21)}, array[${q(31)}]::uuid[], '2028-04-01', '2028-04-02', 2, null) as d
    `);
    expect(recQuote.d.totalAmount).toBe(1650000);
    expect(recQuote.d.roomSubtotal).toBe(1500000);

    // must_change_password blocks both writes and reads
    await asUser(2, JSON.stringify({ app_metadata: { must_change_password: true } }));
    await expectSqlReject(
      `select public.update_space_pricing(${q(31)}, true, 1000000)`,
      /not authorized/,
    );
    const [blockedRules] = await rows(`select public.read_space_rate_rules_for_app(${q(11)}) as d`);
    expect(blockedRules.d).toEqual([]);

    // authenticated & anon cannot execute private.public_* or touch private.* tables
    await asUser(1); // even owner
    await expectSqlReject(`select private.public_list_locations()`, /permission denied/);
    await expectSqlReject(`select private.public_get_catalog()`, /permission denied/);
    await expectSqlReject(
      `select private.public_space_calendar(${q(21)}, ${q(31)}, '${isoDateOffset(1)}', '${isoDateOffset(10)}')`,
      /permission denied/,
    );
    await expectSqlReject(`select private.consume_public_rate_limit('k', 'b', 5, 60)`, /permission denied/);
    await expectSqlReject(`select * from private.public_booking_idempotency`, /permission denied/);
  });

  it('serves authoritative public_get_catalog without vouchers and public_space_calendar without PII', async () => {
    // Seed a future active rule and an active secret voucher (voucher must NEVER leak in catalog)
    await asUser(1);
    const ruleStart = isoDateOffset(3);
    const ruleEnd = isoDateOffset(15);
    await db.exec(`
      select public.upsert_space_rate_rule(
        null, ${q(21)}, null, 'Ưu đãi mùa mới', 'promotion',
        '${ruleStart}', '${ruleEnd}', null, 'percent', -15, 2, false, 5, true
      );
      select public.upsert_booking_voucher(
        null, ${q(21)}, null, 'SECRET50', 'Mã bí mật', 'fixed_amount',
        500000, null, 0, 1, '${ruleStart}', '${ruleEnd}', 10, true, true, true
      );
    `);
    await db.exec('reset role');

    const [cat1] = await rows(`select private.public_get_catalog('  hn ', null, null) as d`);
    expect(cat1.d.locations).toHaveLength(1);
    const loc = cat1.d.locations[0];
    expect(loc.id).toBe(id(21));
    expect(loc.spaces.map((s: any) => s.id)).toEqual([id(32), id(31)]);
    expect(loc.activeRateRules).toHaveLength(1);
    expect(loc.activeRateRules[0].name).toBe('Ưu đãi mùa mới');
    expect(JSON.stringify(cat1.d)).not.toContain('SECRET50');
    expect(cat1.d.catalogVersion).toMatch(/^[0-9a-f]{32}$/);

    // Single-space filter narrows catalog to that active public space only
    const [catSingle] = await rows(`select private.public_get_catalog(null, null, ${q(31)}) as d`);
    expect(catSingle.d.locations).toHaveLength(1);
    expect(catSingle.d.locations[0].spaces.map((s: any) => s.id)).toEqual([id(31)]);

    // Updating a space rate updates catalogVersion
    await asUser(1);
    await db.exec(`select public.update_space_pricing(${q(31)}, true, 1200000, 1500000, 150000, 2, 200000, 'VND')`);
    await db.exec('reset role');
    const [catUpdated] = await rows(`select private.public_get_catalog('HN', null, null) as d`);
    expect(catUpdated.d.catalogVersion).not.toBe(cat1.d.catalogVersion);

    // Rejects blank code, private locations, and maintenance/non-bookable spaces
    await expectSqlReject(`select private.public_get_catalog('   ', null, null)`, /invalid_location_code/);
    await expectSqlReject(`select private.public_get_catalog('priv', null, null)`, /location_not_available/);
    await expectSqlReject(`select private.public_get_catalog(null, null, ${q(33)})`, /space_not_bookable/);
    await expectSqlReject(`select private.public_get_catalog(null, null, ${q(34)})`, /space_not_bookable/);

    // Booking Room 101 for nights +5..+7 marks exactly those 3 nights unavailable in calendar (checkout morning +8 stays free)
    const d5 = isoDateOffset(5);
    const d8 = isoDateOffset(8);
    await db.exec(`
      select private.public_create_booking(
        'idem-cal-11111111', 'hash-cal-1', ${q(21)}, array[${q(31)}]::uuid[],
        '${d5}', '${d8}', 2, 'Trần Bình Bí Mật', '0911222333', 'secret@example.com', 'Yêu cầu riêng tư', null, 3
      )
    `);
    const fromDate = isoDateOffset(4);
    const toDate = isoDateOffset(10);
    const [cal] = await rows(`select private.public_space_calendar(${q(21)}, ${q(31)}, '${fromDate}', '${toDate}') as d`);
    expect(cal.d.unavailableDates).toEqual([isoDateOffset(5), isoDateOffset(6), isoDateOffset(7)]);
    const calText = JSON.stringify(cal.d);
    expect(calText).not.toContain('Trần Bình');
    expect(calText).not.toContain('0911222333');
    expect(calText).not.toContain('secret@example.com');

    // Calendar validation guards
    await expectSqlReject(
      `select private.public_space_calendar(${q(21)}, ${q(31)}, '${isoDateOffset(-1)}', '${isoDateOffset(5)}')`,
      /check_in_in_past/,
    );
    await expectSqlReject(
      `select private.public_space_calendar(${q(21)}, ${q(31)}, '${isoDateOffset(1)}', '${isoDateOffset(95)}')`,
      /calendar_range_too_long/,
    );
    await expectSqlReject(
      `select private.public_space_calendar(${q(21)}, ${q(33)}, '${isoDateOffset(1)}', '${isoDateOffset(10)}')`,
      /space_not_bookable/,
    );
  });
});
