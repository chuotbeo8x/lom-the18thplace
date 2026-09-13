import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { PGlite } from '@electric-sql/pglite';
import { btree_gist } from '@electric-sql/pglite/contrib/btree_gist';
import { readdirSync, readFileSync } from 'node:fs';
import { resolve } from 'node:path';

let db: PGlite;
let savepointCounter = 0;
const id = (n: number) => `30000000-0000-0000-0000-${String(n).padStart(12, '0')}`;
const q = (n: number) => `'${id(n)}'`;
const rows = async (sql: string) => (await db.query<any>(sql)).rows;
const asUser = async (n: number) => db.exec(`reset role; set request.jwt.claim.sub=${q(n)}; set role authenticated;`);
const setStatus = (bookingId: string, status: string) => db.exec(`select public.set_booking_status('${bookingId}','${status}')`);

async function expectSqlReject(sql: string, matcher?: RegExp) {
  const savepoint = `expected_reject_${++savepointCounter}`;
  await db.exec(`savepoint ${savepoint}`);
  try {
    if (matcher) await expect(db.exec(sql)).rejects.toThrow(matcher);
    else await expect(db.exec(sql)).rejects.toThrow();
  } finally {
    await db.exec(`rollback to savepoint ${savepoint}`);
    await db.exec(`release savepoint ${savepoint}`);
  }
}

const createBooking = async (spaceIds = [31]) => (await rows(`
  select public.create_booking_with_spaces(
    ${q(21)},array[${spaceIds.map((spaceId) => `${q(spaceId)}::uuid`).join(',')}],
    'Guest','2030-06-01','2030-06-02'
  ) id
`))[0].id as string;

const generatedTasks = (bookingId: string) => rows(`
  select id,system_key,status,completed_at
  from public.tasks
  where booking_id='${bookingId}' and system_key in ('booking_pre_arrival','booking_post_checkout')
  order by system_key
`);

const updateTerminalBooking = (bookingId: string, status: 'cancelled' | 'no_show') => db.exec(`
  select public.update_booking_with_spaces(
    '${bookingId}',array[${q(31)}::uuid],'Guest updated','2030-06-01','2030-06-02',
    'overnight',1,p_booking_status=>'${status}'
  )
`);

beforeAll(async () => {
  db = new PGlite({ extensions: { btree_gist } });
  await db.exec(`
    create schema extensions; create schema auth; create role anon; create role authenticated;
    create table auth.users(id uuid primary key,email text);
    create function auth.uid() returns uuid language sql stable as $$
      select nullif(current_setting('request.jwt.claim.sub',true),'')::uuid
    $$;
    grant usage on schema auth to authenticated,anon;
    create publication supabase_realtime;
  `);

  const migrationDir = resolve('supabase/migrations');
  for (const file of readdirSync(migrationDir).filter((name) => name.endsWith('.sql')).sort()) {
    await db.exec(readFileSync(resolve(migrationDir, file), 'utf8'));
  }

  await db.exec(`
    insert into auth.users values
      (${q(1)},'owner@terminal.test'),
      (${q(2)},'housekeeping@terminal.test');
    insert into public.organizations(id,name,code) values (${q(11)},'Terminal','terminal');
    insert into public.locations(id,organization_id,name,code) values (${q(21)},${q(11)},'L1','l1');
    insert into public.people(id,organization_id,name,email) values
      (${q(61)},${q(11)},'Owner','owner@terminal.test'),
      (${q(62)},${q(11)},'Housekeeping','housekeeping@terminal.test');
    insert into public.organization_memberships(id,organization_id,user_id,person_id,roles) values
      (${q(71)},${q(11)},${q(1)},${q(61)},array['owner']),
      (${q(72)},${q(11)},${q(2)},${q(62)},array['housekeeping']);
    insert into public.membership_locations(membership_id,location_id) values (${q(72)},${q(21)});
    insert into public.spaces(id,location_id,name,code,type) values
      (${q(31)},${q(21)},'Room 1','room-1','bedroom'),
      (${q(32)},${q(21)},'Room 2','room-2','bedroom');
  `);
}, 30000);

afterAll(async () => { await db?.close(); });
beforeEach(async () => { await db.exec('begin'); await asUser(1); });
afterEach(async () => { await db.exec('rollback; reset role'); });

describe('Operational Integrity Phase 3 - cancellation and no-show convergence', () => {
  it('1. pending booking cancellation releases its reservation', async () => {
    const bookingId = await createBooking();
    await setStatus(bookingId, 'cancelled');

    expect((await rows(`select booking_status from public.bookings where id='${bookingId}'`))[0].booking_status).toBe('cancelled');
    expect((await rows(`select active from public.space_reservations where booking_id='${bookingId}'`))[0].active).toBe(false);
  });

  it('2. confirmed no-show remains distinct and releases its reservation', async () => {
    const bookingId = await createBooking();
    await setStatus(bookingId, 'confirmed');
    await setStatus(bookingId, 'no_show');

    expect((await rows(`select booking_status from public.bookings where id='${bookingId}'`))[0].booking_status).toBe('no_show');
    expect((await rows(`select active from public.space_reservations where booking_id='${bookingId}'`))[0].active).toBe(false);
  });

  it('3. obsolete pre-arrival Task becomes terminal and cannot be completed', async () => {
    const bookingId = await createBooking();
    await setStatus(bookingId, 'cancelled');
    const preArrival = (await generatedTasks(bookingId)).find((task) => task.system_key === 'booking_pre_arrival');

    expect(preArrival?.status).toBe('cancelled');
    await expectSqlReject(`select public.complete_task_with_operations('${preArrival?.id}')`, /cancelled task cannot be completed/i);
  });

  it('4. post-checkout Task never pretends that checkout occurred', async () => {
    const bookingId = await createBooking();
    await setStatus(bookingId, 'confirmed');
    await setStatus(bookingId, 'no_show');
    const turnover = (await generatedTasks(bookingId)).find((task) => task.system_key === 'booking_post_checkout');

    expect(turnover?.status).toBe('cancelled');
    expect(['todo', 'in_progress', 'blocked']).not.toContain(turnover?.status);
  });

  it('5. completed historical preparation remains completed after no-show', async () => {
    const bookingId = await createBooking();
    await setStatus(bookingId, 'confirmed');
    const preArrival = (await generatedTasks(bookingId)).find((task) => task.system_key === 'booking_pre_arrival');
    await db.exec(`select public.complete_task_with_operations('${preArrival?.id}','Prepared before no-show')`);
    const before = (await generatedTasks(bookingId)).find((task) => task.system_key === 'booking_pre_arrival');

    await setStatus(bookingId, 'no_show');
    const after = (await generatedTasks(bookingId)).find((task) => task.system_key === 'booking_pre_arrival');

    expect(before?.status).toBe('completed');
    expect(before?.completed_at).toBeTruthy();
    expect(after?.status).toBe('completed');
    expect(String(after?.completed_at)).toBe(String(before?.completed_at));
  });

  it('6. terminal convergence preserves generated Task IDs instead of deleting history', async () => {
    const bookingId = await createBooking();
    const before = (await generatedTasks(bookingId)).map((task) => task.id).sort();

    await setStatus(bookingId, 'cancelled');
    const after = (await generatedTasks(bookingId)).map((task) => task.id).sort();

    expect(after).toEqual(before);
    expect(after).toHaveLength(2);
  });

  it('7. later terminal Booking updates do not regenerate missing obsolete work', async () => {
    const bookingId = await createBooking();
    await setStatus(bookingId, 'cancelled');
    const preArrival = (await generatedTasks(bookingId)).find((task) => task.system_key === 'booking_pre_arrival');

    // Model a legacy terminal Booking whose obsolete Task is already absent.
    await db.exec(`reset role; delete from public.tasks where id='${preArrival?.id}'`);
    await asUser(1);
    await updateTerminalBooking(bookingId, 'cancelled');

    const tasks = await generatedTasks(bookingId);
    expect(tasks.some((task) => task.system_key === 'booking_pre_arrival')).toBe(false);
    expect(tasks.find((task) => task.system_key === 'booking_post_checkout')?.status).toBe('cancelled');
  });

  it('8. multi-Space terminal convergence releases every reservation without manufacturing occupancy', async () => {
    const bookingId = await createBooking([31, 32]);
    await setStatus(bookingId, 'confirmed');
    await setStatus(bookingId, 'cancelled');

    expect((await rows(`select count(*)::int n from public.space_reservations where booking_id='${bookingId}' and active`))[0].n).toBe(0);
    expect((await rows(`select count(*)::int n from public.spaces where id in (${q(31)},${q(32)}) and occupancy_status='vacant'`))[0].n).toBe(2);
    expect((await generatedTasks(bookingId)).every((task) => task.status === 'cancelled')).toBe(true);
  });

  it('9. unauthorized operational caller cannot cancel a Booking', async () => {
    const bookingId = await createBooking();
    await asUser(2);

    await expectSqlReject(`select public.set_booking_status('${bookingId}','cancelled')`, /not authorized/i);
    await asUser(1);
    expect((await rows(`select booking_status from public.bookings where id='${bookingId}'`))[0].booking_status).toBe('pending');
  });

  it('10. terminal retries and later detail updates do not duplicate status Activity', async () => {
    const bookingId = await createBooking();
    await setStatus(bookingId, 'cancelled');
    await setStatus(bookingId, 'cancelled');
    await updateTerminalBooking(bookingId, 'cancelled');

    const count = (await rows(`
      select count(*)::int n from public.activity_logs
      where entity_id='${bookingId}'
        and action='BOOKING_STATUS_CHANGED'
        and new_data->>'booking_status'='cancelled'
    `))[0].n;
    expect(count).toBe(1);
  });
});
