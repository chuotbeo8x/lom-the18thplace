// Round 4 of the matrix test plan: reports with a lot of history (break point 4),
// check-in and check-out times (break point 8) and speed with large data.
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { MatrixDb, q } from './matrix/pgliteHarness';
import { LOC_A, LOC_B, ORG, OWNER_USER, SUBJECTS, seedMatrixFixture, type MatrixFixture } from './matrix/matrixFixture';

const BOOKINGS = 5000;
const PAID_BOOKINGS = 1000; // two payments each: 2,000 payments
const userFor = (roleKey: string) => SUBJECTS.find((s) => s.key === roleKey)!.user;

let m: MatrixDb;
let fixture: MatrixFixture;

async function timed<T>(body: () => Promise<T>): Promise<{ value: T; ms: number }> {
  const started = performance.now();
  const value = await body();
  return { value, ms: performance.now() - started };
}

beforeAll(async () => {
  m = await MatrixDb.create();
  fixture = await seedMatrixFixture(m);
  await m.asSuperuser();
  // 5,000 past and future stays spread over about 1,000 days, without room lines:
  // only the reads are measured here, not the overlap check.
  await m.exec(`
    insert into public.bookings(location_id,customer_name,start_at,end_at,type,booking_status,payment_status,total_amount)
    select ${q(LOC_A)}, 'Guest ' || i,
           now() - interval '700 days' + i * interval '4.8 hours',
           now() - interval '700 days' + i * interval '4.8 hours' + interval '1 day',
           'overnight',
           case when now() - interval '700 days' + i * interval '4.8 hours' < now() then 'checked_out' else 'confirmed' end,
           'paid', 2000000
    from generate_series(1, ${BOOKINGS}) i;

    insert into public.booking_payments(organization_id,location_id,booking_id,type,amount,method,received_at)
    select ${q(ORG)}, b.location_id, b.id, kind.type, 1000000, 'cash',
           case kind.type when 'deposit' then b.start_at - interval '40 days' else b.start_at end
    from (
      select id, location_id, start_at from public.bookings
      where customer_name like 'Guest %' order by start_at limit ${PAID_BOOKINGS}
    ) b
    cross join (values ('deposit'), ('payment')) kind(type);

    -- A stay inside the app's default window whose deposit came long before it.
    insert into public.bookings(id,location_id,customer_name,start_at,end_at,type,booking_status,payment_status,total_amount)
      values (${q(71)},${q(LOC_A)},'Early deposit guest', now() - interval '10 days', now() - interval '8 days',
              'overnight','checked_out','partial',3000000);
    insert into public.booking_payments(organization_id,location_id,booking_id,type,amount,method,received_at)
      values (${q(ORG)},${q(LOC_A)},${q(71)},'deposit',1500000,'bank_transfer', now() - interval '60 days');

    -- One payment at the Location staff are not assigned to.
    insert into public.booking_payments(organization_id,location_id,booking_id,type,amount,method,received_at)
      values (${q(ORG)},${q(LOC_B)},'${fixture.at[LOC_B].booking}','deposit',500000,'cash', now() - interval '1 day');
  `);
  await m.exec('begin');
}, 180_000);

afterAll(async () => {
  await m?.close();
});

const windowFrom = () => `now() - interval '30 days'`;
const windowTo = () => `now() + interval '180 days'`;

describe('Payments follow the booking window (break point 4)', () => {
  it('the old read stops at the newest 500 payments, so older totals came up short', async () => {
    await m.asUser(OWNER_USER);
    const [{ total }] = await m.rows<{ total: number }>(`select count(*)::int total from public.booking_payments`);
    const [{ n }] = await m.rows<{ n: number }>(
      `select jsonb_array_length(public.read_booking_payments_for_app(${q(ORG)})) n`,
    );
    expect(total).toBeGreaterThan(2000);
    expect(n).toBe(500);
  });

  it('the window read returns every payment of the stays it shows, deposits taken earlier included', async () => {
    await m.asUser(OWNER_USER);
    const [row] = await m.rows<{ v: Array<{ id: string; booking_id: string }> }>(
      `select public.read_booking_payments_window_for_app(${q(ORG)}, ${windowFrom()}, ${windowTo()}) v`,
    );
    const [bookings] = await m.rows<{ v: Array<{ id: string }> }>(
      `select public.read_bookings_window_for_app(${q(ORG)}, ${windowFrom()}, ${windowTo()}) v`,
    );
    const bookingIds = new Set(bookings.v.map((b) => b.id));

    await m.asSuperuser();
    const expected = await m.rows<{ id: string }>(`
      select bp.id from public.booking_payments bp join public.bookings b on b.id = bp.booking_id
      where bp.received_at between ${windowFrom()} and ${windowTo()}
         or b.id = any(array[${[...bookingIds].map((x) => `'${x}'`).join(',') || 'null'}]::uuid[])`);

    expect(row.v.map((p) => p.id).sort()).toEqual(expected.map((p) => p.id).sort());
    expect(row.v.some((p) => p.booking_id === `00000000-0000-0000-0000-${String(71).padStart(12, '0')}`)).toBe(true);
  });

  it('reading the whole history returns every payment, not 500', async () => {
    await m.asUser(OWNER_USER);
    const [{ n }] = await m.rows<{ n: number }>(
      `select jsonb_array_length(public.read_booking_payments_window_for_app(${q(ORG)}, '2000-01-01T00:00:00Z', ${windowTo()})) n`,
    );
    await m.asSuperuser();
    const [{ total }] = await m.rows<{ total: number }>(`select count(*)::int total from public.booking_payments`);
    expect(n).toBe(total);
  });

  it('keeps the same access rules as the old read', async () => {
    await m.asUser(userFor('reception'));
    const [reception] = await m.rows<{ v: Array<{ location_id: string }> }>(
      `select public.read_booking_payments_window_for_app(${q(ORG)}, ${windowFrom()}, ${windowTo()}) v`,
    );
    expect(reception.v.length).toBeGreaterThan(0);
    expect(reception.v.every((p) => p.location_id === `00000000-0000-0000-0000-${String(LOC_A).padStart(12, '0')}`)).toBe(true);

    await m.asUser(userFor('housekeeping'));
    const [housekeeping] = await m.rows<{ v: unknown[] }>(
      `select public.read_booking_payments_window_for_app(${q(ORG)}, ${windowFrom()}, ${windowTo()}) v`,
    );
    expect(housekeeping.v).toEqual([]);
  });
});

describe('Inventory reconciliation reads back to the report start (break point 4)', () => {
  beforeAll(async () => {
    await m.asSuperuser();
    await m.exec(`
      insert into public.stock_movements(location_id,inventory_item_id,type,from_stock_location_id,quantity,unit,reason,created_at)
      select ${q(LOC_A)}, '${fixture.item}', 'adjustment_out', '${fixture.at[LOC_A].stockLocation}', 1, 'pcs', 'count ' || i,
             now() - interval '20 days' + i * interval '1 hour'
      from generate_series(1, 250) i;
    `);
  });

  it('the newest 200 movements miss older adjustments in the same month', async () => {
    await m.asUser(OWNER_USER);
    const [recent] = await m.rows<{ v: Array<{ type: string }> }>(
      `select public.read_stock_movements_recent_for_app(${q(ORG)}, 200) v`,
    );
    expect(recent.v.filter((x) => x.type === 'adjustment_out').length).toBeLessThan(250);
  });

  it('reading since the report start returns every adjustment in the period', async () => {
    await m.asUser(OWNER_USER);
    const [since] = await m.rows<{ v: Array<{ type: string; created_at: string }> }>(
      `select public.read_stock_movements_since_for_app(${q(ORG)}, 200, now() - interval '30 days') v`,
    );
    expect(since.v.filter((x) => x.type === 'adjustment_out')).toHaveLength(250);
    const times = since.v.map((x) => x.created_at);
    expect([...times].sort().reverse()).toEqual(times);
  });

  it('without a start date it is the same as the newest-N read', async () => {
    await m.asUser(OWNER_USER);
    const [a] = await m.rows<{ v: Array<{ id: string }> }>(`select public.read_stock_movements_recent_for_app(${q(ORG)}, 50) v`);
    const [b] = await m.rows<{ v: Array<{ id: string }> }>(`select public.read_stock_movements_since_for_app(${q(ORG)}, 50, null) v`);
    expect(b.v.map((x) => x.id)).toEqual(a.v.map((x) => x.id));
  });

  it('staff without stock access at the other Location see none of it', async () => {
    await m.asUser(userFor('reception'));
    const [since] = await m.rows<{ v: Array<{ location_id: string }> }>(
      `select public.read_stock_movements_since_for_app(${q(ORG)}, 200, now() - interval '30 days') v`,
    );
    expect(since.v.every((x) => x.location_id === `00000000-0000-0000-0000-${String(LOC_A).padStart(12, '0')}`)).toBe(true);
  });
});

describe('Speed with 5,000 stays and 2,000 payments', () => {
  // PGlite runs Postgres in WebAssembly and is several times slower than the real
  // server, so these bounds are loose; they catch a read that grows out of hand.
  it.each([
    ['stays in the default window', `select jsonb_array_length(public.read_bookings_window_for_app(${q(ORG)}, now() - interval '30 days', now() + interval '180 days')) n`],
    ['stays over the whole history', `select jsonb_array_length(public.read_bookings_window_for_app(${q(ORG)}, '2000-01-01T00:00:00Z', now() + interval '400 days')) n`],
    ['payments over the whole history', `select jsonb_array_length(public.read_booking_payments_window_for_app(${q(ORG)}, '2000-01-01T00:00:00Z', now() + interval '400 days')) n`],
  ])('%s', async (_label, sql) => {
    await m.asUser(OWNER_USER);
    const { value: [row], ms } = await timed(() => m.rows<{ n: number }>(sql));
    expect(row.n).toBeGreaterThan(0);
    expect(ms).toBeLessThan(15_000);
  }, 30_000);

  it('a new booking is still checked for overlaps quickly with thousands of stays', async () => {
    await m.asUser(OWNER_USER);
    const { value, ms } = await timed(() => m.attempt(`select public.create_booking_with_spaces(${q(LOC_A)},
      array['${fixture.at[LOC_A].spareSpace}'::uuid],'Speed guest', now() + interval '400 days', now() + interval '401 days')`));
    expect(value.ok, value.error).toBe(true);
    expect(ms).toBeLessThan(5_000);
  });
});

describe('Check-in and check-out times (break point 8)', () => {
  const WEB_ROOM = 52;
  const day = (offset: number) => new Date(Date.now() + offset * 86_400_000).toISOString().slice(0, 10);
  const webBooking = (key: string, from: number, to: number) => `select private.public_create_booking(
    '${key}','hash-${key}',${q(LOC_A)},array[${q(WEB_ROOM)}]::uuid[],'${day(from)}','${day(to)}',2,
    'Khách web','0901234567',null,null,null,2) v`;
  const updateTimes = (checkIn: string, checkOut: string) => `select public.update_location_operational(
    ${q(LOC_A)},'Location A','loc-a','homestay',null,null,null,null,null,'Asia/Ho_Chi_Minh','${checkIn}','${checkOut}','active')`;

  beforeAll(async () => {
    await m.asSuperuser();
    await m.exec(`
      update public.locations set status='active', public_bookable=true where id=${q(LOC_A)};
      insert into public.spaces(id,location_id,name,code,type,capacity,nightly_rate,currency,public_bookable,operational_status)
        values (${q(WEB_ROOM)},${q(LOC_A)},'Web room 2','WEB2','bedroom',4,1000000,'VND',true,'active');
    `);
  });

  it('two web stays back to back both go through with the usual times', async () => {
    await m.asSuperuser();
    await m.isolated(async () => {
      const first = await m.attempt(webBooking('back-to-back-0001', 20, 22));
      const second = await m.attempt(webBooking('back-to-back-0002', 22, 24));
      expect(first.ok, first.error).toBe(true);
      expect(second.ok, second.error).toBe(true);
    });
  });

  it('a check-out later than check-in is refused, so back-to-back stays cannot overlap', async () => {
    await m.asUser(OWNER_USER);
    await m.isolated(async () => {
      const reversed = await m.attempt(updateTimes('11:00', '14:00'));
      expect(reversed.ok).toBe(false);
      expect(reversed.error).toMatch(/locations_check_out_not_after_check_in/);
    });
    await m.asSuperuser();
    await m.isolated(async () => {
      const direct = await m.attempt(`update public.locations set default_check_in_time='10:00', default_check_out_time='12:00' where id=${q(LOC_A)}`);
      expect(direct.ok).toBe(false);
      const newLocation = await m.attempt(`insert into public.locations(organization_id,name,code,default_check_in_time,default_check_out_time)
        values (${q(ORG)},'Reversed','reversed','09:00','11:00')`);
      expect(newLocation.ok).toBe(false);
    });
  });

  it('the same hour for check-out and check-in is allowed and back-to-back stays still fit', async () => {
    await m.asUser(OWNER_USER);
    await m.isolated(async () => {
      const same = await m.attempt(updateTimes('12:00', '12:00'));
      expect(same.ok, same.error).toBe(true);
      await m.asSuperuser();
      const first = await m.attempt(webBooking('same-hour-0001', 30, 32));
      const second = await m.attempt(webBooking('same-hour-0002', 32, 34));
      expect(first.ok, first.error).toBe(true);
      expect(second.ok, second.error).toBe(true);
    });
  });
});
